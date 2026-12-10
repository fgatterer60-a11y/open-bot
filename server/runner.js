// Führt einen Bot-Zug aus – hier mit einem frei wählbaren Modell (API oder lokal) statt mit der Claude-CLI.
// Schnittstelle wie zuvor: runAgent(optionen) → { promise, kill }. Die Schleife ist die übliche Agenten-Schleife:
// Modell fragen → Werkzeuge ausführen (nach Freigabe durch die App) → Ergebnis zurückgeben → bis es antwortet.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { streamChat, parseArgs, LlmError, classifyThrown } from './llm.js';
import { connectMcp, callMcpTool, createPool } from './mcp-client.js';
import { NATIVE, runNative } from './tools-native.js';

let provider = null;
const pool = createPool();
export function configureRunner(opts) {
  provider = opts.provider;
}
export const closeRunner = () => pool.closeAll();

const MAX_RESULT = 30000;
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n) + `\n… (gekürzt)` : String(s));
const safeName = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '_');

// ---------- Verlauf ----------
const sizeOf = (m) => (m.content ? String(m.content).length : 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0) + 20;
/** Kürzt den Verlauf auf grob maxChars: erst alte Werkzeug-Ergebnisse, dann die ältesten Runden. Beginnt immer mit einer Nutzer-Nachricht. */
export function trimHistory(messages, maxChars) {
  let msgs = messages.map((m) => ({ ...m }));
  const total = () => msgs.reduce((n, m) => n + sizeOf(m), 0);
  if (total() > maxChars) {
    const keepFrom = Math.max(0, msgs.length - 6);
    for (let i = 0; i < keepFrom; i++) if (msgs[i].role === 'tool' && String(msgs[i].content).length > 400) msgs[i].content = String(msgs[i].content).slice(0, 300) + ' … (gekürzt)';
  }
  // Die laufende Runde (ab der letzten Nutzer-Nachricht) bleibt immer erhalten.
  const lastUser = () => msgs.map((m) => m.role).lastIndexOf('user');
  while (total() > maxChars && lastUser() > 0) {
    msgs.shift();
    while (lastUser() > 0 && msgs[0].role !== 'user') msgs.shift();
  }
  return msgs;
}
const sessionFile = (dir, id) => path.join(dir, `${String(id).replace(/[^\w-]/g, '')}.json`);
function loadSession(dir, id) {
  try {
    const j = JSON.parse(fs.readFileSync(sessionFile(dir, id), 'utf8'));
    return Array.isArray(j.messages) ? j.messages : null;
  } catch {
    return null;
  }
}
function saveSession(dir, id, messages) {
  fs.mkdirSync(dir, { recursive: true });
  const f = sessionFile(dir, id);
  fs.writeFileSync(f + '.tmp', JSON.stringify({ messages }), { mode: 0o600 });
  fs.renameSync(f + '.tmp', f);
}

// ---------- Hauptfunktion ----------
/**
 * @param {object} o prompt, model, cwd, sessionId, resume, systemAppend, mcpConfigPath, tools, permissionTool,
 *   noPersist, timeoutMs, sessionDir und die Rückrufe onText, onTextStart, onTool, onToolResult
 */
export function runAgent(o) {
  const started = Date.now();
  const ac = new AbortController();
  let killed = false;
  let timedOut = false;
  let child = null;
  const kill = () => {
    killed = true;
    ac.abort();
    try {
      child?.kill('SIGKILL');
    } catch {
      /* schon beendet */
    }
  };

  const promise = (async () => {
    const result = (extra) => ({ ok: false, stopped: killed, text: '', error: '', errorKind: '', limited: false, resetsAt: null, cost: 0, inTok: 0, outTok: 0, sessionId: o.sessionId, resumeFailed: false, durationMs: Date.now() - started, ...extra });
    const cfg = provider?.get();
    if (!provider?.configured()) return result({ error: 'Kein Modell-Anbieter eingerichtet. Öffne Einstellungen › Modell-Anbieter und trage Adresse und Modell ein.', errorKind: 'setup' });
    const model = provider.modelFor(o.model);
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, o.timeoutMs || 15 * 60e3);
    let obClient = null;
    let inTok = 0;
    let outTok = 0;
    const textBlocks = [];
    try {
      // 1) Verlauf
      let history = [];
      if (o.resume) {
        const h = loadSession(o.sessionDir, o.sessionId);
        if (!h) return result({ error: 'No conversation found', resumeFailed: true });
        history = h;
      }

      // 2) Werkzeuge: eingebaute + Open Bot + Apps
      const defs = [];
      const route = new Map(); // Modellname → { kind:'native'|'mcp', client, tool, display }
      for (const n of o.tools || []) if (NATIVE[n]) defs.push({ name: n, description: NATIVE[n].description, parameters: NATIVE[n].parameters }), route.set(n, { kind: 'native', display: n });
      let servers = {};
      try {
        servers = JSON.parse(fs.readFileSync(o.mcpConfigPath, 'utf8')).mcpServers || {};
      } catch {
        /* keine Konfiguration */
      }
      const unreachable = [];
      const connected = await Promise.all(
        Object.entries(servers).map(async ([name, sc]) => {
          try {
            const client = name === 'openbot' ? await connectMcp(name, sc, 30000) : await pool.get(name, sc, 90000);
            if (name === 'openbot') obClient = client;
            return { name, client };
          } catch (e) {
            if (name === 'openbot') throw new Error(`Open-Bot-Werkzeuge nicht erreichbar: ${e.message}`);
            unreachable.push(name.replace(/^app_/, ''));
            return null;
          }
        })
      );
      for (const c of connected.filter(Boolean)) {
        for (const t of c.client.tools || []) {
          if (c.name === 'openbot' && t.name === 'approve') continue; // Freigaben macht dieser Runner selbst
          const display = `mcp__${c.name}__${t.name}`;
          let name = safeName(display);
          if (name.length > 64) name = name.slice(0, 55) + '_' + crypto.createHash('sha1').update(display).digest('hex').slice(0, 8);
          if (route.has(name)) continue;
          defs.push({ name, description: clip(t.description || t.name, 400), parameters: t.inputSchema?.type === 'object' ? t.inputSchema : { type: 'object', properties: {} } });
          route.set(name, { kind: 'mcp', client: c.client, tool: t.name, display });
        }
      }
      if (defs.length > 120) defs.length = 120; // gängige Obergrenze der Anbieter

      const system =
        (o.systemAppend || '') +
        '\n\nHinweis zur Technik: Nutze Werkzeuge ausschließlich über Funktionsaufrufe, nie als Text. Antworte in der Sprache des Nutzers.' +
        (unreachable.length ? `\nNicht erreichbare Apps in diesem Zug: ${unreachable.join(', ')}.` : '');

      history.push({ role: 'user', content: o.prompt });

      // 3) Schleife
      const maxSteps = o.tools?.length || defs.length ? cfg.maxSteps : 1;
      let finalNote = '';
      for (let step = 0; step < maxSteps; step++) {
        if (killed) break;
        const view = trimHistory(history, cfg.contextChars);
        let streamed = false;
        const r = await streamChat({
          provider: cfg,
          model,
          system,
          messages: view,
          tools: defs,
          signal: ac.signal,
          onText: (t) => {
            if (!streamed) {
              streamed = true;
              o.onTextStart?.();
            }
            o.onText?.(t);
          },
        });
        inTok += r.usage.in;
        outTok += r.usage.out;
        if (r.text.trim()) textBlocks.push(r.text);
        const calls = r.toolCalls.map((c, i) => ({ ...c, id: c.id || `call_${step}_${i}` }));
        history.push({ role: 'assistant', content: r.text, ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.raw || '{}' } })) } : {}) });
        if (!calls.length) break;
        for (const c of calls) {
          if (killed) break;
          const rt = route.get(c.name);
          const parsed = parseArgs(c.raw);
          let input = parsed.value;
          const display = rt?.display || c.name;
          o.onTool?.({ id: c.id, name: display, input });
          let out;
          if (!rt) out = { content: `Unbekanntes Werkzeug: ${c.name}`, isError: true };
          else if (!parsed.ok) out = { content: 'Die Argumente sind kein gültiges JSON-Objekt. Ruf das Werkzeug mit korrekten Argumenten erneut auf.', isError: true };
          else {
            // Freigabe: die App entscheidet nach ihren Regeln (erlaubt sofort, fragt auf dem Handy oder lehnt ab).
            let allowed = true;
            if (!(rt.kind === 'mcp' && rt.client === obClient)) {
              try {
                const ap = await callMcpTool(obClient, 'approve', { tool_name: display, input, tool_use_id: c.id }, 13 * 3600e3);
                const v = JSON.parse(ap.text);
                if (v.behavior === 'allow') input = v.updatedInput || input;
                else {
                  allowed = false;
                  out = { content: `Nicht erlaubt: ${v.message || 'Der Nutzer hat abgelehnt.'}`, isError: true };
                }
              } catch (e) {
                allowed = false;
                out = { content: `Freigabe nicht möglich: ${e.message}`, isError: true };
              }
            }
            if (allowed && !killed) {
              if (rt.kind === 'native') out = await runNative(c.name, input, { cwd: o.cwd, signal: ac.signal, provider: cfg, onChild: (ch) => (child = ch) });
              else {
                try {
                  const t = await callMcpTool(rt.client, rt.tool, input, 5 * 60e3);
                  out = { content: t.text || '(leere Antwort)', isError: t.isError };
                } catch (e) {
                  out = { content: `Fehler im Werkzeug: ${e.message}`, isError: true };
                }
              }
            }
          }
          out ||= { content: 'Abgebrochen.', isError: true };
          const content = clip(out.content, MAX_RESULT);
          history.push({ role: 'tool', tool_call_id: c.id, content, ...(out.isError ? { is_error: true } : {}) });
          o.onToolResult?.({ id: c.id, isError: !!out.isError, content });
        }
        if (step === maxSteps - 1) finalNote = `Ich habe das Limit von ${maxSteps} Werkzeugrunden erreicht und höre hier auf. Schreib „weiter“, wenn ich fortfahren soll.`;
      }
      if (finalNote) {
        textBlocks.push(finalNote);
        o.onTextStart?.();
        o.onText?.(finalNote);
        history.push({ role: 'assistant', content: finalNote });
      }
      if (!killed && !o.noPersist) saveSession(o.sessionDir, o.sessionId, trimHistory(history, Math.round(cfg.contextChars * 1.5)));
      if (timedOut) return result({ stopped: false, error: 'Zeitlimit erreicht', errorKind: 'timeout', inTok, outTok, text: textBlocks.join('\n\n') });
      return result({ ok: !killed, text: textBlocks.map((t) => t.trim()).filter(Boolean).join('\n\n'), inTok, outTok });
    } catch (e) {
      if (timedOut) return result({ stopped: false, error: 'Zeitlimit erreicht', errorKind: 'timeout', inTok, outTok, text: textBlocks.join('\n\n') });
      if (killed || e.name === 'AbortError') return result({ stopped: true, error: 'stopped', inTok, outTok });
      const limited = e instanceof LlmError && e.limited;
      return result({ error: String(e.message || e).slice(0, 600), errorKind: e instanceof LlmError ? e.kind : classifyThrown(e), limited, resetsAt: limited && e.retryAfter ? Date.now() + e.retryAfter * 1000 : null, inTok, outTok, text: textBlocks.join('\n\n') });
    } finally {
      clearTimeout(timer);
      obClient?.close();
    }
  })();

  return { promise, kill };
}

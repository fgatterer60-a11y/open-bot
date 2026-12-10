#!/usr/bin/env node
// Ersatz-Modellserver für Tests: spricht das OpenAI-Format (/v1/chat/completions) und das Anthropic-Format (/v1/messages)
// mit Streaming und Werkzeugaufrufen, ohne ein echtes Modell oder einen Schlüssel.
//   Start von Hand: node test/fake-llm.mjs 10460
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Entscheidet, was das „Modell“ antwortet. Gibt { text, calls:[{name,args}] } zurück. */
function decide({ system, messages, tools }) {
  const name = /Du bist „([^“]+)“/.exec(system)?.[1] || '';
  const last = messages[messages.length - 1];
  const plain = [...messages].reverse().find((m) => m.role === 'user' && typeof m.content === 'string');
  const prompt = plain?.content || '';
  const offered = new Set(tools);
  if (last.role === 'tool') {
    const c = String(last.content);
    if (prompt.includes('approve-test')) return { text: /Nicht erlaubt/.test(c) ? 'Okay, ich lasse es.' : 'Befehl ausgeführt.' };
  if (prompt.includes('page-test')) return { text: 'Seite erstellt: ' + c.slice(0, 80) };
    if (prompt.includes('tool-test')) return { text: 'Ergebnis: ' + c.slice(0, 200) };
    return { text: 'Fertig.' };
  }
  if (prompt.includes('Du verteilst Nachrichten')) return { text: /recherch|fakten|sucht/i.test(prompt.split('Nachricht des Nutzers')[1] || '') ? '["Recherche"]' : '["Leitung"]' };
  if (prompt.includes('approve-test')) {
    const command = prompt.includes('danger') ? 'rm -rf ~/neu' : 'ls ~';
    return offered.has('Bash') ? { text: '', calls: [{ name: 'Bash', args: { command } }] } : { text: 'Ich habe kein Terminal.' };
  }
  if (prompt.includes('ruhig-test')) return { text: '[ruhig]' };
  if (prompt.includes('page-test')) return { text: '', calls: [{ name: 'mcp__openbot__make_page', args: { title: 'Testseite', html: '<!doctype html><h1>Hallo Seite</h1><p>Von Fake.</p>' } }] };
  if (prompt.includes('tool-test')) {
    // Datei schreiben und wieder lesen (ohne Freigabe, weil im Computer-Ordner)
    const m = /tool-test (\S+)/.exec(prompt);
    return { text: '', calls: [{ name: 'Write', args: { file_path: m?.[1] || 'notiz.txt', content: 'Hallo aus dem Test' } }] };
  }
  if (name === 'Leitung' && /steckbrief/i.test(prompt)) return { text: 'Ich übergebe: @Recherche bitte sammle Fakten zu Wien, danach schreibt @Texter den Steckbrief.' };
  if (name === 'Recherche' && /wien|fakten/i.test(prompt)) return { text: '**Fakten:** Wien hat rund 2 Mio. Einwohner. @Texter schreib daraus bitte den Steckbrief.' };
  if (name === 'Texter' && /steckbrief|fakten/i.test(prompt)) return { text: '**Steckbrief Wien**\n\n- Hauptstadt von Österreich\n- rund 2 Mio. Einwohner\n\nFertig, @Leitung.' };
  const lastLine = prompt.trim().split('\n').slice(-1)[0].slice(0, 80);
  return { text: `Fake-Antwort von ${name || 'Bot'}: ${lastLine}` };
}

// Anthropic-Nachrichten in das einfache Format bringen (Werkzeug-Ergebnisse als role "tool")
function fromAnthropic(msgs) {
  const out = [];
  for (const m of msgs) {
    if (Array.isArray(m.content) && m.content[0]?.type === 'tool_result') for (const b of m.content) out.push({ role: 'tool', content: b.content });
    else if (m.role === 'assistant') out.push({ role: 'assistant', content: (m.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('') });
    else out.push({ role: 'user', content: typeof m.content === 'string' ? m.content : '' });
  }
  return out;
}

export async function startFakeLlm(port = 0) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && url.endsWith('/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'fake-klein' }, { id: 'fake-gross' }] }));
    }
    const j = JSON.parse(body || '{}');
    const anthropic = url.endsWith('/v1/messages');
    if (!anthropic && !url.endsWith('/chat/completions')) {
      res.writeHead(404);
      return res.end('nicht gefunden');
    }
    if (anthropic && req.headers['x-api-key'] !== 'test-key') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
    }
    const system = anthropic ? String(j.system || '') : String(j.messages?.[0]?.content || '');
    const messages = anthropic ? fromAnthropic(j.messages) : j.messages.slice(1);
    const tools = (j.tools || []).map((t) => t.function?.name || t.name);
    requests.push({ url, model: j.model, system, tools, messages: messages.length, auth: req.headers.authorization || req.headers['x-api-key'] || '' });
    // Fehler-Auslöser für Tests: Limit, Guthaben, Schlüssel
    const lastUser = [...messages].reverse().find((m) => m.role === 'user' && typeof m.content === 'string')?.content || '';
    const fail = lastUser.includes('limit-test') ? [429, 'rate_limit_exceeded', 'Rate limit reached for requests'] : lastUser.includes('credits-test') ? [402, 'insufficient_credits', 'Insufficient credits'] : lastUser.includes('key-test') ? [401, 'invalid_api_key', 'Incorrect API key provided'] : null;
    if (fail) {
      res.writeHead(fail[0], { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { code: fail[1], message: fail[2], type: fail[1] } }));
    }
    const r = decide({ system, messages, tools });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunks = (r.text || '').match(/[\s\S]{1,14}/g) || [];
    const calls = (r.calls || []).map((c, i) => ({ id: `call_${requests.length}_${i}`, ...c }));
    if (anthropic) {
      const send = (type, o) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
      send('message_start', { message: { usage: { input_tokens: 11 } } });
      let idx = 0;
      if (chunks.length) {
        send('content_block_start', { index: idx, content_block: { type: 'text', text: '' } });
        for (const c of chunks) {
          send('content_block_delta', { index: idx, delta: { type: 'text_delta', text: c } });
          await sleep(10);
        }
        send('content_block_stop', { index: idx++ });
      }
      for (const c of calls) {
        send('content_block_start', { index: idx, content_block: { type: 'tool_use', id: c.id, name: c.name, input: {} } });
        const raw = JSON.stringify(c.args);
        send('content_block_delta', { index: idx, delta: { type: 'input_json_delta', partial_json: raw.slice(0, 5) } });
        send('content_block_delta', { index: idx, delta: { type: 'input_json_delta', partial_json: raw.slice(5) } });
        send('content_block_stop', { index: idx++ });
      }
      send('message_delta', { delta: { stop_reason: calls.length ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 7 } });
      send('message_stop', {});
    } else {
      const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      for (const c of chunks) {
        send({ choices: [{ delta: { content: c } }] });
        await sleep(10);
      }
      calls.forEach((c, i) => {
        const raw = JSON.stringify(c.args);
        send({ choices: [{ delta: { tool_calls: [{ index: i, id: c.id, function: { name: c.name, arguments: raw.slice(0, 6) } }] } }] });
        send({ choices: [{ delta: { tool_calls: [{ index: i, function: { arguments: raw.slice(6) } }] } }] });
      });
      send({ choices: [{ finish_reason: calls.length ? 'tool_calls' : 'stop', delta: {} }], usage: { prompt_tokens: 11, completion_tokens: 7 } });
      res.write('data: [DONE]\n\n');
    }
    res.end();
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => server.close() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startFakeLlm(Number(process.argv[2]) || 10460);
  console.log('Fake-Modell läuft auf', s.url);
}

// Anbindung der Modelle. Ein einheitliches Nachrichtenformat (wie bei OpenAI):
//   { role: 'user' | 'assistant' | 'tool', content, tool_calls?: [{ id, type: 'function', function: { name, arguments } }], tool_call_id? }
// streamChat() streamt die Antwort, ruft onText mit Textstücken auf und liefert Text, Werkzeugaufrufe und Verbrauch.

export class LlmError extends Error {
  constructor(message, { status = 0, retryAfter = 0, limited = false, kind = 'other' } = {}) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
    this.kind = kind;
    this.limited = limited || kind === 'limit' || kind === 'credits';
  }
}

/** Fehlerart aus Statuscode und Antworttext der Anbieter. */
export function classifyError(status, text = '') {
  const t = String(text);
  if (status === 402 || /insufficient[_ ](quota|credit|funds)|credit balance|billing|exceeded your current quota|out of credits|payment required/i.test(t)) return 'credits';
  if (status === 429 || /rate.?limit|usage limit|too many requests|resource_exhausted|quota/i.test(t)) return 'limit';
  if (/does not support tools|doesn'?t support tools|tools? (is|are)? ?not supported|tool use is not supported|function calling.{0,30}(not|un)supported/i.test(t)) return 'tools';
  if (/requires more system memory|out of memory|insufficient memory|not enough (ram|memory)|cuda error|failed to allocate/i.test(t)) return 'memory';
  if (/no models? (are )?loaded|model (is )?(still )?loading|model not loaded/i.test(t)) return 'notloaded';
  if (/context[ _](length|window)|maximum context|too many tokens|prompt is too long|token limit|input is too long/i.test(t)) return 'context';
  if (/content[_ ]filter|content[_ ]policy|violates? (our|the) (usage )?polic|blocked by.{0,20}safety/i.test(t)) return 'safety';
  if (status === 401 || status === 403 || /invalid.{0,12}api.?key|incorrect api key|authentication|unauthorized/i.test(t)) return 'auth';
  if (status === 404 || /model.{0,60}(not found|does not exist|not available)|unknown model/i.test(t)) return 'model';
  if (status === 503 || status === 529 || /overloaded|temporarily unavailable|capacity/i.test(t)) return 'overloaded';
  if (status >= 500) return 'unavailable';
  return 'other';
}

/** Fehlerart bei Netzwerkproblemen (fetch schlägt schon vor einer Antwort fehl). */
export function networkKind(e) {
  const code = String(e?.cause?.code || e?.code || '');
  const msg = String(e?.message || '');
  if (/ENOTFOUND|EAI_AGAIN/.test(code)) return 'dns';
  if (/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/.test(code) || e?.name === 'TimeoutError') return 'conntimeout';
  if (/CERT|SSL|TLS/i.test(code) || /certificate/i.test(msg)) return 'cert';
  if (/ECONNRESET|UND_ERR_SOCKET|EPIPE/.test(code) || /terminated|other side closed|socket/i.test(msg)) return 'dropped';
  return 'connection';
}

/** Fehlerart bei Ausnahmen, die nicht vom Modell-Anbieter kommen (Dateien, Werkzeuge, Programmfehler). */
export function classifyException(e) {
  const code = String(e?.code || '');
  const msg = String(e?.message || e || '');
  if (code === 'ENOSPC') return 'disk';
  if (code === 'EACCES' || code === 'EPERM') return 'permission';
  if (/Werkzeuge nicht erreichbar/.test(msg)) return 'apptools';
  return 'internal';
}

/** Alias (anderer Name im Code, der den Runner und den HTTP-Handler anpasst). */
export const classifyThrown = classifyException;

/** Verständliche Meldung statt Fehlercode. `reset` = Uhrzeit, ab der es wieder geht (optional). */
export function friendlyError(kind, reset = '') {
  switch (kind) {
    case 'limit':
      return `Limit erreicht${reset ? ` – wieder ab ${reset} Uhr` : ''}. Dein Modell-Anbieter nimmt gerade keine weiteren Anfragen an (Tarif oder Guthaben prüfen).`;
    case 'credits':
      return 'Dein Guthaben beim Modell-Anbieter ist aufgebraucht. Lade es beim Anbieter auf und schreib danach noch einmal.';
    case 'auth':
      return 'Der Modell-Anbieter lehnt den API-Schlüssel ab. Prüfe den Schlüssel unter Einstellungen › Modell-Anbieter.';
    case 'model':
      return 'Das gewählte Modell gibt es beim Anbieter nicht. Prüfe die Modellnamen unter Einstellungen › Modell-Anbieter.';
    case 'tools':
      return 'Dieses Modell kann keine Werkzeuge benutzen („Tool Calling“). Wähle ein Modell, das das kann, z. B. Llama 3.1 oder Qwen 3 (bei Ollama der Filter „tools“).';
    case 'memory':
      return 'Dem Rechner fehlt Arbeitsspeicher für dieses Modell. Nimm ein kleineres Modell oder schließe andere Programme.';
    case 'notloaded':
      return 'Im Modell-Server ist noch kein Modell geladen. Lade eines in LM Studio bzw. Ollama und schreib danach noch einmal.';
    case 'context':
      return 'Der Chat ist für dieses Modell zu lang geworden. Setze die Unterhaltung zurück oder wähle ein Modell mit größerem Kontext.';
    case 'safety':
      return 'Der Modell-Anbieter hat die Anfrage wegen seiner Inhaltsregeln blockiert. Formuliere sie anders.';
    case 'overloaded':
      return 'Der Modell-Anbieter ist gerade überlastet. Versuch es in ein paar Minuten noch einmal.';
    case 'unavailable':
      return 'Beim Modell-Anbieter ist gerade ein Serverfehler aufgetreten. Versuch es in ein paar Minuten noch einmal.';
    case 'connection':
      return 'Keine Verbindung zum Modell-Anbieter. Läuft der Modell-Server (z. B. Ollama oder LM Studio) und stimmt die Adresse?';
    case 'dns':
      return 'Die Adresse des Modell-Anbieters wurde nicht gefunden. Prüfe die Adresse unter Einstellungen › Modell-Anbieter und deine Internetverbindung.';
    case 'conntimeout':
      return 'Der Modell-Anbieter antwortet nicht (Zeitüberschreitung). Prüfe die Adresse und deine Internetverbindung.';
    case 'cert':
      return 'Das Sicherheitszertifikat des Modell-Anbieters ist ungültig. Prüfe die Adresse unter Einstellungen › Modell-Anbieter.';
    case 'dropped':
      return 'Die Verbindung zum Modell-Anbieter ist mitten in der Antwort abgebrochen. Schreib noch einmal.';
    case 'setup':
      return 'Es ist noch kein Modell-Anbieter eingerichtet. Öffne Einstellungen › Modell-Anbieter und trage Adresse und Modell ein.';
    case 'timeout':
      return 'Das hat zu lange gedauert und wurde abgebrochen. Probier eine kleinere Aufgabe oder ein schnelleres Modell.';
    case 'empty':
      return 'Das Modell hat nichts geantwortet. Schreib noch einmal oder probier ein anderes Modell.';
    case 'disk':
      return 'Auf dem Rechner ist kein Speicherplatz mehr frei. Mach Platz frei und versuch es noch einmal.';
    case 'permission':
      return 'Open Bot darf auf eine Datei oder einen Ordner nicht zugreifen. Prüfe die Rechte des Datenordners.';
    case 'apptools':
      return 'Die eingebauten Werkzeuge der Bots sind nicht erreichbar. Starte Open Bot neu.';
    case 'internal':
      return 'Beim Antworten ist ein unerwarteter Fehler passiert. Versuch es noch einmal; hilft das nicht, starte Open Bot neu.';
    default:
      return 'Der Modell-Anbieter hat die Anfrage nicht angenommen.';
  }
}

const scrub = (s, key) => {
  let t = String(s || '');
  if (key && key.length > 5) t = t.split(key).join('•••');
  return t.slice(0, 400);
};

async function* sseEvents(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      let event = '';
      const data = [];
      for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (data.length) yield { event, data: data.join('\n') };
    }
  }
}

async function post(url, headers, body, signal, key) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new LlmError(`Keine Verbindung zum Modell-Anbieter (${scrub(e.cause?.code || e.message, key)})`, { kind: networkKind(e) });
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const retryAfter = Number(res.headers.get('retry-after')) || 0;
    const kind = classifyError(res.status, text);
    throw new LlmError(`Der Modell-Anbieter meldet ${res.status}: ${scrub(text, key)}`, { status: res.status, retryAfter, kind });
  }
  return res;
}

// ---------- OpenAI-kompatibel ----------
async function openaiChat({ provider, model, system, messages, tools, signal, onText }) {
  const url = provider.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const headers = provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {};
  const body = {
    model,
    messages: [{ role: 'system', content: system }, ...messages],
    stream: true,
    stream_options: { include_usage: true },
  };
  if (tools.length) body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
  let res;
  try {
    res = await post(url, headers, body, signal, provider.apiKey);
  } catch (e) {
    // Manche lokalen Server kennen stream_options nicht.
    if (e.status === 400 && /stream_options/i.test(e.message)) {
      delete body.stream_options;
      res = await post(url, headers, body, signal, provider.apiKey);
    } else throw e;
  }
  let text = '';
  const calls = [];
  let usage = { in: 0, out: 0 };
  let finish = '';
  for await (const ev of sseEvents(res)) {
    if (ev.data === '[DONE]') break;
    let j;
    try {
      j = JSON.parse(ev.data);
    } catch {
      continue;
    }
    if (j.error) throw new LlmError(`Der Modell-Anbieter meldet: ${scrub(j.error.message || JSON.stringify(j.error), provider.apiKey)}`, { kind: classifyError(0, `${j.error.type || ''} ${j.error.code || ''} ${j.error.message || ''}`) });
    if (j.usage) usage = { in: j.usage.prompt_tokens || 0, out: j.usage.completion_tokens || 0 };
    const ch = j.choices?.[0];
    if (!ch) continue;
    if (ch.finish_reason) finish = ch.finish_reason;
    const d = ch.delta || {};
    if (typeof d.content === 'string' && d.content) {
      text += d.content;
      onText?.(d.content);
    }
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? calls.length;
      const c = (calls[i] ||= { id: '', name: '', raw: '' });
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.raw += tc.function.arguments;
    }
  }
  return { text, toolCalls: calls.filter((c) => c.name), usage, finish };
}

// ---------- Anthropic Messages API ----------
function toAnthropic(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.tool_call_id, content: String(m.content ?? ''), ...(m.is_error ? { is_error: true } : {}) };
      const last = out[out.length - 1];
      if (last?.role === 'user' && Array.isArray(last.content) && last.content[0]?.type === 'tool_result') last.content.push(block);
      else out.push({ role: 'user', content: [block] });
    } else if (m.role === 'assistant') {
      const content = [];
      if (m.content) content.push({ type: 'text', text: m.content });
      for (const c of m.tool_calls || []) {
        let input = {};
        try {
          input = JSON.parse(c.function.arguments || '{}');
        } catch {
          /* leer */
        }
        content.push({ type: 'tool_use', id: c.id, name: c.function.name, input });
      }
      if (content.length) out.push({ role: 'assistant', content });
    } else out.push({ role: 'user', content: String(m.content ?? '') });
  }
  return out;
}

async function anthropicChat({ provider, model, system, messages, tools, signal, onText }) {
  const url = provider.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1/messages';
  const headers = { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01' };
  const body = { model, max_tokens: 8192, system, messages: toAnthropic(messages), stream: true };
  if (tools.length) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  const res = await post(url, headers, body, signal, provider.apiKey);
  let text = '';
  const blocks = new Map();
  let usage = { in: 0, out: 0 };
  let finish = '';
  for await (const ev of sseEvents(res)) {
    let j;
    try {
      j = JSON.parse(ev.data);
    } catch {
      continue;
    }
    if (j.type === 'message_start') usage.in = (j.message?.usage?.input_tokens || 0) + (j.message?.usage?.cache_read_input_tokens || 0);
    else if (j.type === 'content_block_start') blocks.set(j.index, { type: j.content_block.type, id: j.content_block.id || '', name: j.content_block.name || '', raw: '' });
    else if (j.type === 'content_block_delta') {
      const b = blocks.get(j.index);
      if (j.delta?.type === 'text_delta') {
        text += j.delta.text;
        onText?.(j.delta.text);
      } else if (j.delta?.type === 'input_json_delta' && b) b.raw += j.delta.partial_json || '';
    } else if (j.type === 'message_delta') {
      usage.out = j.usage?.output_tokens || usage.out;
      finish = j.delta?.stop_reason || finish;
    } else if (j.type === 'error') throw new LlmError(`Der Modell-Anbieter meldet: ${scrub(j.error?.message, provider.apiKey)}`, { kind: classifyError(0, `${j.error?.type || ''} ${j.error?.message || ''}`) });
  }
  const calls = [...blocks.values()].filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, raw: b.raw || '{}' }));
  return { text, toolCalls: calls, usage, finish };
}

/**
 * @param {{provider: object, model: string, system: string, messages: object[], tools: {name:string,description:string,parameters:object}[], signal?: AbortSignal, onText?: (t:string)=>void}} o
 */
export async function streamChat(o) {
  const run = o.provider.kind === 'anthropic' ? anthropicChat : openaiChat;
  // Kurze Wiederholung bei Überlastung oder Netzfehlern; Tarifgrenzen (429) nur, wenn der Anbieter eine kurze Wartezeit nennt.
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(o);
    } catch (e0) {
      let e = e0;
      // Verbindung riss mitten im Stream ab: als verständlichen Fehler weitergeben
      if (e.name !== 'AbortError' && !(e instanceof LlmError) && /terminated|other side closed|ECONNRESET|socket|premature/i.test(`${e.message} ${e.cause?.code || ''}`)) e = new LlmError(`Verbindung abgebrochen (${scrub(e.cause?.code || e.message, o.provider.apiKey)})`, { kind: 'dropped' });
      if (e.name === 'AbortError' || !(e instanceof LlmError) || attempt >= 2) throw e;
      const transient = (e.status >= 500 && e.kind !== 'tools' && e.kind !== 'memory') || e.status === 529 || (e.status === 429 && e.retryAfter > 0 && e.retryAfter <= 20);
      if (!transient) throw e;
      await new Promise((r) => setTimeout(r, (e.retryAfter || (attempt + 1) * 2) * 1000));
    }
  }
}

/** Antwort der Modelle auf Argumente parsen: Text → Objekt, kaputtes JSON → leeres Objekt mit Fehlerhinweis. */
export function parseArgs(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: true, value: {} };
  try {
    const v = JSON.parse(s);
    return { ok: v && typeof v === 'object' && !Array.isArray(v), value: v && typeof v === 'object' ? v : {} };
  } catch {
    return { ok: false, value: {} };
  }
}

/** Kleiner Probelauf für „Verbindung testen“. */
export async function pingModel(provider, model) {
  let text = '';
  const r = await streamChat({ provider, model, system: 'Antworte nur mit: ok', messages: [{ role: 'user', content: 'Hallo' }], tools: [], onText: (t) => (text += t) });
  return { text: (r.text || text).slice(0, 80), usage: r.usage };
}

/** Modelle auflisten, die der Anbieter anbietet (hilft beim Ausfüllen der Einstellungen). */
export async function listModels(provider) {
  const base = provider.baseUrl.replace(/\/+$/, '');
  const url = provider.kind === 'anthropic' ? base.replace(/\/v1$/, '') + '/v1/models?limit=100' : base + '/models';
  const headers = provider.kind === 'anthropic' ? { 'x-api-key': provider.apiKey || '', 'anthropic-version': '2023-06-01' } : provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {};
  let res;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new LlmError(`Keine Verbindung zum Modell-Anbieter (${scrub(e.cause?.code || e.message, provider.apiKey)})`, { kind: networkKind(e) });
  }
  if (!res.ok) throw new LlmError(`Der Modell-Anbieter meldet ${res.status}`, { status: res.status, kind: classifyError(res.status) });
  const j = await res.json();
  return (j.data || j.models || []).map((m) => String(m.id || m.name || '')).filter(Boolean).sort().slice(0, 300);
}

/** Für die Einstellungen (Verbindung testen, Modelle laden): { error: Satz, detail: rohe Meldung }. */
export function explainProviderFailure(e) {
  const kind = e instanceof LlmError ? e.kind : classifyException(e);
  return { error: friendlyError(kind), detail: String(e?.message || e).slice(0, 300), kind };
}

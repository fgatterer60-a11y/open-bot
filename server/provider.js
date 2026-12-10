// Modell-Anbieter: wohin die Bots ihre Fragen schicken.
//   kind "openai"    jeder OpenAI-kompatible Server: OpenAI, OpenRouter, Ollama, LM Studio, llama.cpp, vLLM …
//   kind "anthropic" die Anthropic Messages API
// Gespeichert in data/provider.json (nur für den Besitzer lesbar). Der Schlüssel wird nie an die Oberfläche geschickt.
import fs from 'node:fs';
import path from 'node:path';

export const PRESETS = {
  ollama: { kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', needsKey: false },
  lmstudio: { kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', needsKey: false },
  openai: { kind: 'openai', baseUrl: 'https://api.openai.com/v1', needsKey: true },
  openrouter: { kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true },
  anthropic: { kind: 'anthropic', baseUrl: 'https://api.anthropic.com', needsKey: true },
};

const DEFAULTS = {
  kind: 'openai',
  baseUrl: 'http://127.0.0.1:11434/v1',
  apiKey: '',
  models: { fast: '', balanced: '', best: '' },
  searchUrl: '', // optional: eigene SearXNG-Adresse für die Websuche
  contextChars: 60000, // grobe Obergrenze für den Verlauf pro Zug (≈ 15 000 Token)
  maxSteps: 30, // Werkzeugrunden pro Antwort
};

export function createProvider(dataDir) {
  const file = path.join(dataDir, 'provider.json');
  let cfg = { ...DEFAULTS, models: { ...DEFAULTS.models } };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    cfg = { ...cfg, ...parsed, models: { ...cfg.models, ...(parsed.models || {}) } };
  } catch {
    /* noch nicht eingerichtet */
  }
  // Umgebungsvariable als Rückfall, z. B. für Docker oder Tests.
  if (!cfg.apiKey && process.env.OPEN_API_KEY) cfg.apiKey = process.env.OPEN_API_KEY;

  const save = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const isLocal = (u) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u);

  return {
    /** Vollständige Einstellung für den Runner (mit Schlüssel). */
    get: () => cfg,
    configured: () => !!(cfg.baseUrl && (cfg.models.balanced || cfg.models.fast || cfg.models.best)),
    /** Sichtbare Fassung ohne Schlüssel. */
    view: () => ({
      kind: cfg.kind,
      baseUrl: cfg.baseUrl,
      hasKey: !!cfg.apiKey,
      models: cfg.models,
      searchUrl: cfg.searchUrl,
      contextChars: cfg.contextChars,
      maxSteps: cfg.maxSteps,
      local: isLocal(cfg.baseUrl),
      configured: !!(cfg.baseUrl && (cfg.models.balanced || cfg.models.fast || cfg.models.best)),
      presets: PRESETS,
    }),
    update(d = {}) {
      if (['openai', 'anthropic'].includes(d.kind)) cfg.kind = d.kind;
      if (typeof d.baseUrl === 'string') {
        const u = d.baseUrl.trim().replace(/\/+$/, '');
        if (!/^https?:\/\/[^\s]+$/.test(u)) throw Object.assign(new Error('Die Adresse muss mit http:// oder https:// beginnen'), { status: 400 });
        // Ein Schlüssel darf nicht unverschlüsselt ins Netz: http nur für diesen Rechner.
        if (/^http:\/\//i.test(u) && !isLocal(u) && !/^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|[\w-]+\.local)/i.test(u)) {
          throw Object.assign(new Error('Ohne https:// nur für diesen Rechner oder das lokale Netz'), { status: 400 });
        }
        cfg.baseUrl = u;
      }
      if (typeof d.apiKey === 'string' && d.apiKey.trim()) cfg.apiKey = d.apiKey.trim().slice(0, 500);
      if (d.clearKey === true) cfg.apiKey = '';
      if (d.models && typeof d.models === 'object') {
        for (const k of ['fast', 'balanced', 'best']) if (typeof d.models[k] === 'string') cfg.models[k] = d.models[k].trim().slice(0, 120);
      }
      if (typeof d.searchUrl === 'string') {
        const s = d.searchUrl.trim().replace(/\/+$/, '');
        if (s && !/^https?:\/\/[^\s]+$/.test(s)) throw Object.assign(new Error('Ungültige Such-Adresse'), { status: 400 });
        cfg.searchUrl = s;
      }
      if (Number.isFinite(d.contextChars)) cfg.contextChars = Math.min(400000, Math.max(8000, Math.round(d.contextChars)));
      if (Number.isFinite(d.maxSteps)) cfg.maxSteps = Math.min(80, Math.max(1, Math.round(d.maxSteps)));
      save();
    },
    /** bot.model ('', haiku, sonnet, opus) → konkretes Modell; leere Plätze weichen auf andere aus. */
    modelFor(slot) {
      const m = cfg.models;
      const want = slot === 'haiku' ? m.fast : slot === 'opus' ? m.best : m.balanced;
      return want || m.balanced || m.fast || m.best || '';
    },
  };
}

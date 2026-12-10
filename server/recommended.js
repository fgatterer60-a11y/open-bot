// Empfohlene Apps (MCP-Server) pro Fachgebiet. Nur Server, die ohne API-Schlüssel und ohne Konto laufen.
// Befehle und Versionen stehen fest hier (nicht vom Client): Hinzufügen lädt genau dieses Paket.
// Versionen wurden am 10.12.2026 in npm bzw. PyPI nachgesehen; bei neuen Versionen hier bewusst anheben.
// Keine Pakete aus Werbenetzwerken oder mit Umsatzbeteiligung (z. B. holidays-mcp von getlulu.dev): ihre Antworten könnten Werbung enthalten.
// roles = Rollen-Set-IDs aus kits.js.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// arXiv legt heruntergeladene Papers ab; hier im Computer-Ordner, damit der Bot sie mit Read lesen kann.
const PAPERS_DIR = path.join(process.env.OPENBOT_COMPUTER || path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'computer'), 'papers');
export const RECOMMENDED = [
  {
    key: 'context7',
    name: 'Context7',
    roles: ['coder'],
    command: 'npx',
    args: ['-y', '@upstash/context7-mcp@4.9.8'],
    publisher: 'Upstash',
    official: false,
    source: 'https://github.com/upstash/context7',
    de: 'Aktuelle Dokumentation und Code-Beispiele für Bibliotheken – der Coder rät nicht mehr aus dem Gedächtnis.',
    en: 'Current documentation and code examples for libraries – the Coder no longer guesses from memory.',
  },
  {
    key: 'git',
    name: 'Git',
    roles: ['coder'],
    command: 'uvx',
    args: ['mcp-server-git@2026.12.5'],
    publisher: 'Anthropic (MCP-Referenzserver)',
    official: true,
    source: 'https://github.com/modelcontextprotocol/servers/tree/main/src/git',
    de: 'Status, Unterschiede, Verlauf und Commits eines Git-Projekts lesen und anlegen.',
    en: 'Read and create status, diffs, history and commits of a Git project.',
  },
  {
    key: 'playwright',
    name: 'Browser (Playwright)',
    roles: ['recherche', 'faktencheck', 'coder'],
    command: 'npx',
    args: ['-y', '@playwright/mcp@0.0.86', '--headless'],
    publisher: 'Microsoft',
    official: true,
    source: 'https://github.com/microsoft/playwright-mcp',
    de: 'Ein echter Browser im Hintergrund: Seiten mit JavaScript öffnen, Inhalte lesen, Oberflächen testen. Lädt beim ersten Einsatz einen Browser herunter.',
    en: 'A real browser in the background: open pages that need JavaScript, read content, test interfaces. Downloads a browser on first use.',
  },
  {
    key: 'fetch',
    name: 'Fetch',
    roles: ['recherche', 'faktencheck', 'texter', 'lernen'],
    command: 'uvx',
    args: ['mcp-server-fetch@2026.12.5'],
    publisher: 'Anthropic (MCP-Referenzserver)',
    official: true,
    source: 'https://github.com/modelcontextprotocol/servers/tree/main/src/fetch',
    de: 'Liest Webseiten als sauberen Text (Markdown) und bei langen Seiten stückweise.',
    en: 'Reads web pages as clean text (Markdown), in pieces for long pages.',
  },
  {
    key: 'time',
    name: 'Zeit & Zeitzonen',
    nameEn: 'Time & time zones',
    roles: ['planer', 'rueckblick', 'leitung', 'lernen'],
    command: 'uvx',
    args: ['mcp-server-time@2026.12.5'],
    publisher: 'Anthropic (MCP-Referenzserver)',
    official: true,
    source: 'https://github.com/modelcontextprotocol/servers/tree/main/src/time',
    de: 'Aktuelle Zeit und Umrechnung zwischen Zeitzonen – für Reisepläne und Termine in mehreren Ländern.',
    en: 'Current time and conversion between time zones – for trips and appointments in several countries.',
  },
  {
    key: 'openmeteo',
    name: 'Wetter (Open-Meteo)',
    nameEn: 'Weather (Open-Meteo)',
    roles: ['planer'],
    command: 'npx',
    args: ['-y', 'open-meteo-mcp-server@2.5.8'],
    publisher: 'cmer81 (Drittanbieter)',
    official: false,
    source: 'https://github.com/cmer81/open-meteo-mcp',
    de: 'Wettervorhersage und Verlauf für Tages- und Reisepläne, ohne Konto.',
    en: 'Weather forecast and history for day and trip plans, no account needed.',
  },
  {
    key: 'thinking',
    name: 'Schrittweises Denken',
    nameEn: 'Step-by-step thinking',
    roles: ['leitung', 'planer', 'faktencheck', 'lernen'],
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking@2.2.1'],
    publisher: 'Anthropic (MCP-Referenzserver)',
    official: true,
    source: 'https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking',
    de: 'Hilft bei großen Aufgaben, in Schritten zu denken und Zwischenstände zu revidieren.',
    en: 'Helps break big tasks into steps and revise intermediate conclusions.',
  },
  {
    key: 'papersearch',
    name: 'Paper-Suche',
    nameEn: 'Paper search',
    roles: ['recherche'],
    command: 'uvx',
    // mcp<2: Version 0.1.4 passt noch nicht zu mcp 2.x (FastMCP wurde dort umbenannt).
    args: ['--from', 'paper-search-mcp==0.1.4', '--with', 'mcp<2', 'paper-search-mcp'],
    publisher: 'openags (Drittanbieter)',
    official: false,
    source: 'https://github.com/openags/paper-search-mcp',
    de: 'Eine Suche über viele Wissenschaftsquellen (arXiv, PubMed, Semantic Scholar, Crossref, OpenAlex …) – ohne Schlüssel.',
    en: 'One search across many scholarly sources (arXiv, PubMed, Semantic Scholar, Crossref, OpenAlex …) – no key needed.',
  },
  {
    key: 'arxiv',
    name: 'arXiv',
    roles: ['recherche'],
    command: 'uvx',
    args: ['arxiv-mcp-server@0.8.2', '--storage-path', PAPERS_DIR],
    publisher: 'blazickjp (Drittanbieter)',
    official: false,
    source: 'https://github.com/blazickjp/arxiv-mcp-server',
    de: 'Preprints auf arXiv suchen, herunterladen und lesen. Die Papers landen im Computer-Ordner unter papers/.',
    en: 'Search, download and read arXiv preprints. Papers are saved in the computer folder under papers/.',
  },
  {
    key: 'wikipedia',
    name: 'Wikipedia',
    roles: ['recherche', 'lernen'],
    command: 'uvx',
    args: ['wikipedia-mcp@2.0.1'],
    publisher: 'Rudra-ravi (Drittanbieter)',
    official: false,
    source: 'https://github.com/rudra-ravi/wikipedia-mcp',
    de: 'Wikipedia-Artikel suchen, zusammenfassen und lesen, in vielen Sprachen.',
    en: 'Search, summarize and read Wikipedia articles in many languages.',
  },
  {
    key: 'pubmed',
    name: 'PubMed',
    roles: ['recherche'],
    command: 'npx',
    args: ['-y', '@cyanheads/pubmed-mcp-server@2.12.6'],
    publisher: 'cyanheads (Drittanbieter)',
    official: false,
    source: 'https://github.com/cyanheads/pubmed-mcp-server',
    de: 'Medizin und Biologie: PubMed, PubMed Central und Europe PMC durchsuchen, Studien und Volltexte lesen.',
    en: 'Medicine and biology: search PubMed, PubMed Central and Europe PMC, read studies and full texts.',
  },
];

export const recommendedByKey = (key) => RECOMMENDED.find((r) => r.key === key) || null;

export function recommendedView(db, lang, kitIdForName) {
  const botKit = (b) => b.kit || kitIdForName(b.name);
  return RECOMMENDED.map((r) => {
    const targets = Object.values(db.bots).filter((b) => r.roles.includes(botKit(b))).map((b) => b.id);
    return {
      key: r.key,
      name: lang === 'en' && r.nameEn ? r.nameEn : r.name,
      what: lang === 'en' ? r.en : r.de,
      roles: r.roles,
      publisher: r.publisher,
      official: r.official,
      source: r.source,
      command: [r.command, ...r.args].join(' '),
      installed: !!db.apps[r.key],
      botIds: targets,
    };
  });
}

/**
 * Nimmt eine empfohlene App an: erst starten und Tools auflisten (verify wirft bei Fehlern), dann eintragen.
 * Eingeschaltet wird sie nur für botIds (Standard: die Bots dieses Fachgebiets); für alle anderen Bots wird sie ausgeschlossen.
 */
export async function installRecommended({ db, key, botIds, lang, kitIdForName, verify }) {
  const r = recommendedByKey(key);
  if (!r) throw Object.assign(new Error('Empfehlung nicht gefunden'), { status: 404 });
  if (db.apps[r.key]) throw Object.assign(new Error('Diese App gibt es schon'), { status: 409 });
  const a = { id: r.key, name: lang === 'en' && r.nameEn ? r.nameEn : r.name, enabled: true, type: 'stdio', command: r.command, args: [...r.args], recommended: true };
  await verify(a);
  const view = recommendedView(db, lang, kitIdForName).find((x) => x.key === r.key);
  const targets = Array.isArray(botIds) ? botIds.filter((id) => db.bots[id]) : view.botIds;
  for (const b of Object.values(db.bots)) {
    if (!targets.includes(b.id)) b.appsOff = [...(b.appsOff || []), a.id];
  }
  db.apps[a.id] = a;
  return { app: a, botIds: targets };
}

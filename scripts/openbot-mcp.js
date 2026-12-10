#!/usr/bin/env node
// Open-Bot-MCP-Server (stdio). Wird von der Claude-CLI pro Bot-Zug gestartet und gibt jedem Bot die
// Open-Bot-Werkzeuge: merken, an andere Bots übergeben, Routinen, Seiten, Skills, Freigaben …
// Er hat selbst keine Rechte: jede Anfrage geht an den Open-Bot-Server (127.0.0.1) mit einem Token pro Lauf.
import http from 'node:http';
import readline from 'node:readline';

const URL_BASE = process.env.OPENBOT_URL || 'http://127.0.0.1:10453';
const TOKEN = process.env.OPENBOT_RUN_TOKEN || '';
// Gibt der Open-Bot-Server eine Liste vor, zeigt dieser Bot nur diese Werkzeuge (der Server prüft zusätzlich selbst).
const ALLOWED = process.env.OPENBOT_TOOLS ? new Set(process.env.OPENBOT_TOOLS.split(',').filter(Boolean)) : null;

const str = (description) => ({ type: 'string', description });
const SCHEDULE = {
  type: 'object',
  description:
    'When to run. kind: "interval" (every_minutes >= 5), "daily" (time "HH:MM"), "weekdays" (time), "weekly" (time + days as numbers 0=Sunday..6=Saturday), "monthly" (time + day_of_month). Times are in the user\'s timezone.',
  properties: {
    kind: { type: 'string', enum: ['interval', 'daily', 'weekdays', 'weekly', 'monthly'] },
    time: { type: 'string' },
    every_minutes: { type: 'number' },
    days: { type: 'array', items: { type: 'number' } },
    day_of_month: { type: 'number' },
  },
  required: ['kind'],
};

const TOOLS = [
  {
    name: 'approve',
    description: 'Internal permission prompt tool. Do not call this yourself.',
    inputSchema: { type: 'object', properties: { tool_name: str('tool'), input: { type: 'object' }, tool_use_id: str('id') }, required: ['tool_name'] },
  },
  {
    name: 'remember',
    description:
      'Save something lasting to your own memory (preferences, rules the user gave you, facts, a short dated work log entry). Use scope "about_user" ONLY for facts about the user that all bots should know (name, timezone, language). Never store passwords, cards or secrets.',
    inputSchema: { type: 'object', properties: { text: str('What to remember, one short sentence'), scope: { type: 'string', enum: ['me', 'about_user', 'log'] } }, required: ['text'] },
  },
  {
    name: 'forget',
    description: 'Remove memories that contain the given text (from your memory and the shared about-user facts).',
    inputSchema: { type: 'object', properties: { match: str('Text to match') }, required: ['match'] },
  },
  {
    name: 'handoff',
    description:
      'Send an asynchronous message to another bot to hand off work. The other bot wakes up, handles it and can reply later (by calling handoff back). Give one owner per stage. In a group chat the handoff is visible to the group.',
    inputSchema: { type: 'object', properties: { to: str('Name of the bot'), message: str('What the bot should do, with all context it needs') }, required: ['to', 'message'] },
  },
  {
    name: 'ask_choices',
    description: 'Show the user a question with tappable options (A, B, C …). After calling this, end your turn and wait for their answer.',
    inputSchema: { type: 'object', properties: { question: str('Question'), options: { type: 'array', items: { type: 'string' } } }, required: ['question', 'options'] },
  },
  {
    name: 'create_routine',
    description:
      'Create a routine: you run an instruction on a schedule or on an event. Confirm owner, schedule, input, expected result and approval boundary with the user first. A new routine does not run when created. Triggers: schedule, webhook (returns URL+key), watch_url (checks a web page every >=15 min and runs when it changed).',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Short name'),
        instruction: str('What to do on each run, incl. what to do when data is missing and where approval is needed'),
        schedule: SCHEDULE,
        webhook: { type: 'boolean', description: 'Also start on webhook POST' },
        watch_url: str('Web page to watch for changes'),
        watch_every_minutes: { type: 'number' },
      },
      required: ['name', 'instruction'],
    },
  },
  {
    name: 'suggest_routine',
    description: 'Offer the user a routine as a card with Add / Dismiss instead of creating it yourself. Never create routines uninvited; suggest them.',
    inputSchema: { type: 'object', properties: { name: str('Name'), instruction: str('Instruction'), schedule: SCHEDULE }, required: ['name', 'instruction'] },
  },
  { name: 'list_routines', description: 'List your routines with id, schedule and state.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'update_routine',
    description: 'Change, pause/resume or delete one of your routines.',
    inputSchema: {
      type: 'object',
      properties: { id: str('Routine id or name'), name: str('New name'), instruction: str('New instruction'), schedule: SCHEDULE, paused: { type: 'boolean' }, delete: { type: 'boolean' } },
      required: ['id'],
    },
  },
  {
    name: 'make_page',
    description:
      'Create or update a page: a self-contained HTML document (report, dashboard, tracker) that stays in your Library. Inline CSS/JS only, no external requests. To update the SAME page later, pass its page_id. Buttons can run one of your routines via: parent.postMessage({openbot:"runRoutine", id:"<routine id>"}, "*").',
    inputSchema: { type: 'object', properties: { title: str('Page title'), html: str('Complete HTML document'), page_id: str('Existing page id to update') }, required: ['title', 'html'] },
  },
  {
    name: 'save_skill',
    description: 'Save a repeatable process as a skill. By default it becomes one of YOUR skills (only you use it, from your next turn on); scope "all" shares it with all bots. State: when to use it, inputs/access, sequence, validation, output, what needs approval.',
    inputSchema: { type: 'object', properties: { name: str('Skill name'), description: str('One line: when to use it'), instructions: str('Markdown body'), scope: { type: 'string', enum: ['me', 'all'], description: 'me (default): only you. all: shared by all bots.' } }, required: ['name', 'description', 'instructions'] },
  },
  {
    name: 'share_file',
    description: 'Show a file from the shared computer folder to the user as a downloadable file card.',
    inputSchema: { type: 'object', properties: { path: str('Path relative to the computer folder, or absolute inside it'), caption: str('Optional caption') }, required: ['path'] },
  },
  {
    name: 'create_bot',
    description: 'Create a new bot with its own job (only when the user asked for it or agreed). The new bot gets the job as its first message.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Short name'),
        job: str('One clear job, sources, approval boundaries'),
        label: str('Optional short label under the name'),
        shape: { type: 'string', enum: ['circle', 'cloud', 'hex', 'star', 'heart', 'squircle', 'clover', 'pebble'] },
        color: { type: 'string', enum: ['green', 'orange', 'red', 'blue', 'pink', 'teal', 'coral', 'purple', 'yellow'] },
        kit: { type: 'string', enum: ['leitung', 'recherche', 'texter', 'faktencheck', 'coder', 'planer', 'rueckblick'], description: 'Optional role kit: gives the bot the tools and skills of that field (research, writer, fact-check, coder, planner, recap, lead). Leave out for a bot with all tools.' },
      },
      required: ['name', 'job'],
    },
  },
  { name: 'notify', description: 'Send the user a push notification (use sparingly: only when something needs a decision or is urgent).', inputSchema: { type: 'object', properties: { text: str('Short text') }, required: ['text'] } },
  { name: 'list_bots', description: 'List all bots (name, label, job) you could hand work to.', inputSchema: { type: 'object', properties: {} } },
];

function callServer(tool, args) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ tool, args });
    const u = new URL(URL_BASE + '/internal/tool');
    const req = http.request(
      { hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'x-openbot-token': TOKEN } },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(d));
          } catch {
            resolve({ text: `Server-Fehler (${res.statusCode})`, isError: true });
          }
        });
      }
    );
    req.on('error', (e) => resolve({ text: `Open-Bot-Server nicht erreichbar: ${e.message}`, isError: true }));
    req.end(body);
  });
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'openbot', version: '1.0.0' } } });
  }
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: ALLOWED ? TOOLS.filter((t) => t.name === 'approve' || ALLOWED.has(t.name)) : TOOLS } });
  if (method === 'tools/call') {
    const r = await callServer(params?.name, params?.arguments || {});
    return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(r.text ?? '') }], isError: !!r.isError } });
  }
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
});
rl.on('close', () => process.exit(0));

// Handler für die Open-Bot-MCP-Werkzeuge: das, was Bots über den MCP-Server auslösen können.
import fs from 'node:fs';
import path from 'node:path';
import { uid } from './store.js';
import { toolsAllowed, capTag, cleanSkills, LIMITS } from './abilities.js';

const SECRET_RE = /(passwor[dt]|kennwort|\bpin\b|api[-_ ]?key|secret|token|iban|kreditkarte|credit card|cvv|\bsk-[a-z0-9]{16,}|\b\d{13,19}\b)/i;
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 50);

export const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', html: 'text/html',
  mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const mimeOf = (name) => MIME[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';


export function createTools({ store, engine, routines, push, broadcast }) {
  const db = store.db;
  const ok = (text) => ({ text });
  const err = (text) => ({ text, isError: true });

  return async function handle(token, tool, args = {}) {
    const run = engine.runs.get(token);
    if (!run) return err('Unbekannter oder abgelaufener Lauf.');
    const bot = db.bots[run.botId];
    const chat = db.chats[run.chatId];
    if (!bot || !chat) return err('Bot oder Chat existiert nicht mehr.');

    const allow = toolsAllowed(bot);
    if (allow && tool !== 'approve' && !allow.includes(tool)) {
      return err(`Das Werkzeug „${tool}“ gehört nicht zu deinem Fachgebiet. Gib die Aufgabe mit handoff an den Bot weiter, der es kann (list_bots zeigt, wer was kann).`);
    }
    try {
      switch (tool) {
        case 'approve': {
          const r = await engine.requestApproval(run, String(args.tool_name || ''), args.input || {}, args.tool_use_id);
          return ok(JSON.stringify(r));
        }
        case 'remember': {
          const text = clip(String(args.text || '').trim(), 400);
          if (!text) return err('Text fehlt.');
          if (SECRET_RE.test(text)) return err('Das sieht nach einem Geheimnis aus (Passwort, Schlüssel, Kartennummer). So etwas wird nicht gespeichert.');
          const scope = args.scope === 'about_user' ? 'about_user' : args.scope === 'log' ? 'log' : 'me';
          if (scope === 'about_user') {
            if (!db.about.some((m) => m.text.toLowerCase() === text.toLowerCase())) db.about.push({ id: uid(3), text, at: Date.now() });
            db.about = db.about.slice(-60);
          } else {
            if (!bot.memory.some((m) => m.text.toLowerCase() === text.toLowerCase())) bot.memory.push({ id: uid(3), text, at: Date.now(), kind: scope === 'log' ? 'log' : 'note' });
            if (bot.memory.length > 300) bot.memory.splice(0, bot.memory.length - 300);
          }
          store.save();
          broadcast({ type: 'changed', what: 'memory', botId: bot.id });
          return ok('Gemerkt.');
        }
        case 'forget': {
          const m = String(args.match || '').toLowerCase();
          if (!m) return err('Suchtext fehlt.');
          const before = bot.memory.length + db.about.length;
          bot.memory = bot.memory.filter((x) => !x.text.toLowerCase().includes(m));
          db.about = db.about.filter((x) => !x.text.toLowerCase().includes(m));
          store.save();
          return ok(`${before - bot.memory.length - db.about.length} Einträge vergessen.`);
        }
        case 'handoff':
          return engine.handoff(run, args.to, clip(String(args.message || ''), 6000));
        case 'ask_choices': {
          const options = (args.options || []).map((o) => clip(String(o), 120)).slice(0, 8);
          if (options.length < 2) return err('Mindestens zwei Optionen.');
          engine.post(chat.id, { role: 'bot', kind: 'choices', botId: bot.id, question: clip(String(args.question || ''), 500), options, answered: null }, { unread: true });
          return ok('Die Frage ist beim Nutzer. Beende jetzt deinen Zug und warte auf seine Antwort.');
        }
        case 'create_routine': {
          const r = routines.create({ botId: bot.id, ...args });
          const v = routines.view(r);
          engine.post(chat.id, { role: 'system', kind: 'system', text: `Routine „${r.name}“ angelegt: ${v.when}. Sie läuft nicht sofort, sondern zum nächsten Zeitpunkt.` });
          return ok(`Routine angelegt (id ${r.id}): ${v.when}.${v.webhook ? ` Webhook: POST ${v.webhook.url} mit Header "Authorization: Bearer ${v.webhook.key}" – den Nutzer findet beides in den Routinen-Details.` : ''}`);
        }
        case 'suggest_routine': {
          let schedule = null;
          if (args.schedule) schedule = routines.normalize(args.schedule);
          engine.post(chat.id, { role: 'bot', kind: 'routine-suggestion', botId: bot.id, name: clip(args.name || '', 80), instruction: clip(args.instruction || '', 6000), schedule, when: routines.describe({ schedule }), status: 'open' }, { unread: true });
          return ok('Vorschlag liegt beim Nutzer.');
        }
        case 'list_routines': {
          const mine = Object.values(db.routines).filter((r) => r.botId === bot.id).map((r) => `- ${r.id}: ${r.name} – ${routines.describe(r)}${r.paused ? ' (pausiert)' : ''}`);
          return ok(mine.join('\n') || 'Keine Routinen.');
        }
        case 'update_routine': {
          const r = routines.find(args.id, bot.id);
          if (!r || r.botId !== bot.id) return err('Routine nicht gefunden (nur eigene).');
          routines.update(r.id, args);
          return ok(args.delete ? 'Routine gelöscht.' : `Routine aktualisiert: ${routines.describe(r)}`);
        }
        case 'make_page': {
          const html = String(args.html || '');
          if (!html.trim()) return err('HTML fehlt.');
          if (html.length > 2_000_000) return err('Seite ist zu groß (max. 2 MB).');
          let page = args.page_id ? db.pages[args.page_id] : null;
          if (args.page_id && !page) return err('Diese Seite gibt es nicht. Lass page_id weg, um eine neue anzulegen.');
          if (page && page.botId !== bot.id) return err('Diese Seite gehört einem anderen Bot.');
          const isNew = !page;
          if (!page) page = db.pages[uid(4)] = { id: null, botId: bot.id, title: '', createdAt: Date.now(), share: null };
          if (!page.id) {
            page.id = Object.keys(db.pages).find((k) => db.pages[k] === page);
          }
          page.title = clip(String(args.title || page.title || 'Seite'), 100);
          page.updatedAt = Date.now();
          fs.writeFileSync(store.pageFile(page.id), html);
          if (!isNew) for (const m of store.messages(chat.id)) if (m.kind === 'page' && m.pageId === page.id && !m.superseded) engine.updateMsg(chat.id, m, { superseded: true });
          engine.post(chat.id, { role: 'bot', kind: 'page', botId: bot.id, pageId: page.id, title: page.title, updated: !isNew }, { unread: true });
          store.save();
          broadcast({ type: 'changed', what: 'pages' });
          return ok(`Seite ${isNew ? 'angelegt' : 'aktualisiert'} (page_id ${page.id}). Merke dir die page_id für spätere Änderungen.`);
        }
        case 'save_skill': {
          const name = slug(args.name);
          if (!name) return err('Name fehlt.');
          if (args.scope !== 'all') {
            // Eigener Skill: steht nur im Prompt dieses Bots und macht ihn in seinem Fachgebiet besser.
            const label = String(args.name).trim().slice(0, LIMITS.name);
            const entry = cleanSkills([{ name: label, description: args.description, instructions: args.instructions }])[0];
            if (!entry) return err('Name und Anleitung dürfen nicht leer sein.');
            const own = bot.skills || (bot.skills = []);
            const i = own.findIndex((x) => x.name.toLowerCase() === entry.name.toLowerCase());
            if (i >= 0) own[i] = { ...entry, id: own[i].id };
            else if (own.length >= LIMITS.skills) return err(`Du hast schon ${LIMITS.skills} Skills. Bitte den Nutzer, einen zu löschen (Bot-Profil › Fähigkeiten).`);
            else own.push(entry);
            store.save();
            broadcast({ type: 'changed', what: 'bots' });
            engine.post(chat.id, { role: 'system', kind: 'system', text: `${bot.name} hat den Skill „${entry.name}“ gelernt.` });
            return ok(`Skill „${entry.name}“ gespeichert. Er steht ab deinem nächsten Zug in deinen Skills.`);
          }
          const dir = path.join(engine.COMPUTER, '.claude', 'skills', name);
          fs.mkdirSync(dir, { recursive: true });
          const body = `---\nname: ${name}\ndescription: ${String(args.description || '').replace(/\n/g, ' ').slice(0, 300)}\n---\n\n${String(args.instructions || '')}\n`;
          fs.writeFileSync(path.join(dir, 'SKILL.md'), body);
          broadcast({ type: 'changed', what: 'skills' });
          engine.post(chat.id, { role: 'system', kind: 'system', text: `Skill „${name}“ gespeichert. Alle Bots können ihn mit seinem Namen nutzen.` });
          return ok(`Skill „${name}“ für alle Bots gespeichert.`);
        }
        case 'share_file': {
          const abs = path.resolve(engine.COMPUTER, String(args.path || ''));
          if (!abs.startsWith(engine.COMPUTER + path.sep)) return err('Nur Dateien im Computer-Ordner.');
          if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return err('Datei nicht gefunden.');
          const rel = path.relative(engine.COMPUTER, abs);
          engine.post(chat.id, { role: 'bot', kind: 'file', botId: bot.id, name: path.basename(abs), path: rel, size: fs.statSync(abs).size, mime: mimeOf(abs), caption: clip(args.caption || '', 300) }, { unread: true });
          return ok('Datei gezeigt.');
        }
        case 'create_bot': {
          const nb = engine.createBot({ name: args.name, label: args.label, shape: args.shape, color: args.color, job: args.job, kit: args.kit });
          const nc = engine.ensureBotChat(nb.id);
          engine.post(chat.id, { role: 'system', kind: 'system', text: `${bot.name} hat den Bot „${nb.name}“ angelegt.` });
          engine.enqueue({ chatId: nc.id, botId: nb.id, source: 'handoff', hops: (run.hops || 0) + 1, prompt: `Du wurdest gerade angelegt. Deine Aufgabe: ${nb.job}\n\nMerke dir die Aufgabe mit remember und stell dich dem Nutzer in einem Satz vor.` });
          return ok(`Bot „${nb.name}“ angelegt und gestartet.`);
        }
        case 'notify': {
          push.send({ title: bot.name, body: clip(args.text || '', 160), url: `/#/c/${chat.id}`, tag: chat.id }).catch(() => {});
          return ok('Benachrichtigung gesendet.');
        }
        case 'list_bots':
          return ok(Object.values(db.bots).map((b) => `- ${b.name}${b.label ? ` (${b.label})` : ''}${b.job ? `: ${clip(b.job, 160)}` : ''}${capTag(b) ? ` [${capTag(b)}]` : ''}${b.id === bot.id ? ' ← du' : ''}`).join('\n'));
        default:
          return err(`Unbekanntes Werkzeug: ${tool}`);
      }
    } catch (e) {
      return err(e.message || String(e));
    }
  };
}

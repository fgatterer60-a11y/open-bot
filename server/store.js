// Speicher: eine JSON-Datei für Bots/Chats/Routinen/Einstellungen, pro Chat eine Nachrichtendatei.
// Schreibt verzögert und atomar (tmp + rename), damit nichts halb geschrieben auf der Platte liegt.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const uid = (n = 6) => crypto.randomBytes(n).toString('hex');

export const COLORS = ['ink', 'green', 'orange', 'red', 'blue', 'pink', 'teal', 'coral', 'purple', 'yellow'];
export const SHAPES = ['circle', 'cloud', 'hex', 'star', 'heart', 'squircle', 'clover', 'pebble'];

const defaults = () => ({
  v: 1,
  settings: {
    timezone: 'auto', // 'auto' = Zeitzone des Macs
    appearance: 'system', // system | light | dark
    accent: 'bot', // bot | black
    autoReview: true,
    rules: [], // { id, text, mode: 'ask' | 'allow' }
    maxHops: 6, // Bot-zu-Bot-Züge pro Nachricht von dir
    checkins: false, // Initiative: primärer Bot meldet sich von selbst
    checkinHours: 6,
    spellcheck: true,
    groupAck: true, // Gruppen: sofort eine kurze Statusmeldung, bevor die Bots arbeiten
    defaultModel: 'sonnet',
    language: 'en',
  },
  about: [], // Fakten über dich, die alle Bots kennen: { id, text, at }
  sections: [], // Abschnitte in der Bot-Liste
  primaryBotId: null,
  bots: {},
  chats: {},
  routines: {},
  pages: {},
  apps: {}, // verbundene MCP-Server
  usage: [], // { at, botId, chatId, source, cost, inTok, outTok, model }
  limits: null, // ungenutzt (es gibt kein Abo-Limit)
  introDone: false,
});

export function createStore(dataDir) {
  fs.mkdirSync(path.join(dataDir, 'chats'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'pages'), { recursive: true });
  const file = path.join(dataDir, 'db.json');
  let db = defaults();
  let recovered = null;
  try {
    const raw = fs.readFileSync(file, 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Datei ist beschädigt (z. B. Absturz beim Schreiben): nicht überschreiben, sondern sichern und sauber neu beginnen
      const backup = `db.json.defekt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      fs.copyFileSync(file, path.join(dataDir, backup));
      recovered = backup;
      console.error(`\n⚠️  ${file} ist beschädigt und wurde als ${backup} gesichert. Open Bot beginnt mit leeren Daten.\n`);
      throw new Error('defekt');
    }
    db = { ...defaults(), ...parsed, settings: { ...defaults().settings, ...(parsed.settings || {}) } };
    // Ältere Daten: das Feld hieß früher crewGroups
    for (const b of Object.values(db.bots || {})) {
      if (b && b.crewGroups !== undefined) {
        if (b.toolGroups === undefined) b.toolGroups = b.crewGroups;
        delete b.crewGroups;
      }
    }
  } catch {
    /* erster Start */
  }

  const writeAtomic = (f, data) => {
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, f);
  };

  let timer = null;
  const save = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      db.usage = db.usage.slice(-3000);
      writeAtomic(file, JSON.stringify(db));
    }, 200);
  };

  // ---- Nachrichten pro Chat (im Speicher gehalten, verzögert geschrieben) ----
  const msgs = new Map();
  const msgTimers = new Map();
  const chatFile = (id) => path.join(dataDir, 'chats', `${id.replace(/[^\w-]/g, '')}.json`);
  const messages = (chatId) => {
    if (!msgs.has(chatId)) {
      let arr = [];
      try {
        arr = JSON.parse(fs.readFileSync(chatFile(chatId), 'utf8'));
      } catch {
        /* neu */
      }
      msgs.set(chatId, arr);
    }
    return msgs.get(chatId);
  };
  const saveMessages = (chatId) => {
    if (msgTimers.has(chatId)) return;
    msgTimers.set(
      chatId,
      setTimeout(() => {
        msgTimers.delete(chatId);
        writeAtomic(chatFile(chatId), JSON.stringify(msgs.get(chatId) || []));
      }, 250)
    );
  };

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      writeAtomic(file, JSON.stringify(db));
    }
    for (const [id, t] of msgTimers) {
      clearTimeout(t);
      msgTimers.delete(id);
      writeAtomic(chatFile(id), JSON.stringify(msgs.get(id) || []));
    }
  }
  process.on('exit', flush);

  return {
    db,
    recovered,
    save,
    flush,
    messages,
    saveMessages,
    addMessage(chatId, m) {
      const arr = messages(chatId);
      const msg = { id: uid(5), at: Date.now(), ...m };
      arr.push(msg);
      if (arr.length > 5000) arr.splice(0, arr.length - 5000);
      saveMessages(chatId);
      return msg;
    },
    findMessage(chatId, id) {
      return messages(chatId).find((m) => m.id === id);
    },
    deleteChatFile(chatId) {
      msgs.delete(chatId);
      try {
        fs.rmSync(chatFile(chatId), { force: true });
      } catch {
        /* egal */
      }
    },
    pageFile: (id) => path.join(dataDir, 'pages', `${id.replace(/[^\w-]/g, '')}.html`),
  };
}

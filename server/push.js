// Web Push: VAPID-Schlüssel + gespeicherte Abos der Viewer.
import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';

export function createPush(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, 'vapid.json');
  const subsFile = path.join(dataDir, 'subscriptions.json');

  let keys;
  try {
    keys = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  } catch {
    keys = webpush.generateVAPIDKeys();
    fs.writeFileSync(keyFile, JSON.stringify(keys, null, 2), { mode: 0o600 });
    console.log('[push] neue VAPID-Schlüssel erzeugt');
  }

  // Apples Push-Dienst verlangt ein "subject" (mailto: oder https:). Bewusst neutral,
  // per Umgebungsvariable VAPID_SUBJECT überschreibbar.
  const subject = process.env.VAPID_SUBJECT || 'mailto:openbot@example.com';
  webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);

  let subs = [];
  try {
    subs = JSON.parse(fs.readFileSync(subsFile, 'utf8'));
  } catch {
    subs = [];
  }
  const save = () => fs.writeFileSync(subsFile, JSON.stringify(subs, null, 2));

  return {
    publicKey: keys.publicKey,
    count: () => subs.length,

    subscribe(sub) {
      if (!sub || typeof sub.endpoint !== 'string' || !sub.keys) throw new Error('ungültiges Abo');
      subs = subs.filter((s) => s.endpoint !== sub.endpoint);
      subs.push({ endpoint: sub.endpoint, keys: sub.keys });
      save();
    },

    unsubscribe(endpoint) {
      subs = subs.filter((s) => s.endpoint !== endpoint);
      save();
    },

    async send(payload) {
      const body = JSON.stringify(payload);
      const dead = [];
      let delivered = 0;
      const errors = [];
      await Promise.all(
        subs.map(async (s) => {
          try {
            await webpush.sendNotification(s, body, { TTL: 300, urgency: 'high' });
            delivered++;
          } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) dead.push(s.endpoint);
            else {
              console.warn('[push] Fehler', err.statusCode || '', err.body || err.message);
              errors.push(`${err.statusCode || ''} ${err.body || err.message}`.trim());
            }
          }
        })
      );
      if (dead.length) {
        subs = subs.filter((s) => !dead.includes(s.endpoint));
        save();
      }
      return { delivered, removed: dead.length, errors };
    },
  };
}

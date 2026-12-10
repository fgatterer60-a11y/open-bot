// Passwort für Open Bot festlegen oder ändern:  npm run password
// Danach sind alle Geräte abgemeldet und melden sich mit dem neuen Passwort neu an.
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createAuth } from '../server/auth.js';

const DATA_DIR = process.env.OPENBOT_DATA ? path.resolve(process.env.OPENBOT_DATA) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const MIN = 10;

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      // Eingabe nicht anzeigen, nur die Frage.
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

if (!process.stdin.isTTY) {
  console.error('Bitte direkt im Terminal ausführen:  npm run password');
  process.exit(1);
}

const auth = createAuth(DATA_DIR);
console.log(auth.hasPassword() ? 'Neues Passwort für Open Bot festlegen (alle Geräte werden abgemeldet).' : 'Passwort für Open Bot festlegen.');
console.log(`Mindestens ${MIN} Zeichen. Tipp: drei, vier zufällige Wörter sind sicher und leicht zu tippen.\n`);

const a = await askHidden('Passwort: ');
if (a.length < MIN) {
  console.error(`Zu kurz – mindestens ${MIN} Zeichen.`);
  process.exit(1);
}
const b = await askHidden('Noch einmal: ');
if (a !== b) {
  console.error('Die beiden Eingaben sind verschieden. Nichts geändert.');
  process.exit(1);
}
await auth.setPassword(a);
console.log('Gespeichert. Auf jedem Gerät einmal mit diesem Passwort anmelden.');

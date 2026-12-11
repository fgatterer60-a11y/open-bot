import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkStdio, checkHttp } from '../server/mcp-check.js';

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-mcp.mjs');
const stdio = (mode) => ({ type: 'stdio', command: process.execPath, args: [FAKE, mode] });

test('stdio: funktionierender Server wird angenommen und Tools gezählt', async () => {
  const r = await checkStdio(stdio('ok'), 10000);
  assert.equal(r.ok, true);
  assert.deepEqual(r.tools, ['a', 'b']);
});
test('stdio: Absturz, Schweigen, leere Tool-Liste und fehlender Befehl werden abgelehnt', async () => {
  const crash = await checkStdio(stdio('crash'), 10000);
  assert.equal(crash.ok, false);
  assert.match(crash.error, /Beendet sich sofort/);
  assert.match(crash.error, /Zugangsdaten fehlen/);
  const silent = await checkStdio(stdio('silent'), 1200);
  assert.equal(silent.ok, false);
  assert.match(silent.error, /Keine Antwort/);
  const empty = await checkStdio(stdio('empty'), 10000);
  assert.equal(empty.ok, false);
  assert.match(empty.error, /keine Tools/);
  const none = await checkStdio({ type: 'stdio', command: 'gibt-es-nicht-xyz', args: [] }, 10000);
  assert.equal(none.ok, false);
  assert.match(none.error, /nicht gefunden/);
});
test('http: Schlüssel wird gesendet, falscher wird abgelehnt, Schlüssel taucht nie im Fehler auf', async () => {
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer richtig-12345') {
        res.writeHead(401).end('no');
        return;
      }
      const m = body ? JSON.parse(body) : {};
      if (m.method === 'initialize') res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 's1' }).end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'x', version: '1' } } })}\n\n`);
      else if (m.method === 'tools/list') res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 't1' }] } }));
      else res.writeHead(202).end();
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/mcp`;
  try {
    const good = await checkHttp({ type: 'http', url, headers: { Authorization: 'Bearer richtig-12345' } }, 5000);
    assert.equal(good.ok, true);
    assert.deepEqual(good.tools, ['t1']);
    const bad = await checkHttp({ type: 'http', url, headers: { Authorization: 'Bearer falsch-99999' } }, 5000);
    assert.equal(bad.ok, false);
    assert.match(bad.error, /Zugriff verweigert/);
    assert.ok(!bad.error.includes('falsch-99999'));
  } finally {
    srv.close();
  }
});

test('Zapier-Antwort mit angehängter „Action run ID“-Zeile wird gelesen', async () => {
  const { parseLooseJson } = await import('../server/mcp-check.js');
  const j = parseLooseJson('{"results":[{"a":"} x"}]}Action run ID: run_123.');
  assert.deepEqual(j.results, [{ a: '} x' }]);
  assert.throws(() => parseLooseJson('kein json'));
});

test('HTTP-App: Fehler erscheinen als Sätze ohne Statuscode oder Systemcode', async () => {
  for (const [status, expect] of [[404, /keinen App-Server/], [500, /Fehler aufgetreten/], [429, /keine weiteren Anfragen/], [418, /nicht angenommen/]]) {
    const srv = http.createServer((req, res) => { res.writeHead(status); res.end('x'); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const r = await checkHttp({ type: 'http', url: `http://127.0.0.1:${srv.address().port}/mcp` }, 5000);
    srv.close();
    assert.equal(r.ok, false);
    assert.match(r.error, expect);
    assert.ok(!/\b\d{3}\b/.test(r.error), `kein Statuscode in: ${r.error}`);
  }
  // nichts hört zu: verständlich statt ECONNREFUSED
  const tmp = http.createServer();
  await new Promise((r) => tmp.listen(0, '127.0.0.1', r));
  const port = tmp.address().port;
  tmp.close();
  const gone = await checkHttp({ type: 'http', url: `http://127.0.0.1:${port}/mcp` }, 5000);
  assert.match(gone.error, /läuft kein Server/);
  assert.ok(!/ECONN/.test(gone.error));
});

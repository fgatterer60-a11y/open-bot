// Minimaler MCP-Server über stdio für Tests. Modus per Argument: ok | silent | crash | empty
const mode = process.argv[2] || 'ok';
if (mode === 'crash') {
  console.error('boom: Zugangsdaten fehlen');
  process.exit(3);
}
let buf = '';
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim() || mode === 'silent') continue;
    const m = JSON.parse(line);
    if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } });
    else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: mode === 'empty' ? [] : [{ name: 'a', inputSchema: { type: 'object' } }, { name: 'b', inputSchema: { type: 'object' } }] } });
  }
});
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');

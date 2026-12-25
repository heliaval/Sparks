// WebStorm's own agent connection, from the shell.  node ws.mjs list   |   node ws.mjs <tool> '<json arguments>'
const url = 'http://127.0.0.1:64542/stream';
let sid;
const send = async (msg) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}), IJ_MCP_SERVER_PROJECT_PATH: process.cwd().replaceAll('\\', '/') }, body: JSON.stringify(msg), signal: AbortSignal.timeout(110000) });
  sid ||= r.headers.get('mcp-session-id');
  if (msg.id === undefined) { await r.body?.cancel(); return; }
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 300));
  if ((r.headers.get('content-type') || '').includes('json')) return r.json();
  let buf = ''; for await (const c of r.body) { buf += new TextDecoder().decode(c); for (const l of buf.split('\n')) if (l.startsWith('data:')) { try { const j = JSON.parse(l.slice(5)); if (j.id === msg.id) return j; } catch {} } }
};
await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } } });
await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
const [tool, args = '{}'] = process.argv.slice(2);
if (tool === 'list') { const r = await send({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); for (const t of r.result.tools) console.log('- ' + t.name + '(' + Object.keys(t.inputSchema?.properties || {}).join(', ') + '): ' + (t.description || '').replace(/\s+/g, ' ').slice(0, 130)); }
else { const r = await send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: { projectPath: process.cwd().replaceAll('\\', '/'), ...JSON.parse(args) } } }); console.log(r.error ? 'ERROR ' + JSON.stringify(r.error) : (r.result.content || []).map(c => c.text).join('\n')); }
process.exit(0);

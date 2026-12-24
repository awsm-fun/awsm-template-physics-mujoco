// Calls a tool of the scene or audio editor's MCP server from the command line,
// for when an MCP client has lost its connection to it. The editor itself must
// be open in a browser tab (.claude/skills/asset-pipeline).
//
//   node tools/editor.mjs scene                            list the tools
//   node tools/editor.mjs scene pairing_status
//   node tools/editor.mjs scene insert_primitive '{"shape":"box"}'
//   node tools/editor.mjs scene screenshot_scene '{"width":1600}' shot.png
import { writeFileSync } from 'node:fs';

const [editor, tool, args = '{}', imageFile] = process.argv.slice(2);
const port = { scene: 9086, audio: 9171 }[editor];
if (!port) {
  console.error("Usage: node tools/editor.mjs scene|audio [tool ['{json arguments}' [image file]]]");
  process.exit(2);
}

const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
async function send(message) {
  const response = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', ...message }),
    signal: AbortSignal.timeout(300_000),
  });
  const session = response.headers.get('mcp-session-id');
  if (session) headers['mcp-session-id'] = session;
  const text = await response.text();
  if (!response.ok) throw new Error(`the server answered ${response.status}: ${text}`);
  if (message.id === undefined) return undefined;
  // Either plain JSON, or a stream of events with one message on each `data:` line.
  const answer = text
    .split('\n')
    .map((line) => line.replace(/^data:\s*/, '').trim())
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
    .find((reply) => reply.id === message.id);
  if (!answer) throw new Error('the server gave no answer');
  if (answer.error) throw new Error(answer.error.message);
  return answer.result;
}

try {
  await send({
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'editor.mjs', version: '1' } },
  });
  await send({ method: 'notifications/initialized' });
  if (!tool) {
    const { tools } = await send({ id: 2, method: 'tools/list' });
    for (const { name, description = '' } of tools) console.log(`${name}: ${description.split('\n')[0].slice(0, 120)}`);
  } else {
    const result = await send({ id: 2, method: 'tools/call', params: { name: tool, arguments: JSON.parse(args) } });
    for (const part of result.content) {
      if (part.type !== 'image') console.log(part.text ?? JSON.stringify(part));
      else if (imageFile) writeFileSync(imageFile, Buffer.from(part.data, 'base64'));
      else console.log('(an image: give a file name after the arguments to keep it)');
    }
    if (result.isError) process.exitCode = 1;
  }
} catch (error) {
  const refused = error.cause?.code === 'ECONNREFUSED';
  console.error(refused ? `Nothing is listening on port ${port}. Start it with: task editors` : `${tool ?? 'list'}: ${error.message}`);
  process.exitCode = 1;
}

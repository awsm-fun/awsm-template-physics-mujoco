// The awsm-renderer scene editor in a cloud session, which has no GPU. It is the
// version this project's Cargo.lock asks for, so it saves what the app can read.
//
//   node tools/cloud/editor.mjs start                     get it, open it, and leave it running
//   node tools/cloud/editor.mjs tools [name]              its tools, or all about one of them
//   node tools/cloud/editor.mjs call <tool> ['<json>'] [--out file.png]
//   node tools/cloud/editor.mjs stop
//
// Needs Node 22 and the Chrome that setup.sh makes. The editor and its MCP server
// come from awsm-renderer's GitHub release, and are kept in ~/.cache/awsm-editor.
// While it runs, the files of this project are at http://localhost:9085/project/.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.WEBGPU_CHROME || '/opt/webgpu/chrome';
const PAGE_PORT = 9085, MCP_PORT = 9086;
const project = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const run = path.join(os.tmpdir(), 'awsm-editor'), pidFile = path.join(run, 'pid'), readyFile = path.join(run, 'ready');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const fail = (why) => { console.error(`✗ ${why}`); process.exit(1); };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

// The process id of a running editor, or 0. The id may be another program's by now.
function running() {
  const pid = Number(read(pidFile));
  return pid && read(`/proc/${pid}/cmdline`).includes('editor.mjs') ? pid : 0;
}

// Ends a Chrome or MCP server that is left over because `serve` itself was killed.
function clear() {
  for (const pid of read(path.join(run, 'children')).split('\n').filter(Boolean)) {
    if (read(`/proc/${pid}/cmdline`).includes('awsm-editor')) try { process.kill(-pid, 'SIGKILL'); } catch {}
  }
}

// What the MCP server says about the editor page, or null.
const health = () => fetch(`http://127.0.0.1:${MCP_PORT}/health`).then((answer) => answer.json()).catch(() => null);

// ── Getting it ───────────────────────────────────────────────────────────────

function get(version) {
  const home = path.join(os.homedir(), '.cache/awsm-editor', version);
  const from = `https://github.com/awsm-fun/awsm-renderer/releases/download/v${version}`;
  for (const [folder, name] of [['page', 'awsm-renderer-scene-editor'], ['mcp', 'awsm-renderer-scene-mcp-x86_64-unknown-linux-gnu']]) {
    const to = path.join(home, folder), temp = `${to}.new`, file = path.join(temp, 'archive');
    if (fs.existsSync(to)) continue;
    fs.rmSync(temp, { recursive: true, force: true });
    fs.mkdirSync(temp, { recursive: true });
    // curl, because it knows a cloud session's proxy.
    const curl = (...args) => execFileSync('curl', ['-fsSL', '--retry', '3', '--connect-timeout', '20', '--max-time', '300', ...args], { encoding: 'utf8' });
    try {
      curl('-o', file, `${from}/${name}.tar.xz`);
      const sum = curl(`${from}/${name}.tar.xz.sha256`).split(/\s/)[0];
      if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sum) throw new Error('its checksum is wrong');
      execFileSync('tar', ['-xf', file, '-C', temp, '--strip-components=1']);
    } catch (error) {
      fail(`couldn't get ${name}.tar.xz of awsm-renderer ${version}: ${error.message}\nThe editor is part of its releases since 0.49.1.`);
    }
    fs.rmSync(file);
    fs.renameSync(temp, to);
  }
  return home;
}

async function start() {
  if (running()) {
    await ready();
    if (!(await health())?.editor_attached) fail('it is running, but its page is gone, with everything since the last save. Do stop, then start.');
    return console.log('It is already running.');
  }
  if (!fs.existsSync(CHROME)) fail(`no Chrome at ${CHROME}: this is for a cloud session, after: bash tools/cloud/setup.sh webgpu`);
  const lock = read(path.join(project, 'Cargo.lock')) || read(path.join(project, 'renderer/Cargo.lock'));
  const version = lock.match(/name = "awsm-renderer-scene"\nversion = "(.+)"/)?.[1];
  if (!version) fail('no awsm-renderer-scene in Cargo.lock');
  const home = get(version);

  clear();
  fs.rmSync(run, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  fs.mkdirSync(run);
  const log = fs.openSync(path.join(run, 'editor.log'), 'w');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve', home], { detached: true, stdio: ['ignore', log, log] });
  child.unref();
  fs.writeFileSync(pidFile, String(child.pid));
  await ready();
  console.log(`The scene editor ${version} is open, with an empty scene. Stop it when you are done: it keeps the processor busy.`);
}

async function ready() {
  while (!fs.existsSync(readyFile)) {
    if (!running()) fail(`the editor didn't start. Its logs are in ${run}\n${read(path.join(run, 'editor.log')).slice(-2000)}`);
    await sleep(200);
  }
}

async function stop() {
  const pid = running();
  if (!pid) { clear(); return console.log('It is not running.'); }
  process.kill(pid);
  while (running()) await sleep(100);
  console.log('Stopped.');
}

// ── Running it: the page, the MCP server and Chrome, until one of them stops ─

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };

// The file a web address means, if it is in the folder and not hidden (.git, .env).
function fileIn(folder, address) {
  let file;
  try { file = fs.realpathSync(path.join(folder, decodeURIComponent(address))); } catch { return null; }
  const inside = path.relative(folder, file);
  return inside.split(path.sep).some((part) => part.startsWith('.')) || !fs.statSync(file).isFile() ? null : file;
}

async function serve(home) {
  const children = [];
  let quitting = false;
  const quit = async (why) => {
    if (quitting) return;
    quitting = true;
    if (why) console.error(`✗ ${why}`);
    // Wait until they are gone, so that the next start finds the ports free.
    const gone = children.map((child) => child.exitCode !== null || child.signalCode || new Promise((done) => child.once('exit', done)));
    for (const child of children) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    await Promise.race([Promise.all(gone), sleep(5000)]);
    process.exit(why ? 1 : 0);
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => quit());
  for (const event of ['uncaughtException', 'unhandledRejection']) process.on(event, (error) => quit(error.message));
  const open = (name, command, args) => {
    const log = fs.openSync(path.join(run, `${name}.log`), 'w');
    const child = spawn(command, args, { detached: true, stdio: ['ignore', log, log] });
    children.push(child);
    if (child.pid) fs.appendFileSync(path.join(run, 'children'), `${child.pid}\n`);
    child.on('error', (error) => quit(`${name} didn't start: ${error.message}`));
    child.on('exit', () => quit(`${name} stopped:\n${read(path.join(run, `${name}.log`)).slice(-1500)}`));
  };

  const page = path.join(home, 'page');
  const server = http.createServer((request, response) => {
    const pathname = request.url.split('?')[0];
    const file = pathname.startsWith('/project/') ? fileIn(project, pathname.slice(9)) : fileIn(page, pathname === '/' ? 'index.html' : pathname);
    if (!file) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    pipeline(fs.createReadStream(file), response, () => {});
  });
  await new Promise((done) => server.listen(PAGE_PORT, '127.0.0.1', done));
  open('mcp', path.join(home, 'mcp/awsm-renderer-scene-mcp'), ['--port', String(MCP_PORT)]);
  // The page asks another site for a font. It has to do without at once, not wait for it.
  open('chrome', CHROME, [`--user-data-dir=${run}/profile`, '--no-proxy-server', '--mute-audio', '--window-size=1600,1000',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    `http://localhost:${PAGE_PORT}/?mcp=http://127.0.0.1:${MCP_PORT}`]);

  setTimeout(() => { if (!fs.existsSync(readyFile)) quit('the editor page did not connect in 3 minutes'); }, 180e3);
  for (;;) {
    const state = await health();
    if (state?.last_boot_error) return quit(`the editor page failed: ${JSON.stringify(state.last_boot_error)}`);
    if (state?.editor_attached) break;
    await sleep(300);
  }
  fs.writeFileSync(readyFile, '');
}

// ── Its tools ────────────────────────────────────────────────────────────────

// Not fetch(), which gives up after five minutes: an export can take longer here.
function post(session, message, method = 'POST') {
  return new Promise((done, failed) => {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session && { 'mcp-session-id': session }) };
    const request = http.request({ host: '127.0.0.1', port: MCP_PORT, path: '/mcp', method, headers }, (response) => {
      let text = '';
      response.setEncoding('utf8').on('data', (part) => { text += part; }).on('error', failed).on('end', () => {
        if (response.statusCode >= 400) return failed(new Error(`the MCP server says ${response.statusCode}: ${text.slice(0, 500)}`));
        const lines = text.startsWith('{') ? [text] : text.split('\n').filter((line) => /^data: *\{/.test(line)).map((line) => line.slice(5));
        done({ session: response.headers['mcp-session-id'], answer: lines.map((line) => JSON.parse(line)).find((line) => line.id === message?.id) });
      });
    });
    request.on('error', failed).end(message && JSON.stringify({ jsonrpc: '2.0', ...message }));
  });
}

async function ask(method, params) {
  if (!running()) fail('the editor is not running: node tools/cloud/editor.mjs start');
  const { session } = await post(null, { id: 0, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'cloud-editor', version: '1' } } });
  await post(session, { method: 'notifications/initialized' });
  const { answer } = await post(session, { id: 1, method, params });
  await post(session, null, 'DELETE').catch(() => {});
  if (!answer) fail('no answer from the MCP server');
  if (answer.error) fail(answer.error.message);
  return answer.result;
}

async function tools(name) {
  const { tools: all } = await ask('tools/list', {});
  if (!name) return console.log(all.map((tool) => `${tool.name}: ${(tool.description ?? '').split(/(?<=\.) /)[0].slice(0, 160)}`).join('\n'));
  const tool = all.find((one) => one.name === name);
  if (!tool) fail(`no tool ${name}`);
  console.log(`${tool.description}\n\n${JSON.stringify(tool.inputSchema, null, 2)}`);
}

async function call([name, ...rest]) {
  const at = rest.indexOf('--out');
  const out = at < 0 ? null : rest.splice(at, 2)[1];
  if (!name || rest.length > 1 || (at >= 0 && !out)) usage();
  let args;
  try { args = JSON.parse(rest[0] ?? '{}'); } catch (error) { fail(`the arguments are not JSON: ${error.message}`); }
  const result = await ask('tools/call', { name, arguments: args });
  for (const part of result.content ?? []) {
    if (part.type !== 'image') console.log(part.text ?? JSON.stringify(part));
    else if (out) { fs.writeFileSync(out, Buffer.from(part.data, 'base64')); console.log(out); }
    else console.log('A picture. Add --out file.png to keep it.');
  }
  if (result.isError) process.exit(1);
}

function usage() {
  console.error(read(fileURLToPath(import.meta.url)).split('\n').slice(3, 7).map((line) => line.replace(/^\/\/ +/, '')).join('\n'));
  process.exit(2);
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'start') await start();
  else if (command === 'stop') await stop();
  else if (command === 'serve' && rest[0]) serve(rest[0]);
  else if (command === 'tools') await tools(rest[0]);
  else if (command === 'call') await call(rest);
  else usage();
} catch (error) {
  fail(error.message);
}

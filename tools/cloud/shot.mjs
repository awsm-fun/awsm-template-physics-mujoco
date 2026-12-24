// Pictures of a WebGPU page on a machine with no GPU, where ordinary screenshots
// show a blank canvas. Needs Node 22 and the Chrome that setup.sh makes.
//
//   node tools/cloud/shot.mjs http://127.0.0.1:9000 [--out shot.png] [--size 960x540]
//     [--ready '<js>'] [--frames 10] [--do '<js>']... [--minutes 10]
//
// --ready   wait until this is true in the page, such as a loading screen being gone
// --frames  then wait for this many more drawn frames
// --do      run this in the page, wait for the frames again and take another picture
//           (shot-2.png, shot-3.png, …); can be given several times
//
// It finds the canvas in the page or in any worker, and copies the frame out
// inside WebGPU. Text and menus around the canvas aren't in the picture, so it
// prints the page's text. Only for pages on this machine: it goes around the proxy.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const CHROME = process.env.WEBGPU_CHROME || '/opt/webgpu/chrome';
const fail = (why) => { console.error(`✗ ${why}`); process.exit(1); };
const { values: opt, positionals: [url] } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: 'shot.png' }, size: { type: 'string', default: '960x540' },
    ready: { type: 'string', default: 'true' }, frames: { type: 'string', default: '10' },
    do: { type: 'string', multiple: true, default: [] }, minutes: { type: 'string', default: '10' },
  },
});
if (!url) fail('which page? node tools/cloud/shot.mjs <url>');
if (!/^\d+x\d+$/.test(opt.size)) fail('--size is <width>x<height>');
if (!/^[1-9]\d*$/.test(opt.frames)) fail('--frames is a whole number, at least 1');
if (!(Number(opt.minutes) > 0)) fail('--minutes is a number');
if (!fs.existsSync(CHROME)) fail(`no Chrome at ${CHROME}: this is for a cloud session, after: bash tools/cloud/setup.sh webgpu`);
const [width, height] = opt.size.split('x').map(Number);

const began = Date.now();
const log = (...line) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...line);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'webgpu-shot-'));
const chromeLog = path.join(temp, 'chrome.log');
const chrome = spawn(CHROME, [`--user-data-dir=${temp}/profile`, '--no-proxy-server', '--mute-audio', '--remote-debugging-port=0', 'about:blank'],
  { detached: true, stdio: ['ignore', 'ignore', fs.openSync(chromeLog, 'w')] });

let quitting = false;
async function quit(code) {
  if (quitting) return;
  quitting = true;
  const gone = chrome.exitCode !== null || new Promise((done) => chrome.once('exit', done));
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
  await Promise.race([gone, sleep(5000)]);
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  process.exit(code);
}
chrome.on('error', (error) => fail(`Chrome didn't start: ${error.message}`));
chrome.on('exit', () => {
  if (quitting) return;
  log('✗ Chrome stopped. The end of its log:\n' + fs.readFileSync(chromeLog, 'utf8').slice(-2000));
  quit(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => quit(1));

// Runs in the page and in every worker before their own code does.
function hook() {
  if (self.__shot) return;
  if (!self.GPUCanvasContext) {
    // A worker that hasn't started has no WebGPU yet. Its canvas comes in a
    // message, so be the first to hear the first one.
    if (!self.document) self.addEventListener('message', hook, { once: true });
    return;
  }
  const say = (kind, value) => console.debug('webgpu-shot', kind, String(value));
  const devices = new WeakMap();
  let frames = 0, area = 0, current = null, queued = false, asked = null;
  const wrap = (type, name, around) => {
    const real = type[name];
    type[name] = function (...args) { return around(args, () => real.apply(this, args), this); };
  };
  wrap(GPUAdapter.prototype, 'requestDevice', async (_, go) => {
    const device = await go();
    say('textures', device.limits.maxSampledTexturesPerShaderStage);
    device.addEventListener('uncapturederror', ({ error }) => say('error', `${error.constructor.name}: ${error.message}`));
    device.lost.then(({ reason, message }) => { if (reason !== 'destroyed') say('error', `device lost: ${message}`); });
    return device;
  });
  wrap(GPUCanvasContext.prototype, 'configure', (args, go, context) => {
    devices.set(context, args[0].device);
    args[0] = { ...args[0], usage: (args[0].usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC };
    return go();
  });
  // The largest canvas is the one to look at.
  wrap(GPUCanvasContext.prototype, 'getCurrentTexture', (_, go, context) => {
    const texture = go(), size = texture.width * texture.height;
    if (size >= area) { area = size; current = { texture, device: devices.get(context) }; }
    return texture;
  });
  // In a worker the canvas's texture is gone as soon as the code that drew it
  // returns. So copy after every submit of the frame: the last one has it all.
  const submit = GPUQueue.prototype.submit;
  wrap(GPUQueue.prototype, 'submit', (_, go) => {
    const result = go();
    if (!current) return result;
    if (asked && frames + 1 >= asked.at) copy(current);
    if (!queued) { queued = true; queueMicrotask(frame); }
    return result;
  });
  function frame() {
    const { width, height } = current.texture, copied = current.copied;
    current = null; area = 0; queued = false;
    if (++frames === 1) say('canvas', `${width}x${height}`);
    if (copied) { const { done, failed } = asked; asked = null; read(copied).then(done, failed); }
  }
  function copy(drawn) {
    const { texture, device } = drawn, { width, height, format } = texture, row = Math.ceil(width * 4 / 256) * 256;
    drawn.copied ??= { width, height, format, row, buffer: device.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }) };
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: drawn.copied.buffer, bytesPerRow: row }, [width, height]);
    submit.call(device.queue, [encoder.finish()]);
  }
  async function read({ width, height, format, row, buffer }) {
    if (!/^(bgra|rgba)8unorm/.test(format)) throw Error(`can't read a ${format} canvas`);
    const [red, blue] = format.startsWith('bgra') ? [2, 0] : [0, 2];
    await buffer.mapAsync(GPUMapMode.READ);
    const from = new Uint8Array(buffer.getMappedRange()), image = new ImageData(width, height), to = image.data;
    for (let y = 0, p = 0; y < height; y++) for (let q = y * row, end = q + width * 4; q < end; q += 4, p += 4) {
      to[p] = from[q + red]; to[p + 1] = from[q + 1]; to[p + 2] = from[q + blue]; to[p + 3] = 255;
    }
    buffer.destroy();
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d', { willReadFrequently: true }).putImageData(image, 0, 0);
    const png = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
    let text = '';
    for (let at = 0; at < png.length; at += 32768) text += String.fromCharCode(...png.subarray(at, at + 32768));
    return btoa(text);
  }
  self.__shot = (later) => new Promise((done, failed) => { asked = { at: frames + later, done, failed }; });
}

const waiting = new Map();
const errors = new Set();
let socket, lastId = 0, textures = 0, notReady = '', drawer; // drawer: whichever of the page and its workers draws
const send = (method, params = {}, sessionId) => new Promise((done, failed) => {
  waiting.set(++lastId, { done, failed, method });
  socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
});
async function run(expression, sessionId) {
  const { result, exceptionDetails: wrong } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (wrong) throw Error(wrong.exception?.description ?? wrong.text);
  return result.value;
}
const follow = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true };
function hear({ data }) {
  const { id, method, params, result, error, sessionId } = JSON.parse(data);
  if (id) {
    const { done, failed, method: asked } = waiting.get(id);
    waiting.delete(id);
    return error ? failed(Error(`${asked}: ${error.message}`)) : done(result);
  }
  if (method === 'Target.attachedToTarget') {
    // Every worker starts paused, so that the hook gets in first. Not awaited:
    // a thread that sleeps may never answer.
    const session = params.sessionId, ignore = () => {};
    send('Runtime.enable', {}, session).catch(ignore);
    send('Target.setAutoAttach', follow, session).catch(ignore);
    send('Runtime.evaluate', { expression: `(${hook})()` }, session).catch(ignore);
    send('Runtime.runIfWaitingForDebugger', {}, session).catch(ignore);
  }
  if (method === 'Runtime.exceptionThrown') log('uncaught', params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  if (method === 'Runtime.consoleAPICalled') {
    const words = params.args.map((arg) => arg.value ?? arg.description);
    if (words[0] !== 'webgpu-shot') { if (['warning', 'error'].includes(params.type)) log(`console ${params.type}:`, words.join(' ')); return; }
    const [, kind, value] = words;
    if (kind === 'textures') textures = Math.max(textures, Number(value));
    if (kind === 'error' && !errors.has(value)) { errors.add(value); log('WebGPU', value); }
    if (kind === 'canvas') { drawer = { session: sessionId }; log(`first frame, ${value}, drawn by ${sessionId ? 'a worker' : 'the page'}`); }
  }
}
async function connect() {
  let target;
  while (!target) {
    await sleep(50);
    try {
      const port = fs.readFileSync(`${temp}/profile/DevToolsActivePort`, 'utf8').split('\n')[0];
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(({ type }) => type === 'page');
    } catch {} // Chrome is still starting
  }
  socket = new WebSocket(target.webSocketDebuggerUrl);
  socket.onmessage = hear;
  await new Promise((open) => { socket.onopen = open; });
}

async function pageText() {
  const text = await Promise.race([run('document.body.innerText.trim().slice(-600)').catch(() => ''), sleep(3000)]);
  if (text) log('the page says:\n' + text);
}
setTimeout(async () => {
  log(`✗ gave up after ${opt.minutes} minutes: ${!drawer ? 'nothing was ever drawn' : notReady || 'it draws, but the picture never came'}`);
  await pageText();
  quit(1);
}, Number(opt.minutes) * 60e3);

try {
  await connect();
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Target.setAutoAttach', follow);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${hook})()` });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const { errorText } = await send('Page.navigate', { url });
  if (errorText) throw Error(`${url}: ${errorText}`);
  while (!drawer) await sleep(100);
  notReady = '--ready never became true';
  while (!await run(`!!(${opt.ready})`).catch((error) => { notReady = `--ready failed: ${error.message}`; })) await sleep(250);
  notReady = '';

  const { dir, name, ext } = path.parse(opt.out);
  fs.mkdirSync(dir || '.', { recursive: true });
  for (const [index, action] of [null, ...opt.do].entries()) {
    if (action) await run(action);
    const file = index ? path.join(dir, `${name}-${index + 1}${ext}`) : opt.out;
    fs.writeFileSync(file, Buffer.from(await run(`__shot(${opt.frames})`, drawer.session), 'base64'));
    log(file);
  }
  await pageText();
  log(`WebGPU errors: ${errors.size}, sampled textures per stage: ${textures}`);
  await quit(errors.size ? 1 : 0);
} catch (error) {
  log('✗', error.message);
  await quit(1);
}

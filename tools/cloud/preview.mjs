// Builds the app and puts it online at an address of its own, to look at on any
// device. Only where somebody has set up a place for it: docs/cloud.md says how.
//
//   node tools/cloud/preview.mjs
//
//   PREVIEW_URL          where people see the previews, such as https://preview.example.com.
//                        Without it, this does nothing
//   PREVIEW_BUCKET       the bucket behind it: https://<account>.r2.cloudflarestorage.com/<bucket>
//   PREVIEW_KEY_ID       a key that can write to that bucket, and to nothing else
//   PREVIEW_KEY_SECRET   its secret
//
// Everybody who has the address can open the preview.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fail = (why) => { console.error(`✗ ${why}`); process.exit(1); };
const setting = (name) => (process.env[name] ?? '').trim().replace(/\/+$/, '');
const site = setting('PREVIEW_URL'), bucket = setting('PREVIEW_BUCKET');
const key = [setting('PREVIEW_KEY_ID'), (process.env.PREVIEW_KEY_SECRET ?? '').trim()];
if (!site) {
  console.log('Previews are not set up here (there is no PREVIEW_URL), so nothing was built or uploaded.');
  process.exit(0);
}
const host = String.raw`(https://[^/\s]+|http://(localhost|127\.0\.0\.1)(:\d+)?)`;
if (!new RegExp(`^${host}$`).test(site)) fail('PREVIEW_URL has to be like https://preview.example.com, with nothing after the name');
if (!new RegExp(`^${host}/[^/\\s]+$`).test(bucket)) fail('PREVIEW_BUCKET has to be like https://<account>.r2.cloudflarestorage.com/<bucket>');
if (!key[0] || !key[1]) fail('PREVIEW_KEY_ID or PREVIEW_KEY_SECRET is missing');

const project = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const name = path.basename(project).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
const folder = `/${name}/${randomBytes(8).toString('hex')}/`;

const TYPES = {
  css: 'text/css', glb: 'model/gltf-binary', html: 'text/html; charset=utf-8', ico: 'image/x-icon', jpg: 'image/jpeg',
  js: 'text/javascript', json: 'application/json', mjs: 'text/javascript', mp3: 'audio/mpeg', ogg: 'audio/ogg', png: 'image/png',
  svg: 'image/svg+xml', toml: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', wasm: 'application/wasm', wav: 'audio/wav',
  webp: 'image/webp', woff2: 'font/woff2',
};

// The address of a file in the bucket, signed so that it can be written for an
// hour: "Signature Version 4", in the query. curl can sign too, but Ubuntu's
// gets it wrong for names with special characters.
const encode = (text) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (secret, text, as) => createHmac('sha256', secret).update(text).digest(as);
function signed(address) {
  const { host, pathname } = new URL(bucket + address);
  const time = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), day = time.slice(0, 8), scope = `${day}/auto/s3/aws4_request`;
  const query = `X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=${encode(`${key[0]}/${scope}`)}&X-Amz-Date=${time}&X-Amz-Expires=3600&X-Amz-SignedHeaders=host`;
  const request = createHash('sha256').update(`PUT\n${pathname}\n${query}\nhost:${host}\n\nhost\nUNSIGNED-PAYLOAD`).digest('hex');
  const secret = [day, 'auto', 's3', 'aws4_request'].reduce((from, text) => hmac(from, text), `AWS4${key[1]}`);
  return `${bucket}${address}?${query}&X-Amz-Signature=${hmac(secret, `AWS4-HMAC-SHA256\n${time}\n${scope}\n${request}`, 'hex')}`;
}

// curl, because it knows a cloud session's proxy. It reads its settings from here:
// a command line is visible to every program. Each request has settings of its
// own, with "next" between them. Its answer goes to a real file: curl can't try
// again after an error whose text it sent to /dev/null.
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
process.on('exit', () => fs.rmSync(temporary, { recursive: true, force: true }));
const quote = (text) => `"${text.replace(/[\\"]/g, '\\$&')}"`;
function curl(requests) {
  const answer = (i) => path.join(temporary, String(i));
  const input = ['silent', 'show-error', 'parallel', 'parallel-max = 8', requests.map((settings, i) => ['globoff', 'connect-timeout = 20',
    'max-time = 600', 'retry = 3', 'retry-all-errors', `output = ${quote(answer(i))}`, `write-out = "${i} %{http_code}\\n"`, ...settings].join('\n')).join('\nnext\n')].join('\n');
  for (const i of requests.keys()) fs.rmSync(answer(i), { force: true });
  const { stdout, stderr, error, status } = spawnSync('curl', ['--config', '-'], { input, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (error) fail(`curl didn't start: ${error.message}`);
  const codes = new Map(stdout.split('\n').filter(Boolean).map((line) => line.split(' ')));
  const read = (i) => (fs.existsSync(answer(i)) ? fs.readFileSync(answer(i), 'utf8') : '');
  return { answers: requests.map((_, i) => ({ code: codes.get(String(i)) ?? '000', text: read(i) })), problem: stderr.trim().slice(0, 1000) || `curl ended with ${status}` };
}
function upload(files) {
  const { answers, problem } = curl(files.map(([file, address]) => [
    `upload-file = ${quote(file)}`, `url = ${quote(signed(address))}`, 'header = "Expect:"',
    `header = ${quote(`Content-Type: ${TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream'}`)}`,
    // A preview never changes: the next one has another address.
    'header = "Cache-Control: public, max-age=86400"',
  ]));
  const at = answers.findIndex(({ code }) => code !== '200');
  if (at < 0) return;
  const { code, text } = answers[at];
  const [reason, message] = ['Code', 'Message'].map((tag) => text.match(new RegExp(`<${tag}>([^<]*)`))?.[1] ?? '');
  const hint = /^(SignatureDoesNotMatch|AccessDenied|Unauthorized|InvalidAccessKeyId)$/.test(reason) || /access key/i.test(message)
    ? 'PREVIEW_KEY_ID or PREVIEW_KEY_SECRET is wrong, or the key is not for this bucket'
    : reason === 'NoSuchBucket' ? 'PREVIEW_BUCKET is wrong'
      : !reason && /^(000|403)$/.test(code) ? "is the bucket's address under Allowed domains in the cloud environment?" : '';
  fail(`the bucket didn't take ${bucket}${files[at][1]}: ${code} ${reason} ${message}${hint && `\n  ${hint}`}${code === '000' ? `\n  ${problem}` : ''}`);
}
function look(address, wanted) {
  const { answers: [{ code, text }], problem } = curl([[`url = ${quote(site + address)}`]]);
  if (code === '200' && (wanted === undefined || text === wanted)) return;
  fail(`the upload worked, but ${site}${address} ${code === '200' ? 'shows something else: is PREVIEW_URL the public address of this bucket?'
    : `answers ${code}: is it the public address of this bucket, switched on, and under Allowed domains in the cloud environment?`}${code === '000' ? `\n  ${problem}` : ''}`);
}

// Before the build, which takes minutes: does the bucket take our files, and does the site show them?
const check = path.join(temporary, 'check.txt');
fs.writeFileSync(check, `${folder}\n`);
upload([[check, `${folder}check.txt`]]);
look(`${folder}check.txt`, `${folder}\n`);

try {
  execFileSync('task', ['build'], { cwd: project, stdio: 'inherit' });
} catch (error) {
  fail(`the build failed: ${error.message}`);
}
const dist = path.join(project, 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) fail('the build made no dist/index.html');
const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
  .map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)));
console.log(`Uploading ${files.length} files…`);
upload(files.map((file) => [path.join(dist, file), folder + file.split(path.sep).map(encode).join('/')]));
look(`${folder}index.html`); // Not its text: Cloudflare can add to a page.
console.log(`\nThe preview: ${site}${folder}index.html`);

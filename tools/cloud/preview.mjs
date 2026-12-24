// Builds the app and puts it online at an address of its own, to look at on any
// device. Only where somebody has set up a place for it: docs/cloud.md says how.
//
//   node tools/cloud/preview.mjs
//
//   PREVIEW_URL     that place, such as https://preview.example.com. Without it, this does nothing
//   PREVIEW_TOKEN   its password. Leave it out where a network secret adds it to the requests
//
// Everybody who has the address can open the preview.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fail = (why) => { console.error(`✗ ${why}`); process.exit(1); };
const place = (process.env.PREVIEW_URL ?? '').trim().replace(/\/+$/, '');
const password = (process.env.PREVIEW_TOKEN ?? '').trim();
if (!place) {
  console.log('Previews are not set up here (there is no PREVIEW_URL), so nothing was built or uploaded.');
  process.exit(0);
}
if (!/^https:\/\/[^/]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(place)) fail('PREVIEW_URL has to be like https://preview.example.com, with nothing after the name');

const project = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const name = path.basename(project).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
const folder = `/${name}/${randomBytes(8).toString('hex')}/`;

// curl, because it knows a cloud session's proxy. It reads its settings, and so
// the password, from here: a command line is visible to every program.
const quote = (text) => `"${text.replace(/[\\"]/g, '\\$&')}"`;
function curl(settings) {
  const lines = ['silent', 'show-error', 'globoff', 'connect-timeout = 20', 'max-time = 600', 'retry = 3', 'retry-all-errors', ...settings];
  const { stdout, stderr, error } = spawnSync('curl', ['--config', '-'], { input: lines.join('\n'), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (error) fail(`curl didn't start: ${error.message}`);
  return { stdout, stderr };
}

// Before the build, which takes minutes: is the place there, and does it know us?
const auth = password ? [`header = ${quote(`Authorization: Bearer ${password}`)}`] : [];
const upload = (files) => curl([...auth, 'header = "Expect:"', 'parallel', 'parallel-max = 8', 'write-out = "%{http_code} %{url_effective}\\n"',
  ...files.flatMap(([file, address]) => [`upload-file = ${quote(file)}`, `url = ${quote(place + address)}`, 'output = "/dev/null"'])]);
function check({ stdout, stderr }, wanted) {
  const answers = stdout.split('\n').filter(Boolean), bad = answers.filter((line) => !line.startsWith('201 '));
  if (!bad.length && answers.length === wanted) return;
  if (bad.some((line) => line.startsWith('401 '))) fail('the preview site refused the password: the network secret or PREVIEW_TOKEN is missing or wrong');
  fail(`the upload failed:\n${bad.slice(0, 5).join('\n')}\n${stderr.slice(0, 1000)}`);
}
check(upload([[fileURLToPath(import.meta.url), `${folder}.check`]]), 1);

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
check(upload(files.map((file) => [path.join(dist, file), folder + file.split(path.sep).map(encodeURIComponent).join('/')])), files.length);

const { stdout } = curl(['output = "/dev/null"', 'write-out = "%{http_code}"', `url = ${quote(place + folder)}`]);
if (stdout !== '200') fail(`uploaded, but ${place}${folder} answers ${stdout}`);
console.log(`\nThe preview: ${place}${folder}`);

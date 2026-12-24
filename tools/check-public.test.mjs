// Pushes to a throwaway repository, and checks what the check lets through.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
// Put together here, so that this file passes the check itself.
const homePath = ['', 'Users', 'someone', 'game'].join('/');
let dir, repo;

// Without the variables git sets for a hook, which would point at this repo.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
const git = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8', env });
const write = (file, content) => {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), content);
};
let branch = 0;
/** Commits the files on a new branch from main and pushes it. */
function push(files, message = 'A change') {
  git('switch', '-qc', `test-${++branch}`, 'main');
  for (const [file, content] of Object.entries(files)) write(file, content);
  if (Object.keys(files).length) git('add', '-f', ...Object.keys(files));
  git('commit', '-qm', message, '--allow-empty');
  const result = git('push', '-q', 'origin', 'HEAD');
  return { ok: result.status === 0, said: result.stderr };
}

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'check-public-'));
  repo = path.join(dir, 'repo');
  mkdirSync(repo);
  spawnSync('git', ['init', '-q', '--bare', path.join(dir, 'remote')], { env });
  git('init', '-qb', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', path.join(dir, 'remote'));
  cpSync(path.join(root, '.githooks'), path.join(repo, '.githooks'), { recursive: true });
  cpSync(path.join(root, 'tools/check-public.mjs'), path.join(repo, 'tools/check-public.mjs'));
  write('.gitignore', '.env\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  git('push', '-q', 'origin', 'main');
  git('config', 'core.hooksPath', '.githooks');
  write('.env', 'TOKEN="correct-horse-battery"\nSHORT=8000\n');
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('an ordinary change goes through', () => {
  const { ok, said } = push({ 'a.txt': 'See /usr/bin, port 8000 and example.com/home/page.\n', '.env.example': 'TOKEN=\n' });
  assert.ok(ok, said);
});

test('a home folder path does not', () => {
  const { ok, said } = push({ 'a.txt': `one\nsee ${homePath}\n` });
  assert.ok(!ok);
  assert.match(said, /a\.txt \(\w+\):2: contains a home folder path/);
  assert.ok(!push({ 'a.txt': `see ${['', 'mnt', 'c', 'Users', 'someone'].join('/')}\n` }).ok);
});

test('nor one inside a picture or a compressed .blend file', () => {
  assert.ok(!push({ 'a.png': Buffer.concat([Buffer.from([0x89, 0x50, 0, 0xff]), Buffer.from(`File\0${homePath}`)]) }).ok);
  assert.ok(!push({ 'a.blend': zstdCompressSync(Buffer.from(`BLENDER\0${homePath}\0`)) }).ok);
  assert.ok(push({ 'b.blend': zstdCompressSync(Buffer.from('BLENDER\0//textures/a.png\0')) }).ok);
});

test('nor one in a commit message', () => {
  assert.ok(!push({}, `Built in ${homePath}`).ok);
});

test('nor one that a later commit removes', () => {
  git('switch', '-qc', 'two-commits', 'main');
  for (const text of [homePath, 'nothing']) {
    write('a.txt', text);
    git('add', 'a.txt');
    git('commit', '-qm', 'Edit');
  }
  assert.notEqual(git('push', '-q', 'origin', 'HEAD').status, 0);
});

test('nor a secret from .env, which it does not repeat', () => {
  const { ok, said } = push({ 'a.txt': 'const token = "correct-horse-battery";\n' });
  assert.ok(!ok);
  assert.match(said, /the value of TOKEN from \.env/);
  assert.doesNotMatch(said, /correct-horse/);
});

test('nor .env itself, nor notes, nor what assets are made from', () => {
  assert.match(push({ 'notes/plan.md': 'x\n' }).said, /stays out of git/);
  assert.ok(push({ 'notes.md': 'x\n' }).ok);
  assert.ok(!push({ '.env': 'A=1\n' }).ok);
  assert.match(push({ 'media/original/models/car.blend': 'x\n' }).said, /stays out of git/);
  assert.ok(push({ 'media/live/bundle/scene.toml': 'name = "x"\n', 'media/original/scene/project.toml': 'x = 1\n' }).ok);
});

test('paths of build machines and Emscripten are nobody\'s', () => {
  const { ok, said } = push({ 'a.wasm': Buffer.from(['\0asm', ['', 'home', 'web_user'].join('/'), ['', 'home', 'runner', 'work'].join('/')].join('\0')) });
  assert.ok(ok, said);
});

test('the commits a push would publish can be checked before it, on any branch', () => {
  const run = () => spawnSync('node', ['tools/check-public.mjs', '--outgoing'], { cwd: repo, encoding: 'utf8', env });
  // The branches that other tests were stopped from pushing.
  for (const name of git('branch', '--format=%(refname:short)', '--no-merged', 'main').stdout.split('\n').filter(Boolean)) {
    git('switch', '-q', 'main');
    git('branch', '-qD', name);
  }
  git('switch', '-qc', 'outgoing', 'main');
  assert.equal(run().status, 0);
  write('a.txt', homePath);
  git('add', 'a.txt');
  git('commit', '-qm', 'Edit');
  assert.match(run().stderr, /a\.txt \(\w+\):1: contains a home folder path/);
  git('switch', '-q', 'main');
  assert.match(run().stderr, /a\.txt \(\w+\):1: contains a home folder path/);
});

test('a folder to publish is checked too', () => {
  const run = () => spawnSync('node', ['tools/check-public.mjs', '--folder', 'out'], { cwd: repo, encoding: 'utf8', env });
  write('out/deep/ok.bin', 'fine');
  assert.equal(run().status, 0);
  write('out/deep/bad.bin', Buffer.from(`\0asm${homePath}/lib.rs`));
  assert.match(run().stderr, /out\/deep\/bad\.bin: contains a home folder path/);
});

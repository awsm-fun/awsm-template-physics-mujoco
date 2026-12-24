// Runs before every shell command Claude Code runs here, and stops the ones
// that would publish something private or rewrite what others may have pulled.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { tool_input: { command = '' } = {}, cwd = root } = JSON.parse(readFileSync(0, 'utf8'));

const stop = (reason) => {
  console.error(reason);
  process.exit(2);
};

/** Stops if the text holds anything private. */
function checkText(name, text) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'check-'));
  const file = path.join(dir, name);
  writeFileSync(file, text);
  const result = spawnSync('node', [path.join(root, 'tools/check-public.mjs'), '--text', file], { cwd: root, encoding: 'utf8' });
  rmSync(dir, { recursive: true });
  if (result.status !== 0) stop(result.stderr);
}

// Where a command starts, so that text which only mentions one doesn't count.
const START = /(?:^|[\n;&|(])\s*(?:\w+=\S*\s+)*/.source;

const push = command.match(new RegExp(`${START}git\\s(?:-\\S+\\s+\\S+\\s+)*push\\b[^\\n;&|]*`));
if (push) {
  if (/\s--no-verify\b/.test(push[0])) stop('Push without --no-verify: the check it skips keeps private details from being published.');
  if (/\s(--force|-f)(\s|$)/.test(push[0])) stop('Use --force-with-lease, and only on your own branch.');
  if (/--force-with-lease/.test(push[0]) && /[\s:]main\b/.test(push[0])) stop("Never rewrite main's history.");
  // Works without `task setup`, which turns the same check on for every push.
  const result = spawnSync('node', [path.join(root, 'tools/check-public.mjs'), '--outgoing'], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) stop(result.stderr);
}

// What a pull request, issue, comment or release would say.
const start = command.search(new RegExp(`${START}gh\\s+(pr|issue|release)\\s+(create|edit|comment|review|merge|close)\\b`));
if (start >= 0) {
  const files = /(?:--body-file|--notes-file|-F)[ =](?:"([^"]+)"|'([^']+)'|(\S+))/g;
  const text = command.slice(start);
  for (const [, a, b, c] of text.matchAll(files)) {
    const file = path.resolve(cwd, a ?? b ?? c);
    if (existsSync(file)) checkText('description', readFileSync(file));
  }
  checkText('command', text.replace(files, ''));
}

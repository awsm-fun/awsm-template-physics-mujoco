// Checks that what CLAUDE.md and .claude/ promise is really here: every agent
// and skill they name, every `task …` command, and every file path. Agents
// follow those texts to the letter, so a wrong name costs more than a typo.
//
//   node tools/check-claude.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const problems = [];
const read = (file) => readFileSync(file, 'utf8');

/** The `key: value` lines between the two `---` at the top of a file. */
function frontmatter(file) {
  const match = read(file).match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) {
    problems.push(`${file}: has no frontmatter`);
    return {};
  }
  const fields = {};
  for (const line of match[1].split('\n')) {
    const field = line.match(/^([\w-]+): (\S.*)$/);
    // A colon followed by a space would end the value early for a YAML reader.
    if (!field || (/: /.test(field[2]) && !/^(["']).*\1$/.test(field[2]))) problems.push(`${file}: can't read this line of its frontmatter: ${line}`);
    else fields[field[1]] = field[2];
  }
  return fields;
}

const skills = readdirSync('.claude/skills');
for (const name of skills) {
  const file = `.claude/skills/${name}/SKILL.md`;
  if (!existsSync(file)) {
    problems.push(`${file}: is missing`);
    continue;
  }
  const fields = frontmatter(file);
  if (fields.name !== name) problems.push(`${file}: is named ${fields.name}`);
  if (!fields.description) problems.push(`${file}: has no description, so nothing will ever use it`);
}
const agents = readdirSync('.claude/agents').map((file) => path.basename(file, '.md'));
for (const name of agents) {
  const file = `.claude/agents/${name}.md`;
  const fields = frontmatter(file);
  if (fields.name !== name) problems.push(`${file}: is named ${fields.name}`);
  if (!fields.description) problems.push(`${file}: has no description, so nothing will ever use it`);
  for (const skill of (fields.skills ?? '').split(/,\s*/).filter(Boolean)) {
    if (!skills.includes(skill)) problems.push(`${file}: loads the skill ${skill}, which doesn't exist`);
  }
}

const tasks = new Set(
  JSON.parse(execFileSync('task', ['--list-all', '--json'], { encoding: 'utf8' })).tasks.map(({ name }) => name),
);
for (const file of ['.claude/settings.json', '.mcp.json']) JSON.parse(read(file));

const texts = ['CLAUDE.md', 'docs/art-team.md', 'docs/cloud.md', ...readdirSync('.claude', { recursive: true }).filter((file) => /^(agents|skills)\/.*\.md$/.test(file)).map((file) => `.claude/${file}`)];
// Made while working, so not in every clone.
const later = /^(notes|dist|media\/original|media\/live\/audio)(\/|$)|^\.env$/;
const ignored = (to) => {
  try {
    execFileSync('git', ['check-ignore', '-q', to], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
for (const file of texts) {
  const text = read(file);
  for (const [, name] of text.matchAll(/(?:`|^\s*)task ([a-z][\w:-]*)/gm)) {
    if (!tasks.has(name)) problems.push(`${file}: names \`task ${name}\`, which doesn't exist`);
  }
  for (const [, name] of text.matchAll(/`([\w-]+)` (?:agent|skill)\b/g)) {
    if (!agents.includes(name) && !skills.includes(name)) problems.push(`${file}: names ${name}, which is no agent or skill here`);
  }
  // Paths: links to files, and `code` that starts with one of the repo's folders.
  const links = [...text.matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)].map(([, to]) => path.join(path.dirname(file), to));
  const code = [...text.matchAll(/`((?:[\w.-]+\/)+[\w.-]*)`/g)].map(([, to]) => to).filter((to) => existsSync(to.split('/')[0]));
  for (const to of [...links, ...code]) {
    if (!later.test(to) && !existsSync(to) && !ignored(to)) problems.push(`${file}: points to ${to}, which doesn't exist`);
  }
}

if (problems.length) {
  console.error(`CLAUDE.md and .claude/ don't match this repo:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`${agents.length} agents, ${skills.length} skills: every name, command and path in them exists.`);

// Only a hint: `task build` asks for exactly the wasm-bindgen in Cargo.lock.
const cloud = 'tools/cloud/setup.sh';
if (existsSync('renderer/Cargo.lock') && existsSync(cloud)) {
  const wanted = read('renderer/Cargo.lock').match(/name = "wasm-bindgen"\nversion = "(.+)"/)?.[1];
  const installed = read(cloud).match(/wasm_bindgen=(\S+)/)?.[1];
  if (installed !== wanted) console.log(`${cloud} installs wasm-bindgen ${installed}, but renderer/Cargo.lock has ${wanted}: for cloud sessions, change it there, with its sha256.`);
}

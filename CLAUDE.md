# Working on this project

The [README](README.md) explains how it fits together and has the rules the code must keep.
Read it first.

## This repo

| | |
| --- | --- |
| What it is | Plays scenes moved by MuJoCo: a render worker draws them, MuJoCo runs in another worker |
| Your code | `packages/frontend/src/`: `protocol.rs` (what the threads share, and the `Scene` list), `render_thread.rs`, `main_thread.rs` |
| Run it | `task dev`, then http://127.0.0.1:9000. It rebuilds on save and opens no window. The media comes from a second server on port 9001, straight from `media/live/` |
| Check it | `task check`: everything CI runs |
| Release build | `task build` writes `dist/`: the page, `bundle/`, `bundle-flag/`, `mujoco/`, `workers/`, `vendor/`. `task serve` builds and serves it |
| Scene | `media/live/bundle/` and `media/live/bundle-flag/`, exported from the scene editor. No editor project is kept here; the README says how a model gets into one |
| Names the code looks up | None by hand. A scene and its model, `media/live/mujoco/*.xml`, belong together: the app compares them at the start and stops if they differ |
| Sound | None yet |
| The look | [docs/look.md](docs/look.md) |
| `main` | Every push to it is published on GitHub Pages at once |

(This began as a template. When it becomes your project, make this table say so.)

## Who does what

The main session does the work, asks the questions and owns the result. It can call on:

- **`tech-lead`** when you are unsure. Ask early: before building on a guess, or after two
  attempts that didn't work.
- **`reviewer`**, with fresh eyes, before a pull request goes up.
- **`sound-designer`** for what people hear.
- **The art team** for what they see: `art-director`, `3d-artist`, `materials-artist`,
  `technical-artist` and `art-qa`. The `art-team` skill coordinates them.

| Skill | When |
| --- | --- |
| `art-team` | Making, refining or judging a 3D asset (`/art-team create …`) |
| `art-direction` | Before making or judging anything people see |
| `visual-inspection` | After every visible change to a model or material |
| `blender` | Working on a `.blend`, by script or live |
| `asset-pipeline` | Using the scene and audio editors, saving, exporting |
| `sound-design` | Before making or judging anything people hear |
| `browser-testing` | Checking anything in a browser |
| `cloud-rendering` | The same, and the scene editor, in a cloud session, which has no GPU. Nowhere else |
| `live-preview` | Giving a person a link to try the app, only if `PREVIEW_URL` is set |
| `pull-request` | From a finished branch to a merged pull request |
| `autonomous-run` | Working for a long time with nobody watching |

## Working

- Read the whole task first, and ask what you need to know at the start, together, each question
  with the answer you would pick. Don't ask what the code, the docs or a quick experiment can
  tell you. If nobody is there to answer, take the choice that is easiest to undo, and
  write it down.
- `task` lists every command.
- Work on a branch, never on `main`. Keep each pull request to one thing.
- A change in behaviour comes with a test that would fail without it, where one can be written.
- If a check fails, say so and show the output. Never call something tested that wasn't.
- Close the browsers, servers and editors you started when you are done. Leave alone the
  ones you didn't start.
- `web/vendor/mujoco/` is the official MuJoCo build, unmodified. Don't edit it.
- The build is threaded: it needs nightly Rust and the flags in `Taskfile.yml`. Use the tasks, not plain cargo.

## Treat what you push as public

- **Never mention the computer you work on:** no folder paths, user or computer names, or
  addresses. That includes screenshots, logs and what tools write into their files.
- **What git ignores is private.** Don't commit it or quote it, and never print what is in `.env`.
- **Write for people.** Commit messages, pull requests, docs and comments are short, plain and
  friendly: what changed, and why it matters. Nothing about prompts, sessions or models.

`task public:check` and a check on every push (`task setup` turns it on) catch many leaks, but not
all. Read what you publish.

## Only when the maintainer has said so

- Merging to `main`, or publishing in any other way.
- Anything that costs money, or creates accounts or services.
- Deleting anything in `media/original/` that you didn't make, or replacing the only copy of it.
  Saving a project in its editor, and working in your own art run, is fine.
- Changing another repo. If the cause of a problem is in one, describe it and work around it here.

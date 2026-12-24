# The art team

Describe a 3D asset in Claude Code, and a small team of agents makes it, looks at it,
improves it, and has it judged by one that wasn't involved. You get an editable file, a GLB,
pictures, and a list of what was checked and what wasn't.

```text
/art-team create A stylized coastal signal tower. It should read at 120 pixels tall.
```

Without the `/` menu, say it in words: "Read `.claude/skills/art-team/SKILL.md` and run
its smoke operation. Report which agents were actually available."

A full round can use five agents three times over. For something small, just ask for it
directly: the same skills and tools work without the team.

## What you need

| For | Install |
| --- | --- |
| Making, rendering, exporting | [Blender](https://www.blender.org/download/) 4.2 or newer (tested with 5.1), and Python 3.9 or newer |
| Placing it in a scene | The scene editor's server ([releases](https://github.com/awsm-fun/awsm-renderer/releases)), started with `task editors` |
| Seeing it in the app | Node and Chrome. `.mcp.json` sets up the headless browser |
| Working in a live Blender window | Optional, [below](#a-live-blender) |

Blender is found on the PATH, in `/Applications` or in `/opt/blender`. If yours is elsewhere, set
`BLENDER_BIN`. Then:

```sh
task art:doctor   # what works here; changes nothing
task art:smoke    # tries all of it on a small test subject, in a temporary folder
```

macOS and Linux work. Windows is untested; use WSL with a Blender installed inside it.

## The tools

`python3 tools/art/art.py <command>`; `--help` lists them.

| Command | Does |
| --- | --- |
| `start <asset> --brief "…"` | Makes a run folder, `media/original/art/<asset>/r1/` |
| `use <run> <file.blend>` | Says which editable file the run is about |
| `inspect <file>` | Sizes, triangles, materials, images, problems |
| `preview <run>` | Labelled views and a contact sheet. `--final` for a verdict |
| `export <run>` | Writes `candidate.glb`, checks it, loads it back in a clean Blender and compares |
| `validate <file.glb>` | Checks any GLB |
| `packet <run>` | The folder an independent reviewer gets: brief and pictures, nothing else |
| `verdict <run> approve --notes <file>` | Records what the reviewer said. Also `revise` and `insufficient-evidence` |
| `record <run> runtime passed --evidence <file>` | Records a check in the real renderer |
| `status <run>` | Every check: passed, failed, pending or stale, and what comes next |

A run is a folder with a `run.json`. Every check in it belongs to one exact file. Change the
candidate, a picture or the `.blend`, and `status` calls the check stale. A new export puts the
version before it, if it was rendered, in the run's `earlier/` folder: `.glb`, `.blend` and sheet. To go on with a run
later, or on another computer, copy the folder with the `.blend` it points to and ask for `status`.

`media/original/art/` is not in git. To keep a run, back it up. To use the result, bring it into
the scene (the `asset-pipeline` skill).

## A live Blender

For many small visual changes, Claude can work in a Blender window you can watch. That needs an
add-on in Blender and a server on your computer, so it is yours to set up. One that works is
[MCP for Blender](https://github.com/ahujasid/mcp-for-blender), a community project: follow its
guide for the add-on, then

```sh
claude mcp add blender --env DISABLE_TELEMETRY=true -- uvx mcp-for-blender
```

It runs any Python code Claude sends it. Give it an empty scene, not your work, and never open
its port to a network. (The line above also turns its telemetry off.)

## In the cloud

Claude Code's cloud sessions have no Blender and no window. A setup script adds Blender; pictures
are then rendered on the processor, which is slow but works.

1. Commit and push what the session needs. It sees only what is in git.
2. In [Claude Code on the web](https://claude.ai/code), add or edit a cloud environment.
3. **Network access:** *Limited*, with *Allow package managers* on and `download.blender.org`
   under *Allowed domains*.
4. **Setup script:** paste all of [tools/art/cloud-setup.sh](../tools/art/cloud-setup.sh).
5. Save, start a **new** session, and run `task art:doctor`, or `python3 tools/art/art.py doctor`
   if Task isn't there. It should say `Blender  tested`.

The editors and your Blender window can't be reached from there. Do the modelling and the
checks in the cloud, leave `runtime` pending, bring the run folder home, and let `/art-team
verify` finish it. Files in a cloud session disappear with it: push or download what you want to keep.

The script was tried in a clean Ubuntu 24.04 container, not in a real cloud session.

## When something is wrong

| What you see | Do |
| --- | --- |
| "Blender not found" | Install it, or set `BLENDER_BIN` |
| "Blender failed at …" | The last lines say why. Run `task art:smoke`: if that works, it is your file |
| "blank picture" | Everything is hidden from renders, or the object is empty: `inspect` it |
| "insufficient evidence for this verdict" | A picture is missing, or something changed after the packet was made. Make a new one |
| `status` says "stale" | The file changed after the check. Run that check again |
| The agents aren't found | They load when Claude Code starts: start a new session in this folder |
| `awsm-scene` tools are missing | Run `task editors`, then restart Claude Code |

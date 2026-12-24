---
name: asset-pipeline
description: How models, textures, scenes and sounds get into this project - the scene and audio editors, saving, exporting a bundle, and what to do when an editor crashes. Use when starting or working in an editor, importing or exporting an asset, or changing anything in media/.
---

# From idea to what the app loads

| Stage | Where it lives | In git |
| --- | --- | --- |
| Blender files, textures, runs of the art team | `media/original/` | no |
| The scene editor's project | `media/original/scene/` | yes |
| The audio editor's project, if it isn't the live one | `media/original/audio/` | yes |
| Backups | `media/original/backups/` | no |
| **What the app loads** | `media/live/` | yes |

`CLAUDE.md` says which folders this repo has, and which names the code looks for.

**Never edit `media/live/bundle/` by hand.** The scene editor exports it: change the project,
save it, export again. (A scene that is only a `scene.toml` with no project behind it is the
exception: that file is its own original.)

Nothing brings back what git ignores but your own backups. Never delete or empty
`media/original/`.

## Which tool

- **Blender** for shape: bevels, lettering, unwrapping, baking (the `blender` skill).
- **The scene editor** (awsm-scene) for everything that depends on the renderer: placing,
  materials, shaders, light, particles, effects. It shows what the app will show.
- **The app itself** to judge the result.
- If one of them fights you, try another. A polished result matters more than where
  it was made.

In detail: [the scene editor](scene-editor.md), [making a mesh lighter](mesh-optimization.md),
[exporting to glTF](gltf-export.md). For sound, the `sound-design` skill.

## Starting the editors

`awsm-scene` and `awsm-audio` each need two things: their server, and one browser tab with
the editor in it.

1. `task editors` runs both servers (ports 9086 and 9171). Claude Code connects to them
   when it starts, so they should be running before that.
2. Open the editor with the `chrome-headless` tools:
   - `https://scene.awsm.fun/?mcp=http://127.0.0.1:9086`
   - `https://audio.awsm.fun/?mcp=127.0.0.1:9171`
3. Call `pairing_status` until it says `editor_connected: true`. The editor's own "MCP
   connected" label can be wrong.

In a normal browser, Chrome first asks a person to allow connecting to this computer.
`chrome-headless` is set up not to, so don't use it to visit other sites.

If the `awsm-scene` or `awsm-audio` tools are missing or stop answering, make sure the
servers run, and use `node tools/editor.mjs scene <tool> '<arguments>'` (or `audio`). It
reaches the same tools without Claude Code's connection.

**Each server works with one tab, and only one agent at a time may use an editor.** If a tab is
already attached and it isn't yours, somebody is working there. Ask before you touch it.

## Save often

**An editor can crash, and everything since the last save is gone.** Save:

- after every step you wouldn't want to do again, and at least every ten minutes;
- before anything heavy: importing a model, a new shader, changing the environment,
  exporting, `verify_roundtrip`.

How: `save_project` with the full path of the project's folder (`out_dir` in the scene editor,
`path` in the audio editor). Without `out_dir`, the scene goes to a temporary folder only.

Saving replaces the last save, so a broken scene can overwrite a good one. Look at it
first, and **back up each good state**:

```sh
cd media/original && mkdir -p backups && cp -R scene backups/scene-$(date +%m%d-%H%M)
```

### After a crash

1. Open the editor in a new tab, and restart the server if it is gone too.
2. Wait for `pairing_status`, then `load_project_from_path` (audio: `open_project`).
3. `wait_render_settled`, then compare a screenshot with the last good one.
4. If the save is broken, copy the last good backup over it and load that.
5. If the same step crashes it twice, do it another way: smaller, or in Blender. Write down
   what happened.

## Into the app

1. Save the project.
2. `export_player_bundle` with `out_dir` set to the full path of `media/live/bundle`.
3. `task dev`, and look at it there (the `browser-testing` skill). A name the code looks up and
   no longer finds shows only here.
4. Check the size of the bundle: it is what people download.

## Nothing private in the files

- Blender writes the folder path into every picture it renders. Turn off the "File"
  metadata, or strip it: `ffmpeg -i in.png -map_metadata -1 out.png`.
- Use relative paths in `.blend` files, and don't pack files you don't need.
- What the app loads is published with it. `task public:check` looks inside binary files too.

---
name: cloud-rendering
description: How to see the app, and use the scene editor, in a Claude Code cloud session, which has no GPU and where the normal browser tools show a blank canvas. Use there before checking anything people see or changing a scene. Only for cloud sessions - on a person's own computer use browser-testing and asset-pipeline alone.
---

# Seeing the app without a GPU

**Only for Claude Code cloud sessions,** where `CLAUDE_CODE_REMOTE` is `true`. Anywhere else, use
`browser-testing` and nothing from here.

A cloud session has no GPU. The Chrome that is already there can't run the app, and **ordinary screenshots show a
blank canvas** even when the app draws correctly. That isn't your bug. `tools/cloud/` has a Chrome
that draws on the processor, a script that takes the pictures, and one that runs the scene editor.

**Check the tools first:** `ls /opt/webgpu/chrome; command -v task trunk emcc blender`. (`emcc` is only
for a project in C, and `blender` only for making models.) If one you need is missing, the environment
was set up with an older copy of the setup file, or a part of it failed. Add that part for this
session, for example `bash tools/cloud/setup.sh webgpu`: it can take a few minutes, and
[docs/cloud.md](../../../docs/cloud.md) lists the parts. Then tell the person, so that they load the
file into the environment again.

## A picture

1. `task serve PORT=9000 OPEN=` in the background: a release build, because a debug build is much
   slower here. The first one takes a few minutes. It is ready when
   `curl --noproxy '*' http://127.0.0.1:9000` answers.
2. Take the picture. That can take minutes too, so give the command enough time, or run it in the
   background:

   ```sh
   node tools/cloud/shot.mjs http://127.0.0.1:9000 --out /tmp/shot.png \
     --ready "/^(playing|running)/m.test(document.body.innerText)"
   ```

3. **Open the picture and look at it.** The script reports errors from WebGPU, not a wrong picture.
   Menus and text aren't in it, so the script prints the page's text.
4. Stop the server.

| Option | What it is for |
| --- | --- |
| `--ready '<js>'` | Wait until this is true in the page. The one above is this app's status line, once it has loaded |
| `--size 1920x1080` | The page's size. The default is 960x540. The app halves its resolution and does less anti-aliasing when there is no GPU, so ask for twice what you want to see |
| `--frames 60` | Draw this many more frames first, for anything that settles over time. The default is 10 |
| `--do '<js>'` | Then run this in the page and take another picture. Can be given several times |
| `--minutes 20` | How long to wait before giving up. The default is 10 |

Several pictures from one run are much quicker than several runs: the start is the slow part.

## The scene editor

The `asset-pipeline` skill applies here too. What differs is how you reach the editor: there are no
`mcp__awsm-scene__…` tools in a cloud session, so call them with a command.

```sh
node tools/cloud/editor.mjs start                       # seconds, and it stays open
node tools/cloud/editor.mjs tools                       # what there is; with a name, its arguments
node tools/cloud/editor.mjs call load_project_from_path '{"path":"/full/path/of/the/project"}'
node tools/cloud/editor.mjs call wait_render_settled '{"max_ms":90000}'
node tools/cloud/editor.mjs call screenshot_scene --out /tmp/scene.png
node tools/cloud/editor.mjs stop                        # it keeps the processor busy
```

- **It is the version in `Cargo.lock`,** so it can't save something the app is too old to read.
- **Models and textures come in by URL.** The files of this repo are at
  `http://localhost:9085/project/`, each at its path in the repo.
- **The scene's project** is where `CLAUDE.md` says. If this repo has none yet, `new_project` starts one.
- **After every change:** `wait_render_settled`, then a picture, and open it. If it says `settled` is
  false, call it again: more than 110000 ms at once fails.
- **`export_player_bundle` can take minutes.** Run it in the background.
- **If the page crashes,** calls say that no editor is attached, or even short ones time out. `stop`,
  `start`, and load the last save.
- **`load_player_bundle` fails after two minutes,** which a big scene can need. Look at the export in
  the app instead.
- **`set_active_camera` is saved with the project,** although the tool calls it temporary. Before you
  save or export, set back the `active_camera` that `project.toml` had, or none.
- **The machine is thrown away.** Save into the repo, commit and push.

## What it can't tell you

- **Speed, smoothness and sound,** and how other browsers behave. Say in your report that these
  are untested, and leave them for a computer with a GPU.
- **Motion.** A frame can take a second or more, and the app's clock runs on meanwhile, so things
  jump between two pictures. To compare two versions, use something that stands still.

## When it doesn't work

| What you see | What to do |
| --- | --- |
| No `/opt/webgpu/chrome` after the setup | It printed why. [docs/cloud.md](../../../docs/cloud.md) has the settings it needs |
| "nothing was ever drawn" | Read what the page says. Still loading: more `--minutes`. Otherwise it is the app's own error |
| Fewer than 48 sampled textures per stage | Chrome isn't using the new driver. Run the setup again; if that doesn't help, a newer Chrome may need a change in `tools/cloud/setup.sh` |
| The picture is much smaller than the page | The app hasn't sized its canvas yet: more `--frames`. Or its stylesheet didn't load |
| Files from other sites are missing | The script goes around the network proxy: serve them from this machine |

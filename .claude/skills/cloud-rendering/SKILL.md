---
name: cloud-rendering
description: How to see the app in a Claude Code cloud session, which has no GPU and where the normal browser tools show a blank canvas. Use there before checking anything people see. Only for cloud sessions - on a person's own computer browser-testing is the right skill.
---

# Seeing the app without a GPU

**Only for Claude Code cloud sessions,** where `CLAUDE_CODE_REMOTE` is `true`. Anywhere else, use
`browser-testing` and nothing from here.

A cloud session has no GPU. The Chrome that is already there can't run the app, and **ordinary screenshots show a
blank canvas** even when the app draws correctly. That isn't your bug. `tools/cloud/` has a Chrome
that draws on the processor, and a script that takes the pictures.

## A picture

1. `ls /opt/webgpu/chrome`. If it isn't there, `bash tools/cloud/setup.sh webgpu` makes it.
2. `task serve PORT=9000 OPEN=` in the background: a release build, because a debug build is much
   slower here. The first one takes a few minutes. It is ready when
   `curl --noproxy '*' http://127.0.0.1:9000` answers.
3. Take the picture. That can take minutes too, so give the command enough time, or run it in the
   background:

   ```sh
   node tools/cloud/shot.mjs http://127.0.0.1:9000 --out /tmp/shot.png \
     --ready "/^(playing|running)/m.test(document.body.innerText)"
   ```

4. **Open the picture and look at it.** The script reports errors from WebGPU, not a wrong picture.
   Menus and text aren't in it, so the script prints the page's text.
5. Stop the server.

| Option | What it is for |
| --- | --- |
| `--ready '<js>'` | Wait until this is true in the page. The one above is this app's status line, once it has loaded |
| `--size 1920x1080` | The page's size. The default is 960x540. The app halves its resolution and does less anti-aliasing when there is no GPU, so ask for twice what you want to see |
| `--frames 60` | Draw this many more frames first, for anything that settles over time. The default is 10 |
| `--do '<js>'` | Then run this in the page and take another picture. Can be given several times |
| `--minutes 20` | How long to wait before giving up. The default is 10 |

Several pictures from one run are much quicker than several runs: the start is the slow part.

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

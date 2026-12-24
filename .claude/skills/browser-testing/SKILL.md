---
name: browser-testing
description: How to run the app in a real browser and check that it works - headless Chrome with WebGPU, screenshots, the console, performance. Use to verify any change a visitor would notice, to debug something that only happens in the browser, or to take a screenshot of the app.
---

# Testing in the browser

Use the `chrome-headless` tools. It is real Chrome with the real GPU, only without a
window, so WebGPU, threads and full frame rates all work.

(In a Claude Code cloud session there is no GPU: use the `cloud-rendering` skill there.)

Fall back to ordinary browser tools when headless itself is the problem: something
needs a visible window, fullscreen or sound, or you suspect that headless behaves
differently. Say in your report which one you used. Never use a person's own browser
without asking.

## The usual round

1. `task dev` in the background. `CLAUDE.md` has the address and how to keep it from opening a
   window. For anything about speed or size use `task serve`, a release build.
2. Open the page and wait until the loading screen is gone.
3. **Look at a screenshot.** A page without errors can still be black.
4. Do what a visitor would do: press keys, click, drag, resize, reload.
5. Read the console. An error or a new warning is a finding, even when it looks fine.
6. Close the page and stop the server.

Every page tool takes a `pageId`. Agents share the browser, so open your own page and leave the
others alone.

## When it doesn't start

| What you see | Look at |
| --- | --- |
| "not cross-origin isolated", no `SharedArrayBuffer` | The page wasn't served with the COOP and COEP headers: use this repo's own tasks |
| Loading never ends | The loading screen's last line, then failed requests in the network list |
| Black, no errors | `navigator.gpu`, then whether the camera looks at anything |
| It works after a reload only | Something races at the start, or an old file came from the cache |

## Performance

- The app's Stats panel shows frame, CPU and GPU times. Let it run for ten seconds
  before reading it.
- Measure with nothing else running: one page, no builds, no Blender.
- Compare before and after on the same view at the same size, and give both numbers.
  One number says little.

## What counts as tested

You saw it work, in this build, after your last change. If you couldn't test something (a
phone, another browser, sound), say so plainly.

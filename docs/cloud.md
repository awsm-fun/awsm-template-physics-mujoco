# Claude Code in the cloud

[Claude Code on the web](https://claude.ai/code) works on a machine of its own, with a fresh copy of
this repo. That machine has no GPU, no window, and not all the tools this project needs. One setup
file adds what is missing, so that a session there can build the app, take pictures of it, and make
3D models with [the art team](art-team.md).

The file is the same in every AWSM template, so **one environment is enough for all of them**.

This page is only about such sessions. On your own computer, `task setup` is all you need.

## Set it up once

1. In [Claude Code on the web](https://claude.ai/code), add a cloud environment. A name like *AWSM* fits.
2. **Network access:** *Limited*, with *Allow package managers* on, and `download.blender.org`
   under *Allowed domains*.
3. **Setup script:** *Choose file*, and pick [tools/cloud/setup.sh](../tools/cloud/setup.sh) from your copy of this
   repo. (Or paste all of it.)
4. Save, and start a **new** session with this repo and that environment.

The first session waits while the setup runs. If that takes less than about five minutes, the
whole machine is saved, and later sessions start from it. That is as close as it gets to an image of your own: a cloud
environment can't start from another container. About every two days the setup runs again.

| Part | What it adds | Check it in a session |
| --- | --- | --- |
| `build` | Task, Trunk, and Rust for wasm | `task build` |
| `emscripten` | What the templates in C need as well | `emcc --version` |
| `webgpu` | A Chrome that draws the app without a GPU | `ls /opt/webgpu/chrome` |
| `blender` | Blender, for `tools/art` | `task art:doctor` says `Blender  tested` |

A part that fails is left out, and the session still starts. To see why it failed, run that part
again in the session: `bash tools/cloud/setup.sh webgpu`. That repairs only this session. For the
next ones, change anything in the environment's copy of the script, such as a comment, and save it:
then the whole setup runs again.

The environment has its own copy of the file, and nothing warns you when it gets old. After this
repo's file changes, load it there again.
Anyone who can use the environment can read what is in it, so keep secrets out.

## What a session there can do

- **Build and check** the app with `task build` and `task check`. A project that began as one of the
  templates in C needs `CC=clang-19 CXX=clang++-19 task check`. It also downloads a file from
  awsm-renderer-kit on GitHub, which a session may only do once that repo is added to it.
- **Take pictures of the app**, slowly. The `cloud-rendering` skill says how. Ordinary
  screenshots show a blank canvas there.
- **Change the scene.** The scene editor runs there, at the version this project uses. Claude
  controls it with commands, because nobody can see its window. The same skill says how.
- **Make and check 3D models.** Blender renders on the processor, and the scene editor shows the
  model as the app will.

What it can't do:

- **Judge speed, smoothness or sound.** That needs a computer with a GPU.
- **Reach what is open on your computer:** your scene editor, audio editor or Blender window. The
  audio editor has not been tried there.
- **See what isn't in git,** or keep what it makes. Push what the session needs before it starts, and
  have it push what you want to keep.

All of this was tried in every template on a bare Ubuntu 24.04 machine without a GPU. In a real cloud
session, the setup, a build, a picture and a change in the scene editor were tried with one template.
Exporting a scene, `task check` and making a model were not.

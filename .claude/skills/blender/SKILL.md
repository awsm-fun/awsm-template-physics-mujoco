---
name: blender
description: How to model, change and render in Blender without anyone watching - by script in the background, or live over MCP. Use when making or editing a .blend file, writing a bpy script, or when Blender is in the way.
---

# Working in Blender

Two ways. Pick per task, and don't be loyal to either.

| | Good for | Needs |
| --- | --- | --- |
| **A script, in the background** | Repeatable shapes, many parts, variants, anything on a server | Blender on this computer |
| **A live window over MCP** ([how](live-session.md)) | Many small visual changes in a row | Blender open, with its add-on, and the MCP server set up |

`task art:doctor` says what is here. Without a live window, scripts plus pictures get you
to the same place.

## A script

```sh
"${BLENDER_BIN:-blender}" --background --factory-startup --disable-autoexec \
  --python-exit-code 1 --python make_tower.py -- --out "$RUN/tower.blend"
```

- **`--python-exit-code 1`**, or a script that crashed looks like one that worked.
- **`--factory-startup`** keeps this person's preferences out of it. Add-ons that aren't on by
  default are off too.
- To open a file, put it right after `--background`, before `--python`. Only files you trust.
- Everything after `--` is yours: `sys.argv[sys.argv.index("--") + 1:]`.

`tools/art/blend.py` is a working example: it builds a small beacon, applies materials,
renders views and exports. Copy from it.

In the script:

- Prefer `bpy.data` and `bmesh`. Many operators want a window, a mode or a selection, and
  do nothing without a word when they don't get it.
- Give sizes and seeds names at the top, so that the next version is a changed number.
- Save the `.blend` explicitly, and save a numbered copy before a large step.
- Check your own result: count the objects, look at the dimensions, raise if they are wrong.
- After changing something, call `bpy.context.view_layer.update()` before you read sizes.
- Render on the CPU (`scene.cycles.device = "CPU"`) unless you tested the GPU here.

## The file

- 1 unit is 1 metre. Blender's front is -Y and up is +Z; the export turns that into +Z
  and +Y.
- Apply scale and rotation. Put each origin where the thing turns or stands.
- Name objects and materials for what they are. The code may look them up.
- Keep modifiers live in the `.blend`; the export applies them to its own copy.
- **One file is the original:** the `.blend`, or the script. Say which. If someone changed
  the `.blend` by hand, the script no longer makes it, and the `.blend` is the original from then on.

## When it goes wrong

| What you see | Usually |
| --- | --- |
| An operator "poll() failed" | No active object, the wrong mode, or it needs a window. Use `bpy.data` |
| A black or empty render | No light, the camera inside something, or everything hidden from renders |
| Changes are gone | They were made in edit mode and never written back, or the file wasn't saved |
| It ends well, but there is no file | `--python-exit-code` is missing. Read the output for `Traceback` |
| Different on another computer | Another Blender version, or an add-on that isn't there |

Blender writes folder paths into pictures and `.blend` files. `tools/art` turns that off for its
own pictures; for others, switch off the "File" metadata.

---
name: visual-inspection
description: How to look at a 3D asset properly - consistent labelled views, a contact sheet, comparing versions and finding the next thing to fix. Use after every visible change to a model or material, and before saying that anything looks right.
---

# Looking at it

**A picture you haven't opened proves nothing.** A render that ran, a file that isn't empty
and a triangle count don't tell you what it looks like.

## The views

```sh
python3 tools/art/art.py preview <run>           # quick, while working
python3 tools/art/art.py preview <run> --final   # larger and cleaner, for a verdict
```

This renders front, side, rear, three-quarter and top with a fixed camera, light and
exposure, and prints the path of `sheet.png`: all of them in a row, and below that the same
views at 96 pixels. It shows the exported candidate if there is one (in `views/`), and
otherwise the editable file (in `draft/`). To see changes made after an export, export again.

It needs Blender, but no window. For something it can't show, such as an interior, motion or
the light of the app, set up your own camera and keep it the same between versions.

## Each time

1. **Open the sheet.** Then the single view where the change should show.
2. **Is it a real picture?** The subject is there, in frame, lit. Blank or black means something broke:
   camera, visibility, a missing texture. Fix that first.
3. **Start with the small ones.** What is it? Which way does it face? If the outline doesn't
   work at 96 pixels, no detail will save it.
4. **Then the large ones:** proportions, parts that float or cut through each other, shading that breaks,
   stretched textures, surfaces that all look alike.
5. **Compare with the last good version,** same view, side by side. Better, or only different?
   If it isn't better, go back.
6. **Name the one worst thing.** That is the next change.

Keep a copy of the last good version before every larger step.

## When something can't be seen

If a picture won't open, or this model can't read pictures, say so. Then the check is pending,
not passed. Never describe what a picture "should" show.

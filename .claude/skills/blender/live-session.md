# Blender with its window open

For many small visual changes, a running Blender is faster than starting one each time. It
needs Blender with an MCP add-on, and the matching server registered with Claude Code.
Neither comes with this repo, because both belong to a person's own computer:
[docs/art-team.md](../../../docs/art-team.md) says how to set them up.

Tools differ between implementations. Look at the ones you have; don't expect names from memory.
Usually there is one that describes the scene, one that takes a picture and one that runs Python.

## Before the first change

1. **Whose Blender is it?** Read the scene and the file path. If it holds someone's work,
   don't touch it: ask for an empty one, or work by script.
2. **Can you see?** Take a picture and open it.
3. **Where does it save?** Save a new file into the run folder, so that nothing overwrites anything.

Then make one small change, take a picture, save. If all three worked, go on.

## While working

- Small pieces of code, one step each. A long one that fails halfway leaves half a scene.
- Picture, save, next. A numbered copy before anything that would hurt to lose.
- One agent per Blender. Two will overwrite each other without noticing.
- Set the mode and the selection yourself every time.
- The server runs any Python it is sent, so it stays on this computer: never open its port to
  the network.

## When it stops answering

The scene is probably still there. Try to save it, then go on by script from the last saved
file. Don't kill a Blender you didn't start.

What you did by hand can't be made again by a script. The saved `.blend` is the original,
and the run should say so: `python3 tools/art/art.py use <run> <file.blend>`.

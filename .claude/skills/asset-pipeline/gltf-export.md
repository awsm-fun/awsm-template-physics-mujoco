# Exporting to glTF

```sh
python3 tools/art/art.py export <run>     # writes candidate.glb from the run's .blend
python3 tools/art/art.py validate <file>  # any other GLB
```

`export` applies modifiers to its own copy, writes a GLB, checks it, and loads it back in a clean
Blender to compare size, position, materials, triangles and animations. That proves the file is
whole. It doesn't prove how it looks in our renderer: load it there too
([how](scene-editor.md)).

If Khronos' `gltf_validator` is on the PATH, it runs as well. If not, the result says so.

## What gets lost, and what to do

| In Blender | In the file |
| --- | --- |
| Procedural nodes, noise, ramps | Gone. Bake to textures, or write the shader for the renderer |
| Principled BSDF: base colour, metallic, roughness, normal, emission, alpha | Kept |
| Coat, sheen, transmission, and so on | As extensions. Check that the renderer draws them |
| Modifiers | Applied. Shape keys and modifiers don't go together |
| Constraints, drivers, IK | Only as baked animation |
| Lights, cameras | Left out by this tool; the scene editor has its own |
| -Y front, +Z up | +Z front, +Y up |

- Textures: base colour and emission are sRGB, everything else is *Non-Color*. Occlusion, roughness
  and metalness share one picture: red, green, blue, in that order.
- Apply scale before skinning, or the skeleton comes out in the wrong size.
- Give every action you want to keep a clear name. Actions nobody uses may be left out.
- Names survive, and the app may look them up.

## If the tool complains

| It says | Usually |
| --- | --- |
| "moved or turned" | Scale or rotation wasn't applied, or a parent holds one |
| "materials are …" | Two objects share a material that is set up differently, or a slot is empty |
| "has … triangles, but …" | Something is hidden in the viewport but not from renders, or the other way round |
| "nothing to draw" | Everything is hidden from renders |

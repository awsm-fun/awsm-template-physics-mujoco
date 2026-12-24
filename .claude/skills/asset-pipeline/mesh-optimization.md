# Making a mesh lighter

First find out what costs something. `python3 tools/art/art.py inspect <file>` lists
triangles for each object, materials, images, scale and problems; the app's Stats panel shows
the time. Usually it is one of these, most often the first:

1. **Textures.** One 2048 texture is about 5 MB in graphics memory when compressed, and 20 MB
   when not. Smaller, shared, channels packed together. This beats any work on triangles.
2. **Materials and objects.** Each object with its own material is another draw. Join what always
   moves together and shares a material. Repeat things as instances, not as copies.
3. **Triangles nobody sees.** Undersides, insides, bevels thinner than a pixel, flat areas cut
   into squares.
4. **Triangles everybody sees.** Last.

## How

- Work on a copy: `tower-light.blend` next to `tower.blend`. The original keeps its modifiers.
- Leave the outline alone, take from the flat areas. The Decimate modifier's *planar* mode is
  safest; *collapse* ruins smooth shading and texture seams below about half.
- Move lost detail into a normal map. Bake from the original, and look at it in moving light.
- Things seen from afar get their own simple version.
- For something that bends, keep the loops around the joints, and check it in its most
  extreme poses. At most four bones for each vertex.

## Is it still the same thing?

Render both with `art.py preview`, same views, and compare sheets. Then compare the numbers. Give
both: "48,200 → 9,600 triangles, no difference in the sheet, slightly softer edge on the base
in close-up".

Not mistakes in themselves: open edges (a leaf, a flag), mirrored texture coordinates, negative
scale. Ask whether it was meant, and whether it shows.

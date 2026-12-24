---
name: art-direction
description: How to make things look expensive without big downloads, and how to judge them honestly. Use before making, changing or reviewing anything people see - models, materials, textures, shaders, lighting, effects, camera, interface - and when planning art work.
---

# Art direction

**The goal:** someone opens a link, and a few seconds later can't believe it is
running in a browser. What this project should look like is in
[docs/look.md](../../../docs/look.md); if that is still empty, fill it in with the
maintainer first. This skill is about getting there.

A big studio gets there with a hundred gigabytes. We have a few megabytes and a very
good renderer, so we get there with light, shaders and good decisions.

## What makes it look expensive

In order. Get each one right before spending effort on the next.

1. **Light.** One clear idea: a time of day, a strong key light, cooler shadows, a sky
   that lights the scene and shows up in the surfaces. Most of the quality is
   here, and it costs almost nothing to download.
2. **Shape.** Things you recognise from their outline alone, with bevelled edges that
   catch the light. Real proportions, real thickness.
3. **Materials.** Vary roughness more than colour: that is what the eye reads as real.
4. **Wear and story.** Scratches, dust, stains, things left lying: a place that
   existed before the visitor came.
5. **Motion.** Weight, follow-through, particles that catch the light. A still scene
   looks cheap however good the screenshot is.
6. **Finish.** Haze, bloom, exposure and grading, all gentle. If you notice an
   effect, turn it down.

## The game comes first

- At a glance people must be able to tell what is theirs, what is a danger, what can be
  used, and where to go. Never by colour alone.
- Keep the brightest and most saturated colours for these. The world stays a step
  quieter. When beauty and reading the game conflict, the game wins.
- What is drawn matches what is simulated: the same walls, the same sizes.

## A lot from a little

- **Generate instead of downloading.** Noise, dirt, puddles, grain and clouds can all be a
  few lines of shader (custom WGSL materials).
- **Tile, then break it up.** One small tiling texture, blended by noise, vertex
  colours and world position, covers a large floor without visible repeats.
- **Bake what doesn't move.** Occlusion and bounced light in one small shared map.
- **Pack channels.** Occlusion, roughness and metalness share one texture. Masks do too.
- **Trim sheets and decals** give many things detail from one shared texture.
- **Reuse with variation.** Few meshes, many instances, with different scale, rotation
  and tint.
- **Spend triangles on outlines** and let normal maps do the rest. What fills the screen
  most of the time deserves the most.
- **Three distances.** Near is detailed, middle is simple, far is a picture.
- **Few materials.** Each different combination of features compiles its own shader, which
  costs loading time. Reuse one with other values.

## How to work

1. **Look first.** Collect what the real thing looks like, and name the three things that
   make it work.
2. **Block it out** with plain shapes at the right scale, in the app's real camera.
   Settle light and composition before any detail.
3. **For a big choice, make two or three quick studies** and compare them side by side.
   Keep one, and say why.
4. **Finish one corner completely** before spreading out. It sets the standard, and
   shows what the whole will cost.
5. **Judge it in the app, moving,** at the size people see it. An editor screenshot proves
   little.

## Judging it

Take a screenshot from the app and be hard on it:

- Shrink it to a thumbnail. Is it still clear what matters?
- Turn it grey. Does the subject still stand out?
- Would someone stop scrolling for this? If not, what is the weakest thing in it?
- Does anything look like a default: untouched grey, perfectly sharp edges, even
  roughness, a repeating texture, flat ambient light?
- Is it the same world everywhere, the menus included?

Fix the weakest thing and look again. Your own eyes get used to it, though. Anything
that matters gets a verdict from a new `art-director`, who sees only the brief and the
pictures: [how that works](review.md).

## What we may use

Our own work, or work that is free for any use (CC0). Write down where it came from and
under which licence, also when no credit is required. No real brands or
logos.

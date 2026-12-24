---
name: sound-design
description: How to design sounds from their physics, build them in the audio editor or as Rust audio worklets, mix them, and check them without ears. Use before making, changing or reviewing any sound - effects, ambience, interface, music - or the audio code around them.
---

# Sound design

**The goal:** with your eyes closed, you know what happened, how hard, where, and to
what.

`CLAUDE.md` says where this project keeps its sound. If it has none yet, that is a decision for
the maintainer: propose the smallest way in (an audio project in `media/live/audio/`, played by
[awsm-audio](https://github.com/awsm-fun/awsm-audio)), and don't build a system for one click.

## Design from the physics

Before you build anything, write down:

1. **What makes the energy?** A blow, friction, escaping gas, an engine's pulses.
2. **What rings?** Thin sheet metal, a heavy frame, glass, wood, a room. How big, how
   damped, which partials die first?
3. **What changes when it is stronger?** Never only the level. A harder hit is shorter,
   brighter and denser, then lower and longer in the body.
4. **What does the app know about it?** Speed, load, impact, surface. These become the
   sound's controls.
5. **What is it like to be in the way of it?** That is the feeling you are after.

What fits: modal synthesis for anything struck; filtered noise with a stick-slip model for
friction; many small random events for debris, glass and gravel; layered noise bursts with a
falling low sweep for explosions; a waveguide for pipes and engines; FM or physical models for
the interface and music.

## Building it

- **In the audio editor**, for effects, music and anything a graph of nodes can do. The
  `asset-pipeline` skill says how to start it and how to save. `list_node_kinds` before you build;
  one agent at a time.
- **As a worklet in Rust**, when the sound itself has to answer to forces, sample by sample:
  rolling, scraping, engines. `scaffold_worklet` gives you a crate to start from, and `attach_wasm`
  puts the result into a node. A stack of oscillators and filters won't get there.
- Name each sound for what it is; the code looks them up. Label the controls the app sets.
- In a worklet's `process`: no allocation, no locks, no panics, nothing that can become NaN.
  What dies away ends at exactly 0.

## In the world

- The listener follows the camera, but where the player is matters more than where the camera is.
- Distance is level *and* tone: far is duller.
- Vary each repeated sound a little, in pitch, level and timing. The ear finds a copy at once.
- The app says what happened, how hard and where. The sound decides what that sounds like, and
  nothing in it ever feeds back into the simulation.
- When there is too much at once: what the player did, then what threatens them, then what is loudest.
- Browsers play nothing before the first click or key. Test that path too.

## Checking a sound without hearing it

1. **Write its targets first:** level against its neighbours, how long the attack takes
   and the tail lasts, where its energy lies, how these move from weak to strong.
2. **Render it:** `render_wav`, or `export_wav` to keep it. Weak, medium and strong, and one long
   scene with a real sequence.
3. **Measure it:** `wav_stats`, `waveform`, `compare_samples`. And look at it:
   `ffmpeg -i x.wav -lavfi showspectrumpic=s=1200x600 x.png` draws a spectrogram you can open.
   Attacks, partials, tails, steps that would click, energy where there should be none.
4. **Compare** weak with strong: more than louder?
5. **Then in the app,** among the others. Nothing clips, nothing important is buried, and quiet
   moments stay quiet.

Usual mistakes: everything too loud and bright; noise through ringing filters, which sounds like
tin; one pitch repeating exactly; a loop you can hear repeat; a click where a parameter jumped.

Keep the renders in `media/original/audio/renders/` for the maintainer to listen to, and
say plainly that nobody has heard it yet.

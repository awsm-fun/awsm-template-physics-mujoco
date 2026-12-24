# The look

What this project should look like, for everyone who makes something for it. The
`art-direction` skill says how to get there.

This describes the demo. When you make your own thing, rewrite it first: everything else follows
from it.

- **In one sentence:** A humanoid ragdoll, and in the other scene a cloth flag, plain and easy to read. The motion is the subject.
- **How it is seen:** An orbit camera around the subject, in a browser window or on a phone.
- **Light:** the scene's own; see `media/live/bundle/scene.toml`.
- **Must be readable at a glance:** what moves, and where to.
- **Not wanted:** real brands, logos or places. Assets are our own or free for any use, and their
  origin is written down.

## Budgets

None are fixed for the demo. For a real project, decide on these early, and measure them in a
release build (`task serve`, the Stats panel, the browser's network list):

| | A sensible start |
| --- | --- |
| Download before one can begin | 12 MB, code included |
| Frame rate | A steady 60 a second at 1080p on an ordinary laptop |
| GPU time on a fast computer | 8 ms at 1080p, which leaves room for slower ones |
| Textures | A few square power-of-two sizes; 2048 only for what fills the screen |

# An independent verdict

The one who made something can't see it any more. So the verdict comes from someone who
wasn't there.

## The packet

`python3 tools/art/art.py packet <run>` makes it: a folder with `brief.md` and pictures
called `view-a.png`, `view-b.png` and so on. The same camera, light and size every time.
Add screenshots from the app, close-ups or references with `--with <picture>`; for a
place, use the viewpoints people really have, and for motion, a row of frames.

It holds no names, no history, no opinion. Don't add any in your message either: give the
path, and ask whether it meets the brief. To compare versions, use copies named `a.png` and
`b.png`, and keep to yourself which is which.

**Every verdict needs a new `art-director`.** Not a fork of this conversation, not the
one who set the direction, not the one from the last round.

## The answer

```text
Verdict: approve | revise | insufficient-evidence
Views actually inspected:
Brief match and strongest visible feature:
Blocking findings, each with view, visible issue, impact and desired change:
Optional polish, ordered by expected benefit:
Missing evidence:
```

A finding someone can act on:

> At gameplay size in view C, the antenna merges with the backdrop and the tower reads as a
> storage tank. Increase the visible gap between the dish and the base. Verify the
> outline at the same camera distance.

"The materials could be richer" is not one.

- **approve:** it meets the brief. Polish may be left.
- **revise:** at least one blocking finding.
- **insufficient-evidence:** a picture is missing, blank or can't be opened, or the pictures don't
  show what the brief is about. It says nothing about the asset.

Look at blocking things in this order: does it read at the size it is used, is it what was
asked for, do form and proportion hold, do the surfaces, is anything broken.

## Recording it

Save the answer to a file as it was given, then
`python3 tools/art/art.py verdict <run> revise --notes <file>`. The verdict holds only for the
exact candidate in the packet. If that changes, `status` calls it stale, and it is.

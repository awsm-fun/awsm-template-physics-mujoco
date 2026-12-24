---
name: autonomous-run
description: How to work through a large task for hours with nobody watching - questions first, a plan, steady progress, notes that survive, and a clear report at the end. Use when asked to work overnight, unattended or autonomously, and when picking such a run up again.
---

# Working on your own

The maintainer comes back later and wants to find real progress, a `main` that works, and
an honest account of it.

## Before they leave

1. Read the whole task and everything it points to.
2. Try what the work depends on: `task check`, `task build`, the app in a browser, each editor
   you'll need, `gh auth status`. Something that needs a person must show up now, not in the
   middle of the night.
3. Ask all your questions together, each with the answer you would pick. Include what you are
   allowed to do alone: merging, publishing, spending, deleting. No answer means no.
4. Write the plan to `notes/progress.md`: the pieces in order, what each depends on, and how you
   will know it is done.

Then start. Don't ask whether you may.

## The work

- Take one piece at a time through the `pull-request` skill. If you may merge, merge it before
  starting what depends on it. If not, stack the branches and say in which order they go.
  Small and finished beats large and nearly done.
- Do the riskiest part early, while there is time to change course.
- Hand out separate pieces to other agents only if they touch different files, each in its own
  worktree. Never run two heavy builds, or two things that need the GPU, at the same time.
- A new worktree has none of the files git ignores, and no submodules: run `task setup` in it.

## Notes

You will lose track of details in a long run; the notes won't. Update `notes/progress.md` after
each piece and before anything long: what is done, what is next, which branch, what is
running, what you learned, what you decided alone and why. Git ignores this folder.

Starting again, or after your context was shortened: read the notes, then `git status` and
`gh pr list`, and continue from there.

## When something is in the way

- **A question came up:** ask the `tech-lead`. If only the maintainer knows, take the choice that
  is easiest to undo, note it, and carry on. Don't stop to wait for an answer.
- **It doesn't work:** after three real attempts, write down what you tried, leave the branch as a
  draft pull request, and move to a piece that doesn't depend on it.
- **An editor or a server crashed:** the `asset-pipeline` skill says how to get back.
- **Something is refused:** don't look for a way around it. Note it and go on.
- **`main` is broken:** fixing it comes before everything else.

Never lower the bar to keep moving: no skipped tests, no weaker limits, no "will fix later" in
`main`.

## At the end

Stop when the task is done, or when all that is left needs a person. Then:

1. `main` passes `task check` and `task build`.
2. Everything you started is closed, and the worktrees you made are gone.
3. Report, most important first: what works now and how to try it, what doesn't, what you decided
   alone, what needs the maintainer. Say plainly what was never tested.

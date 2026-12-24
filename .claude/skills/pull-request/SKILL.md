---
name: pull-request
description: Takes a finished branch through checks, a fresh review, agreement, the pull request and the merge. Use whenever work is ready to go up, or when asked to open, update or merge a pull request.
---

# From branch to merged

## 1. Is it ready?

- The branch does one thing and is up to date with `main`.
- `task check` passes. So does `task build`, and you looked at the result in a browser if a
  visitor could notice the change.
- You read the whole diff yourself, as if someone else wrote it.
- Nothing private is in it: `task public:check`.

## 2. A fresh review

Start a **new** `reviewer` agent, if you can on a stronger model than the one that wrote the
code. Give it the branch, what the change is for, and where to find the requirements. For
anything visual add screenshots from the app. Don't tell it what you are proud of or
worried about, or what to conclude. (A corrected typo needs no reviewer.)

It reports only errors and strong warnings. For each one, either:

- **fix it**, with a test where one makes sense, or
- **explain why it isn't a problem**, with evidence.

Leave anything smaller alone.

## 3. Agree

Continue the same reviewer with your fixes and answers until it says **Approve** and you
agree too. Don't give in just to be done, and don't talk it into approving. If you change
the code after that, let it see the change.

Still apart after three rounds? Ask the `tech-lead`, with both sides put fairly. If that
doesn't settle it, open the pull request as a draft, describe the open question in it, and go
on with something else. The maintainer decides.

## 4. Open it

Push the branch and open the pull request. Write it for a person who has two minutes:

```markdown
One or two sentences: what is different now, and why.

- What a visitor or developer will notice
- A decision worth knowing about, and the reason

**Tested:** what you ran and what you saw.
**Not tested:** what you couldn't.
```

Title: plain words, what it does ("The ball leaves a trail"). Don't describe the review or
how it was made.

Commit messages follow the same style: a short first line, and a body only if the reason
isn't obvious.

## 5. Merge

Wait for CI (`gh pr checks --watch`). If it fails, find out why. Don't just run it again.

**Merging may publish:** `CLAUDE.md` says what happens on `main`. So merge only if the
maintainer said you may, for this pull request or for this run:
`gh pr merge --squash --delete-branch`. Otherwise leave it to them.

Then update `main`, and check that it still works, and that the published page does, before
building on it.

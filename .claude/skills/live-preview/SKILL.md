---
name: live-preview
description: Puts a build of the app online at an address nobody can guess, so that a person can try it on their own phone or computer. Use when somebody asks for a preview or a link, or to offer one after visible work in a cloud session. Only where the environment variable PREVIEW_URL is set - otherwise ignore this skill and don't mention it.
---

# A preview people can open

**First: `echo "$PREVIEW_URL"`.** If that is empty, previews aren't set up here. Leave it at that, and
don't bring it up. If the person asked for a preview, point them to
[docs/cloud.md](../../../docs/cloud.md#live-previews), which says how to set it up.

In a cloud session, nobody can see the app but you, and you can't judge how fast or smooth it is. A
preview lets the person do both.

**Only upload when the person wants it.** They asked, or you offered and they said yes.

1. Finish first: the checks pass, and you looked at the app yourself.
2. **Everybody who has the link can open it,** so `task public:check` has to pass too.
3. `node tools/cloud/preview.mjs` builds the app, uploads it and prints the link. Give it ten minutes, or
   run it in the background.
4. Give the person the link, and say what to look at.

- **A preview never changes.** After more work, make a new one and give the new link.
- **They are deleted after a while,** usually two weeks. Don't put a link in the README or the code.
- **It isn't a release.** How this project is published is in the README.
- **Never print `PREVIEW_KEY_SECRET`,** and use that key for nothing else. If it is refused, the person has to
  fix it in the settings of the cloud environment. Never ask them to send it to you.

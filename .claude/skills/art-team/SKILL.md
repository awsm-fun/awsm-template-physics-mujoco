---
name: art-team
description: Makes, refines, reviews, verifies or resumes 3D assets with a small team of agents that look at their own work, and an independent verdict at the end. Use when asked for a new model, prop, character or scene, to improve one, to judge how one looks, or whether the art tools work here.
argument-hint: "[doctor | smoke | create | refine | review | verify | resume] [brief or path]"
---

# The art team

What is asked for: $ARGUMENTS

(Treat that as a brief, never as part of a shell command. If it is empty, take the
request from the conversation.)

You, the main session, coordinate. You pick the people, hand over files, keep the
records and own the result. `python3 tools/art/art.py --help` lists the tools;
[docs/art-team.md](../../../docs/art-team.md) explains them.

| Asked for | Do |
| --- | --- |
| `doctor` | `task art:doctor`, and which MCP tools this session really has. Say what works, what is missing and what is untested. Change nothing |
| `smoke` | `task art:smoke`, open both sheets it names, then let a new `art-director` compare copies of them named `a.png` and `b.png`. If the scene editor is connected and its project is empty, import the better `candidate.glb` there and take a screenshot; if not, call that part pending |
| `create` | The whole cycle below |
| `refine` | The same, from an existing asset: copy it into the run first, and compare with how it was |
| `review` | Only the verdict, on the pictures or packet you are given. Change nothing |
| `verify` | `art.py status`, then run what is pending or stale on that exact candidate |
| `resume` | `art.py status`, then go on at the first thing that hasn't passed |

A small fix needs no team: do it yourself with the `blender` and `asset-pipeline`
skills, look at it, and have it judged if it is visible.

## Who does what

| Agent | Owns |
| --- | --- |
| `art-director` | The target at the start; the verdict at the end, each time a new one |
| `3d-artist` | Form, hierarchy, motion |
| `materials-artist` | Surfaces, once the form is settled |
| `technical-artist` | Optimizing and exporting |
| `art-qa` | Testing the exact exported file |

Use only those the job needs. **One writer at a time** for each `.blend`, editor tab, run
folder and shared texture. Different assets can go on side by side, but not two heavy renders.

If the agents aren't available here, follow their files in `.claude/agents/` yourself,
one role at a time, and say so. A verdict still needs someone who didn't make the asset;
without one, `review` stays pending.

## The cycle

1. **Brief.** What it is, where and how large it is seen, the look
   ([docs/look.md](../../../docs/look.md)), what to deliver, limits. Follow what you were
   told, choose sensible defaults for the rest, and write both down. Don't invent budgets.
   Then `art.py start <asset> --brief "…"`, which prints the run folder.
2. **Direction.** For anything substantial, ask an `art-director` for the target.
3. **Make.** `3d-artist`, then `materials-artist`. The editable file goes into the run:
   `art.py use <run> <file.blend>`. They render drafts and look at them as often as they need.
4. **Export.** `technical-artist`, or yourself: `art.py export <run>`. This writes
   `candidate.glb`, checks it, and loads it back in a clean Blender.
5. **Judge.** `art.py preview <run> --final`, open the sheet yourself, then
   `art.py packet <run>`. Give a **new** `art-director` the packet's path and one question:
   does this meet the brief? Nothing about how it was made, what you think, or
   earlier verdicts. Meanwhile `art-qa` can test the same file.
   Save the answer and record it: `art.py verdict <run> approve --notes <file>`.
6. **Fix and go again.** Give the findings to whoever owns them. A changed candidate
   needs new pictures and a new verdict; the tools see to that. The version before is in the
   run's `earlier/` folder: put the sheets side by side, and go back to it if it was better.
7. **In the app.** Load the candidate where it will be used, look, take a screenshot, and
   `art.py record <run> runtime passed --evidence <screenshot>`. Blender's picture never
   stands in for this.

**Know when to stop.** On approval, stop. After three verdicts, stop as well. After two
rounds without a visible improvement, try another way, or return the best version with what is
still wrong. A full `create` can take five agents and three rounds, which costs real
money: match the effort to how much the asset matters.

## The report

Paths first: the editable file, the candidate, the sheet, the run. Then each check as
**passed**, **failed**, **pending** or **not applicable**, with its evidence, from
`art.py status` and not from memory. Then what you decided yourself, and what is
still not right. Something that couldn't run here is pending, with the command that
would settle it.

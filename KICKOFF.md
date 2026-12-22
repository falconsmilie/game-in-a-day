# Plink, Plink, Boom: prompts

Paste these into Claude Code or Codex from the repo root. The agent loads `AGENTS.md` by itself; the prompts tell it what to do now.

## Milestone 1 kickoff

```
Read AGENTS.md, SPEC.md and PLAN.md in full before you do anything else.

Your task is Milestone 1 in PLAN.md: scaffold and core toy.

- Create and work on the branch m1-core-toy.
- After npm install, read node_modules/phaser/skills/phaser4-core/SKILL.md, then the
  guide for each Phaser subsystem before you first use it. Those guides override what
  you remember about Phaser 3.
- Do the tasks in the order listed. After each one, run `npm run check`, commit, and
  tick its box in PLAN.md.
- Build the rules in src/rules first, with their unit tests, before any scene code.
- Stay inside Milestone 1: no skill tree, no save data, no Core, no upgrades.
- If something in the spec is unclear and a wrong guess would be expensive to undo,
  write it under "Questions for Shane" in PLAN.md and stop. Otherwise decide, add a
  line to the Decision log, and continue.

You are done when every Milestone 1 acceptance criterion passes and `npm run verify`
is green. Then fill in the Gate A report in PLAN.md, set the milestone state to
"At gate", commit, and stop. Do not start Milestone 2.

Finish with a short summary: what works, the verify output, how to run it, and what
I should pay attention to when I playtest.
```

## Gate feedback

Use this after playing a build. Paste the JSON from the tuning panel's "Copy as JSON" button where marked.

```
Gate feedback for Milestone <N>. Verdict: <accepted | changes requested>.

Tuning values to adopt as the new defaults in src/rules/balance.ts:
<paste JSON, or "none">

Notes:
- <what felt wrong, in plain words, one per line>

Apply the values and address the notes on the same branch. Update SPEC.md where a
number or rule changed. Run `npm run verify`, update the gate report, commit, and stop.
```

## Next milestone

Merge the accepted branch to `main` first.

```
Milestone <N> is accepted and merged to main. Read AGENTS.md, SPEC.md and PLAN.md
again, then start Milestone <N+1> on a new branch from main, named as in PLAN.md.
Work the same way: tasks in order, check and commit after each, stop at the gate
with the report filled in.
```

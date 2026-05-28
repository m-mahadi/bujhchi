# 002. Founder Tool Workflow

## Purpose

This document updates how Bujhchi uses AI tools day to day.

It does **not** replace:

- `design/99999-build-order.md` for deciding whether a block is `Lean`, `Standard`, or `Rigorous`
- `design/901-lean-workflow.md` for what `Lean` means
- `design/999. Workflow.md` for the full high-risk ritual

Instead, this document answers a narrower question:

> Which tool should do which job so we can keep shipping without burning weekly limits?

---

## Source of truth order

1. `design/99999-build-order.md` decides the workflow mode for the block.
2. `design/901-lean-workflow.md` defines the required `Lean` and `Standard` process shape.
3. `design/999. Workflow.md` defines the required `Rigorous` process shape.
4. **This document** decides which tool fills each role inside those paths.

Important clarification:

- The older workflow docs are authoritative about **ceremony level and safety requirements**.
- This document is authoritative about **tool allocation**.
- If an older workflow doc names a specific tool, treat the tool name as historical unless the safety requirement depends on it.
- In short: keep the process requirements from the older docs, but use the tool choices from this document.

---

## Repo reality this workflow assumes

- Real implementation today is concentrated in `packages/grading` and `apps/mobile`.
- `apps/web` and `apps/worker` are still mostly scaffold.
- `packages/domain` is still mostly placeholder boundaries and README ownership notes.
- `reference/` contains useful historical material, but it should be excluded from normal AI coding context because it can poison search and planning.

This matters because the workflow must fit the repo we have, not the repo we imagine.

---

## Core principles

1. Use the **cheapest sufficient tool** for the job.
2. Do not let one tool **plan, implement, review, and approve** its own work.
3. Keep **Codex scarce**. Save it for work where its blind implementation style is actually valuable.
4. Let **Opus write the spec artifacts**. The founder should not have to write mini-specs by hand for normal blocks.
5. Let **Kimi attack the work**, not decorate it.
6. Keep `reference/` out of routine tool context unless the task is explicitly about mining old prototype behavior.

---

## Conductor by mode

Who drives the block end to end depends on the mode:

- **🟢 Lean → Cursor.** Cursor writes the mini-spec, implements, and self-reviews. No other tool.
- **🟡 Standard → Cursor.** Cursor writes the mini-spec + error table, implements, self-reviews, and runs **one** OpenCode Kimi adversarial pass itself. No Codex, no Opus by default.
- **🔴 Rigorous → Codex.** Codex is the conductor/harness for the full `999. Workflow.md` ritual (Opus contracts, GLM/Kimi tests + reviews, Codex blind implementation). **Cursor is the fallback** — small fix loops, navigation, or implementation only when the Codex path is blocked or the user routes the block to Cursor.

This keeps Codex — the scarcest sub — off 🟢/🟡 work entirely and reserves it for the 🔴 blocks where its blind-implementation discipline and computer-use are worth the spend.

---

## Tool roles

| Tool | Default role | Use it for | Avoid using it for |
|---|---|---|---|
| Cursor | Main implementation surface | Most coding, iteration, local testing, edits, diffs | Final approval |
| Cursor Composer | Multi-file code generation inside Cursor | UI scaffolds, web/worker scaffolds, straightforward TS generation | Prompt tuning, native debugging, subtle grading logic |
| Claude Opus | Spec writer and boundary shaper | Lean mini-specs, Standard mini-spec + error table, Rigorous contracts and plans | Routine implementation |
| Kimi | Adversarial reviewer | Standard pass, Rigorous spec audit, contract review, safety review | Writing the production implementation |
| Codex | Scarce blind implementer / mechanical bulk worker | Rigorous implementation when blind execution matters, large mechanical refactors | Default coding, UI iteration, prompt tuning, mobile debugging |

For the hidden-test writer role inside the full rigorous ritual, use `opencode-go/glm-5.1` when available.

---

## Mode map

The block mode comes from `design/99999-build-order.md`.

### Lean blocks

Examples from build order:

- shared types
- research spikes
- simple UI
- simple logic
- scaffolding

### Standard blocks

Examples from build order:

- normal APIs
- workers with modest blast radius
- non-critical schema work
- flows that need an error table and one adversarial pass

### Rigorous blocks

Examples from build order:

- auth
- payments and credits
- RLS
- migrations with serious blast radius
- grading / AI trust boundaries
- multi-service state

---

## Lean workflow

### Default chain

1. **Cursor writes a short mini-spec**
   - 5-15 lines
   - what
   - input
   - output
   - done-when
2. **Cursor implements**
   - use Composer when it is scaffold-like
   - use normal Cursor editing/chat when the work is prompt-heavy or native-heavy
3. **Founder self-review**
4. **Run the real command**
5. Accept

### Lean rules

- Cursor writes the mini-spec; no Opus.
- No Kimi by default.
- No Codex by default.
- No full contract pack.
- No hidden tests.

### Lean self-review minimum

- output matches mini-spec
- diff stayed in the natural scope
- no obvious secrets or junk files
- the local command actually passed
- no accidental touch of auth/payment/RLS/grading trust boundaries

### Lean escalation triggers

Escalate out of Lean immediately if the work starts touching:

- RLS
- auth
- payments
- grading correctness
- prompt security boundaries
- cross-module blast radius bigger than expected

Move to `Standard` or `Rigorous`. Do not patch around it.

---

## Standard workflow

### Default chain

1. **Cursor writes the mini-spec and error table**
2. **Cursor implements**
3. **Cursor runs one OpenCode Kimi adversarial pass**
   - "Does this match the spec?"
   - "Are the error codes correct?"
   - "What is the most obvious failure or abuse path?"
4. **Founder fixes or accepts**
5. **Run the real command**
6. Accept

### Standard rules

- Cursor writes the spec, implements, and runs the one Kimi pass.
- Kimi is mandatory once.
- Codex is not the Standard implementer (see the rare mechanical-refactor exception below).
- Escalate to the full Opus/Codex ritual only by moving the block to 🔴 Rigorous.

### When Codex may be used in Standard

Codex is allowed in a Standard block only if one of these is true:

1. The task is a large mechanical refactor across 5+ files.
2. Cursor has already made two bad attempts and the implementation path is now clear.
3. The block is still yellow in the build order but the actual coding work is mostly repetitive boilerplate.

If none of those is true, stay in Cursor.

---

## Rigorous workflow

### Default chain

Use the full `design/999. Workflow.md` ritual.

In practical tool terms:

1. **Qwen or another repo-librarian pass** refreshes the relevant compass and consumer-registry context before coding.
2. **Opus** writes the full artifact pack.
3. **Kimi** audits the spec before code starts.
4. **GLM-5.1** writes hidden behavioral tests if you are running the full blind-implementer pattern.
5. **Kimi** audits those tests.
6. **Codex** implements blind from the locked spec and compass only.
7. **Kimi** does contract review.
8. **Kimi** does safety review.
9. **Terminal / CI / local stack** decide pass or fail.
10. **Codex or Cursor** handles fix loops depending on the type of defect.
11. **Qwen or another repo-librarian pass** refreshes compass and consumer-registry docs after acceptance.

### Rigorous tool policy

- **Codex is the conductor/harness** — it runs the ritual and the other CLIs (see the Codex conductor skill).
- Opus plans.
- Kimi attacks.
- Codex implements the first locked blind pass.
- **Cursor is the fallback** implementer — small fix loops, navigation, or when the Codex path is blocked.
- Founder approves.

### Rigorous fix-loop rule

Use:

- **Cursor** for small targeted fix loops after the first implementation pass
- **Codex** again only if the fix is still broad, mechanical, or contract-shaped

Do not automatically spend a second Codex session on every red-block failure.

---

## Important overrides by work type

These overrides matter more than generic mode preference.

### Grading prompt work

Even when the surrounding block is serious:

- write the spec with Opus if needed
- tune the prompt in Cursor, not Codex
- use Kimi for correctness and prompt-abuse review

Reason: prompt tuning is iterative and judgment-heavy. Codex is not the best tool for that loop.

### Mobile / native / device debugging

- use Cursor
- test on device or emulator yourself
- ask Opus for diagnosis if the native issue is unclear
- do not spend Codex here unless the change is a large surrounding refactor, not the bug diagnosis itself

Reason: native debugging is interactive and platform-specific.

### Web / worker scaffolding

- use Cursor Composer first
- use Codex only if the scaffold becomes a bulk mechanical file-generation job

Reason: this repo's web/worker surfaces are still thin enough that Composer is the better default.

### Schema / RLS / payments / auth

- if the build order marks it red, follow Rigorous
- if the build order marks it yellow, still force a Kimi adversarial pass
- prefer human-readable SQL and explicit policy review over agent cleverness

Reason: these are the places where a wrong answer costs real money or leaks real data.

### Large mechanical refactors

If the task is clearly specified and touches 5+ files with repeated edits:

- Codex is appropriate even outside a red block

Examples:

- import rewires
- package rename propagation
- repeated boilerplate insertion
- large file moves with predictable edits

If the task is subtle or judgment-heavy, stay in Cursor.

---

## Codex budget policy

Codex is the scarce resource.

### Hard cap

- **Never use Codex on 🟢 Lean or 🟡 Standard blocks** (the rare large mechanical-refactor exception aside).
- **Codex conducts 🔴 Rigorous blocks** and handles rare large mechanical refactors — nothing else.
- Pace 🔴 blocks so Codex (the scarcest sub) doesn't run dry mid-week: aim for **at most 1–2 Rigorous blocks per week**, and fill the rest of the week with 🟢/🟡 work that never touches Codex.

### What counts as a justified Codex session

1. First blind implementation pass for a red block
2. One additional broad fix loop for that same red block
3. A rare large mechanical refactor outside red work

If you are using Codex for routine coding, UI iteration, docs, or prompt tuning, you are overspending the scarce tool.

---

## Opus budget policy

Opus should be used often enough to keep scope sharp, but not as a default coder.

### Use Opus for

- Rigorous contract packs
- hard boundary decisions

(Lean and Standard mini-specs are now written in Cursor, not Opus.)

### Do not use Opus for

- routine implementation
- routine diff review
- simple fixes after the spec is already clear

---

## Kimi budget policy

Kimi is the review engine.

### Use Kimi for

- every Standard block once
- every Rigorous block multiple times
- grading correctness attacks
- prompt abuse and safety review
- RLS/payment/auth skepticism

### Do not use Kimi for

- low-risk green-block review by default
- rewriting the implementation from scratch

---

## Founder weekly cadence

To stay under limits, the default weekly mix should look like this:

- several Lean blocks in Cursor
- a couple of Standard blocks in Cursor + Kimi
- at most one truly heavy Rigorous block at a time

If weekly limits are getting tight:

1. stop spending Codex on anything except red blocks
2. stop asking Kimi for green-block passes
3. keep Opus focused on specs only

---

## Non-negotiable rules

1. `reference/` is excluded from routine AI context.
2. 🟢 Lean and 🟡 Standard are conducted in Cursor end to end; Codex never touches them (rare mechanical-refactor exception aside).
3. 🔴 Rigorous is conducted through Codex (the harness); Cursor is the fallback.
4. Opus writes 🔴 contracts; Cursor writes 🟢/🟡 specs. Neither owns final approval.
5. Kimi reviews; it does not own the implementation.
6. Cursor is the daily workhorse.
7. No tool approves its own work.
8. Build-order mode decides ceremony level; this doc decides tool allocation.

---

## Short version

- **🟢 Lean / 🟡 Standard → Cursor** plans, implements, and self-reviews the whole block (Standard adds one Kimi pass Cursor runs itself). Codex never touches these.
- **🔴 Rigorous → Codex** conducts the full ritual (Opus contracts, GLM/Kimi tests + reviews, Codex blind implementation); **Cursor is the fallback**.
- **Kimi** ($5 OpenCode) is the cheap review engine for all 🟡 and 🔴 work.
- Pace 🔴 blocks at 1–2/week and fill with 🟢/🟡 Cursor work so no sub runs dry mid-week.

That is the founder-sustainable workflow for this repo.

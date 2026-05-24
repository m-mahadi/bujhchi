# Lean Workflow — Light-Touch Mode

> Use this for low-risk blocks: UI screens, research spikes, shared types, simple logic, non-critical workers.
> For high-risk blocks (auth, payments, grading, RLS, migrations, AI prompt/security boundaries) use `999. Workflow.md` instead.
> The build order (`99999-build-order.md`) marks each block with its required mode.

---

## Three modes at a glance

| Mode | When | Artifacts required | Review |
|---|---|---|---|
| 🟢 **Lean** | UI, research, types, simple logic, scaffolding | Mini-spec (5–15 lines) | Self-review checklist (5 min) |
| 🟡 **Standard** | APIs, workers, non-critical schemas | Mini-spec + error table | Self-review + one adversarial pass |
| 🔴 **Rigorous** | Auth, payments, grading, RLS, AI boundaries | Full `999. Workflow.md` ritual | Split Contract + Safety review |

---

## 🟢 Lean mode — step by step

### Step 1 — Mini-spec (5 minutes, written in the chat or a scratch file)

Answer these four questions before asking Codex to write anything:

```
What does this build?     [one sentence]
Input:                    [type or shape, or "nothing"]
Output:                   [type or shape, or screen name]
Done when:                [the test you will run]
```

That is the entire spec. No Interface Contract, no Behavioral Test Spec, no Failure Taxonomy.

**Example — Block 23 (student dashboard):**
```
What: Mobile screen listing a student's open assignments
Input: student session (auth.uid())
Output: scrollable list of { delivery_id, title, deadline, status }
Done when: seeded student on device sees 2 open assignments; tapping one opens the question list
```

### Step 2 — Implement

Hand the mini-spec to Codex. Codex may touch any file inside the block's natural scope — no codex_scope list needed at this tier. If Codex starts touching files that feel wrong, stop and reconsider whether this is actually a lean block.

### Step 3 — Self-review (5 minutes)

Run through this checklist yourself before accepting the change:

- [ ] Does the output match what the mini-spec said?
- [ ] Is there any hardcoded secret, token, or API key in the diff?
- [ ] Does the diff touch files outside the block's natural scope?
- [ ] Are there any obvious null-pointer traps or uncaught thrown promises?
- [ ] Does `pnpm test` pass?

If all five are clean, you are done. No Kimi audit, no split review, no Release Readiness Checklist.

### Step 4 — Accept

Mark the block done. If the block changed behavior in an existing module (not just added a new screen on top), update that module's compass file with a new `last_verified` date and any changed patterns. Takes two minutes and prevents stale compass files from misleading future agents on rigorous blocks.

---

## 🟡 Standard mode — step by step

Use this for blocks that have a public API surface (HTTP routes, RPCs, exported functions) but are not on the high-risk list.

### Step 1 — Mini-spec + error table (10–15 minutes)

Same four questions as lean, plus:

```
Error codes:
  SOME_ERROR_CODE   — what this means to the caller, retryable? caller's fault?
  ANOTHER_CODE      — ...
```

You do not need a full Failure Taxonomy Document — just a simple table in the chat.

### Step 2 — Implement

Same as lean. Codex works from the mini-spec + error table.

### Step 3 — Adversarial pass (10 minutes)

Ask Kimi a single focused question:

> "Here is the implementation diff and the mini-spec. Does the implementation match the spec? Are the error codes all present and correct? What is the most obvious way this could fail or be abused?"

One pass. One output. Fix what Kimi flags before accepting.

### Step 4 — Self-review checklist

Same five items as lean, plus:

- [ ] Do the error codes in the code match the error table?
- [ ] Does the route follow the API conventions in `99999-build-order.md`?
- [ ] Is idempotency handled if the block description requires it?

### Step 5 — Accept

---

## 🔴 Rigorous mode

See `999. Workflow.md`. Full ritual. No shortcuts.

Triggered by: auth, payments, grading, RLS, database migrations, AI prompt/security boundaries, multi-service state, admin operations, anything with blast radius across 3+ modules.

---

## What you skip in lean/standard

| Thing from 999.Workflow.md | Lean | Standard |
|---|---|---|
| Interface Contract | skip | skip |
| codex_scope (file list) | skip | skip |
| Module Compass update | skip | update after if the module changed |
| Consumer Registry update | skip | update after if public surface changed |
| Behavioral Test Spec | skip | skip |
| Failure Taxonomy Document | skip | write the error table inline instead |
| Spec Freeze (Kimi audit) | skip | skip |
| Contract Review (Pass 1) | skip | included in the single adversarial pass |
| Safety Review (Pass 2) + STRIDE-AI | skip | skip (Kimi flags obvious failure modes) |
| Release Readiness Checklist | skip | skip |
| Hermetic Fake Verification | only if the block introduces a new fake | only if the block introduces a new fake |

---

## Escalation rule

If you are mid-implementation in lean or standard mode and you find:

- The change requires modifying a forbidden dependency boundary
- An unexpected RLS policy or security constraint surfaces
- The blast radius is wider than one module
- The change touches grading output, payment state, or auth state

**Stop. Escalate to rigorous.** Write a one-line note: "Escalated from lean to rigorous — [reason]." It is faster to run the full ritual from here than to ship a broken security boundary.

---

## Summary card (print or pin this)

```
LEAN (UI / research / types / simple logic)
  1. Mini-spec: what, input, output, done-when
  2. Implement
  3. Self-review: 5-item checklist
  4. CI passes → done

STANDARD (APIs / workers / non-critical schemas)
  1. Mini-spec + error table
  2. Implement
  3. Adversarial pass (Kimi, one question)
  4. Self-review: 7-item checklist
  5. CI passes → done

RIGOROUS (auth / payments / grading / RLS / AI boundaries)
  → Follow 999. Workflow.md exactly
```

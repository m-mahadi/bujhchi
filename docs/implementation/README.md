# Bujhchi - Implementation Roadmap

> **Status: superseded — historical only.**
> This folder contains earlier planning that pre-dates the current block-based workflow. The current source of truth is:
> - `design/99999-build-order.md` — 44 blocks, modes, conventions
> - `docs/ai/block-status.md` — completion table + schema reference
> - `docs/workflows/block-XX-*-mini-spec.md` — per-block specs
>
> Read this folder for context on *why* certain decisions were made (e.g. building the grading prototype first), but do not follow its sequencing.

## Purpose

This folder turns the design docs into a buildable plan.

Use `D:\bujhchi\design` to understand what Bujhchi is and what the system must protect.

Use this folder to decide:

- what to build first, next, and later;
- which module owns each change;
- which documentation to update before code changes;
- how to keep the codebase modular enough that one part can change without dragging the whole system with it.

## How to use this folder

Read in this order:

1. `00-grading-prototype.md` - the Expo mobile grading prototype before the full platform.
2. `01-build-order.md` - the full sequence from prototype to July and August launch.
3. `02-repo-and-module-system.md` - how the monorepo, packages, and module boundaries should work.
4. `03-module-documentation-standard.md` - the docs every module must keep current.
5. `04-phase-0-foundation-tickets.md` - the first platform implementation tickets.
6. `05-first-vertical-slice.md` - the first end-to-end platform proof loop.
7. `06-past-paper-corpus.md` - the real QP/MS corpus used to shape the grading prototype.
8. `07-grading-prompt-and-llm-plan.md` - prompt registry, eval gates, model routing, and cost controls for the grading prototype.
9. `08-mobile-grading-prototype-build-prompt.md` - copy-paste handoff prompt for building the Phase -1 prototype.

## Non-negotiable build rules

- Read the relevant design doc and module doc before changing code.
- Build the grading prototype before the full product platform.
- Build by vertical slices, not isolated layers.
- Treat modules like internal libraries with public exports, typed inputs, typed outputs, and hidden internals.
- Web and Expo mobile are built together for teacher/student flows.
- Keep admin/support web-only in V1.
- Use shared contracts for web and mobile.
- Do not create mobile-only product semantics.
- Do not put service-role code in UI/client modules.
- Do not expose raw storage paths, provider payloads, prompts, or sensitive DB rows.
- Do not add a module dependency just because it is convenient. Add it only when the owning module's public interface supports it.

## Skill pass status

Current pass: `senior-architect`, `senior-frontend`, `senior-computer-vision`, `llm-cost-optimizer`.

Outcome: specified the Expo mobile grading prototype, real past-paper corpus, prompt registry/evals, OCR flow, scanner flow, and LLM cost controls.

Recommended next pass: implementation-ticket pass for the grading prototype, then start building Phase -1.

# 03 - Module Documentation Standard

## Purpose

Every meaningful module should have documentation that grows with the code.

This is how Bujhchi stays understandable when the codebase gets larger.

## Required module doc

Create one file per module:

```txt
docs/modules/<module>.md
```

For now, these should exist once implementation starts:

- `identity.md`
- `classrooms.md`
- `assignments.md`
- `submissions.md`
- `grading.md`
- `billing.md`
- `self-practice.md`
- `notifications.md`
- `admin.md`
- `storage.md`

## Template

```md
# <Module Name>

## Purpose

What this module owns in one short paragraph.

## Does Not Own

What this module must not do.

## Design References

- `D:\bujhchi\design\...`

## Public Interface

List exported functions/types and what they promise.

Document every public function like a library contract:

```txt
name:
input:
output:
errors:
side effects:
calls allowed:
calls forbidden:
tests:
```

## Data Ownership

Tables, views, RPCs, storage buckets, queues, and ledgers this module owns or touches.

## API Lanes

Which flows use Lane A/B/C/D/E/F and why.

## Dependencies

Which modules this module may call.

Also list forbidden dependencies, especially:

- provider SDKs inside pure domain modules;
- DB helpers inside pure domain modules;
- service-role clients outside server/worker/admin paths;
- UI imports inside worker/domain code.

## State Machines

States and legal transitions owned by this module.

## Security And Privacy Rules

RLS, service-role, signed URL, redaction, audit, and visibility rules.

## Idempotency And Retry Rules

How duplicate requests, webhooks, jobs, and retries behave.

## Events And Jobs

Worker jobs, notifications, analytics events, and their payload restrictions.

## Tests Required

Unit, integration, RLS, E2E, replay, prompt eval, or load tests.

## Operational Notes

Runbooks, dashboards, alerts, kill switches, and support tooling.

## Change Log

Small dated notes for behavior-changing module updates.
```

## Documentation update rule

Before coding:

1. Read the module doc.
2. Add a short implementation note if the behavior is new.
3. Then write code.

After coding:

1. Update public interface notes.
2. Update tests required/completed.
3. Add operational notes if the change affects support, billing, files, grading, or admin actions.

## Module README

Each module should also have a local README:

```txt
packages/domain/src/<module>/README.md
```

It should be shorter than `docs/modules/<module>.md` and explain:

- what files are in this folder;
- public exports;
- common local test commands;
- common mistakes.

## Decision records

Create short ADRs in:

```txt
docs/decisions/
```

Use an ADR when changing:

- payment provider behavior;
- AI provider/model routing;
- prompt promotion rules;
- storage bucket/path conventions;
- RLS posture;
- module extraction;
- major package boundaries;
- API versioning.

ADR template:

```md
# ADR-000 - Title

## Status

Proposed | Accepted | Superseded

## Context

What forced the decision.

## Decision

What we chose.

## Consequences

Trade-offs and follow-up work.
```

## Runbooks

Create runbooks in:

```txt
docs/runbooks/
```

Minimum V1 runbooks:

- payment webhook replay;
- refund/manual grant/credit restore;
- worker DLQ retry;
- AI provider outage/degrade;
- signed URL leakage suspicion;
- credential rotation;
- backup/restore;
- emergency admin repair.

## Rule for future Codex sessions

When working on code, Codex should start by reading:

1. relevant design docs;
2. relevant `implementation` docs;
3. relevant module docs;
4. existing code.

Then it should patch code and docs together.

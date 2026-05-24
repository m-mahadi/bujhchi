# 04 - Phase 0 Foundation Tickets

## Purpose

These are the first platform implementation tickets after the grading prototype.

They should be done before building broad product UI.

Prerequisite:

- `00-grading-prototype.md` has either passed its success criteria or produced a clear grading redesign decision.

## P0.1 - Create Monorepo Skeleton

Build:

- package manager workspace;
- `apps/web`;
- `apps/mobile`;
- `apps/worker`;
- `packages/contracts`;
- `packages/domain`;
- `packages/db`;
- `packages/integrations`;
- `packages/shared`;
- placeholder `docs/modules`, `docs/decisions`, `docs/runbooks`.

Done when:

- all workspaces install;
- root commands can run lint/typecheck/test placeholders;
- each package has a README saying what it owns.

## P0.2 - Environment And Config

Build:

- `.env.example`;
- typed environment loader;
- local/staging/production environment naming;
- app config schema;
- local feature flags.

Done when:

- web, Expo, and worker can read typed config;
- secrets are not imported by client bundles;
- app config can disable payment, AI, self-practice, sharing, push, and signed URL issuance.

## P0.3 - Supabase Local Dev

Build:

- Supabase local setup;
- migration folder;
- seed runner;
- generated DB types command;
- first empty migration smoke test.

Done when:

- local database starts from a clean checkout;
- migrations apply cleanly;
- generated types are reproducible.

## P0.4 - Persona Fixtures

Build seeded personas:

- teacher active;
- teacher expired;
- teacher suspended;
- student connected;
- student not connected;
- admin/operator;
- external payer token fixture;
- service role fixture.

Done when:

- tests can create each persona deterministically;
- persona IDs are stable enough for smoke tests without becoming production assumptions.

## P0.5 - RLS Test Harness

Build:

- test runner for Supabase policies;
- helpers to execute as anon, teacher, student, admin, service;
- first deny-by-default policy test.

Done when:

- unauthorized table reads fail;
- service role paths are tested separately from user paths.

## P0.6 - Contracts Package

Build:

- API envelope schema;
- error envelope schema;
- error code enum;
- platform fields;
- pagination helpers;
- idempotency header helper;
- app config schema.

Done when:

- web imports contracts;
- Expo imports contracts through Metro;
- worker imports shared status/error types;
- no Node-only dependency leaks into mobile.

## P0.7 - API Shell

Build:

- `/api/v1/health`;
- `/api/v1/app-config`;
- request ID middleware;
- error mapper;
- auth token verifier stub;
- route validation helper.

Done when:

- app config works pre-auth;
- request IDs appear in responses/logs;
- validation errors use the standard envelope.

## P0.8 - Service-Role Guardrails

Build:

- server-only service-role client module;
- import boundary rule/test;
- lint or static check preventing client/mobile imports.

Done when:

- UI/client code cannot import service-role modules;
- worker/server can import them deliberately.

## P0.9 - Fake AI Adapter

Build:

- deterministic fake grading adapter using the same adapter interface proven by the grading prototype;
- fake output schema;
- fixtures for readable, unreadable, blank, and system-failure cases.

Done when:

- worker tests can grade without provider credentials;
- fake results look enough like real results for UI and persistence tests.

## P0.10 - Payment Replay Harness

Build:

- local fake provider webhook fixture;
- replay command/test;
- idempotency fixture shape for SSLCOMMERZ.

Done when:

- duplicate webhook replay can be tested before live payment work.

## P0.11 - Web And Expo Smoke Harness

Build:

- Playwright web smoke test shell;
- Expo smoke/dev-client test path for app start, app config, auth screen, and navigation shell.

Done when:

- CI or local command can prove both clients start.

## P0.12 - Docs Bootstrap

Build:

- module docs from `03-module-documentation-standard.md`;
- first ADR for modular monolith plus worker;
- first runbook placeholders.

Done when:

- every starting module has an owner doc;
- future work has a place to document behavior before coding.

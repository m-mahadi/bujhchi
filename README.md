<p align="center">
  <img src="apps/mobile/assets/icon.png" width="96" alt="Bujhchi app icon">
</p>

<h1 align="center">Bujhchi</h1>

<p align="center"><strong>Turn paper exams into fast, teacher-controlled grading.</strong></p>

<p align="center">
  For O/A-Level classes: teachers build papers, students scan handwritten answers, and marks stay under teacher control.
</p>

<p align="center">
  <a href="https://bujhchi.com"><strong>Live product</strong></a>
  &nbsp;·&nbsp; Next.js
  &nbsp;·&nbsp; Expo
  &nbsp;·&nbsp; Supabase
  &nbsp;·&nbsp; PostgreSQL
</p>

![Bujhchi's teacher-led assessment loop: build, scan, grade, and publish](.github/assets/bujhchi-assessment-loop.png)

---

Bujhchi (বুঝছি) is Bangla for *“I get it.”* It connects paper-based classroom
work to a controlled digital loop: create an assignment, capture handwritten
answers, grade question-by-question against the mark scheme, then publish when
the teacher is ready.

## The product loop

| 1. Build | 2. Scan | 3. Grade | 4. Publish |
|---|---|---|---|
| Browse by board, subject, and topic—or upload a paper and mark scheme. | Students capture answer sheets in the native mobile scanner. | Teachers move through answers with rubric keys, annotations, and next-ungraded shortcuts. | Results, applied rubric feedback, and regrade requests appear only after explicit release. |

AI is a supporting tool, not the authority. New question-bank and uploaded-paper
assignments start in manual mode. Automatic grading has a database-enforced gate,
and AI-assist suggestions change no marks until a teacher confirms them.

## What is implemented

- **Question-bank paper builder** — searchable original-PDF cards, ordered tray,
  paired question-paper/mark-scheme export, and frozen delivery snapshots.
- **Gradescope-style manual grading** — editable positive-mark rubrics, keyboard
  workflow, question/answer switching, annotations, comments, score adjustment,
  and CSV export.
- **Teacher-confirmed AI assist** — suggestions and exact-answer groups use a
  separate queue and require explicit confirmation; they never write marks on
  their own.
- **Native student capture** — Expo/React Native document scanning, multi-page
  answers, upload lifecycle, submission/reopen rules, and released feedback.
- **Class operations** — batches, join codes, deadlines, notifications,
  longitudinal progress, regrade requests, and controlled self-practice.
- **Layered authorization** — user-scoped reads are protected by Postgres RLS;
  privileged server paths add explicit ownership, role, plan, and step-up checks.

The realized visual system and screen inventory live in [`ui/`](ui/README.md).
Those files are design references, clearly separate from the shipping Next.js
and React Native implementations.

## Architecture

```text
Next.js teacher/admin web ─┐
                          ├─ /api/v1 ─ Supabase (Postgres, RLS, Storage, pgmq)
Expo student/teacher app ─┘                         │
                                                   └─ Worker (OCR, grading, retries, push)

Pure rules: packages/domain, packages/grading, packages/credits
Boundaries: packages/contracts, packages/types
Adapters:   packages/integrations, packages/db
```

The repository is a modular monolith with three deploy targets. Pure scoring,
state-transition, and validation rules live in dependency-light packages;
workflow orchestration lives in app services and transactional SQL RPCs.

Read [`ARCHITECTURE.md`](ARCHITECTURE.md) for the submission-to-publication flow
and the authorization model.

## Engineering choices

- **Teacher trust before automation.** Manual grading is the product default;
  publication is explicit and AI assist is confirmable.
- **Database-enforced invariants.** RLS, immutable delivery snapshots, atomic
  credit spending, idempotent jobs, and release rules are tested against a real
  local Supabase stack.
- **Offline-testable provider seams.** OCR, grading, payments, push, and storage
  sit behind adapters; hermetic fakes exercise the decision logic without keys.
- **Boring data conventions.** Money is integer paisa, timestamps are ISO-8601
  UTC, and generated row types keep TypeScript aligned with the schema.

## Repository map

```text
apps/web          Next.js teacher/admin product and API routes
apps/mobile       Expo student/teacher app and native scanner boundary
apps/worker       Queue consumers for setup, grading, retries, and notifications
packages/         Domain rules, contracts, adapters, tests, and generated DB types
supabase/         65 additive migrations, RLS policies, queues, and RPCs
ui/               Design tokens and screen mockups (reference, not shipping code)
```

## Run locally

Requires Node 20.19.4+, pnpm 10.33.2+, Docker, and the Supabase CLI.

```bash
pnpm install --frozen-lockfile
cp .env.example .env
cp apps/mobile/.env.example apps/mobile/.env
pnpm db:start
pnpm migrate
pnpm dev:web
```

Start the other targets in separate terminals:

```bash
pnpm dev:worker
pnpm dev:mobile
```

The examples contain placeholders only. Add credentials for whichever provider
paths you want to exercise; the core test suites use local services and fakes.

## Verify

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm rls:10
pnpm rls:11
pnpm build
```

Database tests expect the local Supabase stack to be running. The included CI
workflow resets that stack from scratch before running workspace and RLS checks.

## My role

I designed and built Bujhchi across product flows, web and mobile interfaces,
database/RLS boundaries, asynchronous workers, AI evaluation, and release
validation. This public snapshot focuses on inspectable engineering evidence;
live credentials, user data, and business documents remain private.

## Status and license

Bujhchi is an active product. This repository is a portfolio/reference snapshot,
not the production operations repository and not an open-source release.

The code is **source-available for review and evaluation only**. See
[`LICENSE`](LICENSE) before cloning or using any part of it.

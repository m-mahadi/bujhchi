# 05 - First Vertical Slice

## Purpose

This is the first real proof that Bujhchi's architecture works.

It should be tiny, but end to end.

## Slice Name

Teacher assignment with fake grading.

## User Story

A teacher creates a batch and assignment. A student joins, uploads an answer, and sees fake feedback after processing. The teacher sees a basic result.

## Why This Slice First

It proves:

- Supabase Auth works;
- role bootstrap works;
- teacher/student relationship works;
- RLS boundaries work;
- upload init/finalize works;
- private Storage metadata works;
- worker processing state works;
- fake grading writes the same durable rows real grading will use;
- web and Expo can share contracts;
- the grading module is reused through its public library interface;
- the product loop is visible before money and AI complexity are added.

## Minimal Flow

1. Teacher signs in.
2. Teacher creates a batch.
3. Teacher creates a simple assignment.
4. Student signs in.
5. Student enters join code.
6. Student opens delivered assignment.
7. Student uploads one answer image.
8. Backend finalizes upload metadata.
9. Fake worker calls the grading module through its public interface and creates deterministic grade result.
10. Student opens released feedback.
11. Teacher opens basic result view.

## Required API Lanes

| Step | Lane | Notes |
|---|---|---|
| Auth | Supabase Auth | Web and Expo use Supabase Auth directly |
| Role bootstrap | Lane A or C | Safe profile/role shape only |
| Batch create | Lane C + E | Important mutation, DB-owned state |
| Join-code preview | Lane C | Narrow anonymous/throttled route |
| Enrollment join | Lane C + E | Idempotent, RLS-safe |
| Assignment create/deliver | Lane C + E | State transition through RPC |
| Upload init/finalize | Lane C + Storage + E | No raw path exposure |
| Processing | Lane F | Worker/service-role only |
| Student result read | Lane A or B | Lane A only if sanitized and row-safe |
| Teacher result read | Lane B | Sanitized result surface |

## Minimal Tables/RPCs

Start only with what the slice needs:

- teachers/students/profile role tables;
- batches;
- enrollments;
- assignments;
- assignment deliveries;
- submissions;
- answer uploads;
- answer upload images if split is implemented from the start;
- batch processing runs;
- grade results;
- worker jobs.

RPCs/functions:

- create/deliver assignment transition;
- join enrollment transition;
- finalize upload metadata;
- mark processing run/result from worker.

## Minimal UI

Web:

- teacher sign-in shell;
- teacher batch create;
- teacher assignment create;
- teacher basic result view;
- student sign-in shell;
- student join/upload/result.

Expo:

- app config fetch;
- auth/session shell;
- student join/upload/result path;
- teacher result-ready/basic result path if cheap in this slice.

Keep styling simple. This slice is for architecture truth, not final UX.

## Fake Grading Output

Use deterministic feedback:

```txt
score: 3 / 5
status: completed
weak_points: ["missing working", "incomplete explanation"]
feedback: "You identified the right idea but did not show enough working."
```

It should persist through the same `grade_results` path real AI will use later.

## Acceptance Tests

Automated:

- teacher cannot see unconnected student private rows;
- student cannot see another student's submission;
- upload finalize rejects wrong owner/path;
- fake worker retry is idempotent;
- result read exposes no raw storage path/provider/debug fields;
- web smoke completes the slice;
- Expo smoke hits app config, auth shell, join/upload/result basics.

Manual demo:

- from clean seed, complete the whole flow in under 10 minutes.

## Not In This Slice

- live payment;
- real AI beyond what the earlier grading prototype already proved;
- Class Diagnosis;
- Full Results polish;
- push notifications;
- self-practice;
- external payer;
- Apple IAP;
- broad admin tools.

## Slice Completion Rule

The slice is complete only when code, tests, and module docs agree.

Update at least:

- `docs/modules/identity.md`;
- `docs/modules/classrooms.md`;
- `docs/modules/assignments.md`;
- `docs/modules/submissions.md`;
- `docs/modules/grading.md`;
- `docs/modules/storage.md`.

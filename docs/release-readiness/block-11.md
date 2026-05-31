# Block 11 Release Readiness

Date: 2026-05-31

Verdict: acceptable pending founder approval.

Block 11 is locally validated. Raw assignment/submission/processing/payment/notification/admin tables now fail closed for normal authenticated clients, with narrowly scoped owner reads only where the current schema can safely support them.

Validated:

- fresh Supabase reset applies migrations `001` through `013`
- Block 10 RLS suite still passes
- Block 11 RLS suite passes with real Auth JWT clients
- Block 08/09 smoke tests still pass
- doc drift checker passes with 31 tables across 13 migrations
- CI now exports both Supabase keys and runs Block 10 RLS, Block 11 RLS, Block 12 seed smoke, and `db:seed`
- authenticated `answer_uploads` reads are column-limited so diagnostic fields remain service-only

Deferred by design:

- sanitized student/teacher delivery and result read surfaces
- storage bucket policies and signed URL APIs
- payment provider integration

# Credential Rotation Runbook

**Status:** procedure ready; first real rotation drill is owed on a provisioned staging
environment before live paid usage (see `launch-readiness.md` Gate R).

This runbook covers every privileged secret Bujhchi depends on. Per
`design/13-system-architecture.md` §"Secrets and key management", secrets are
infrastructure, not application config — production secrets live only in the deployment
platform / secret manager, never in repo files. Any suspected exposure of a
service-role, payment, AI, or Redis credential is a **security incident**, not a normal
bug.

## Secrets inventory

| Secret | Env var(s) | Where used (runtime) | Owner | Blast radius if leaked |
|---|---|---|---|---|
| Supabase service-role key | `SUPABASE_SERVICE_ROLE_KEY` | `apps/web` route handlers, `apps/worker` | Founder | Full DB read/write, bypasses RLS |
| Supabase anon key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | web/mobile clients (public, RLS-paired) | Founder | Low — public by design, RLS-gated |
| Admin step-up HMAC secret | `ADMIN_STEP_UP_SECRET` | `apps/web` admin endpoints (Block 35) | Founder | Forge step-up tokens → admin grant/refund |
| SSLCOMMERZ store creds | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` | `apps/web` checkout init + webhook verify | Founder | Initiate/forge payment sessions |
| AI provider key | `AI_API_KEY` (+ `AI_PROVIDER`) / Vertex creds | `apps/worker` grading | Founder | AI spend abuse, prompt/data exposure |
| Redis / Upstash URL | `REDIS_URL` | rate-limit/queue backing (when adopted) | Founder | Cache/queue tamper |

> The live SSLCOMMERZ subscription and the real Vertex/Gemini `grade()` call are still
> **deferred until after beta** (see `docs/ai/block-status.md` → Payment strategy and the
> Block 36 contract). Their rotation steps below are written now so they are ready the day
> those credentials are wired.

## Minimum rotation triggers

Rotate immediately when (`13-system-architecture.md` §1615–1621):

- a key appears in logs, screenshots, commits, or support exports;
- a contractor/operator with production access offboards;
- a deployment-platform or local-machine compromise is suspected;
- the payment or AI provider reports credential misuse;
- a security review finds an over-broad runtime holding a privileged key.

Scheduled rotation: SSLCOMMERZ webhook/store secrets **quarterly** (per
`design/99999-build-order.md` Block 32 note); service-role + step-up + AI keys at least
every 6 months.

## Rotation procedure (per secret)

1. **Mint the new value** in the provider console (Supabase → Project Settings → API;
   SSLCOMMERZ merchant panel; AI provider console; Upstash). Do not revoke the old value
   yet.
2. **Stage the new value** in the deployment platform secret store (web + worker
   environments) **alongside** the old one where the runtime supports dual-read, or behind
   a brief maintenance window where it does not.
3. **Deploy / restart** web + worker so every runtime picks up the new value. Confirm via a
   health check and one synthetic privileged call (e.g. an admin read on staging).
4. **Revoke the old value** at the provider once all runtimes are confirmed on the new one.
5. **Record** the rotation in the admin audit trail / ops log: secret name, reason
   (scheduled vs trigger), actor, timestamp (ISO 8601 UTC). Never record the value.
6. **Verify no regression:** run the signed-URL + payment-webhook smoke checks (see
   `launch-readiness.md` Gates 4, 8) against staging.

### Per-secret notes

- **Supabase service-role key:** rotating invalidates the old key globally. Rotate web and
  worker in the same window; both read the same env var name. After rotation, re-run
  `pnpm rls:11` against staging to confirm policies still hold.
- **`ADMIN_STEP_UP_SECRET`:** rotating immediately invalidates all outstanding step-up
  tokens (5-min TTL anyway). No DB change. Admins simply re-authenticate.
- **SSLCOMMERZ store creds:** the webhook handler verifies the IPN MD5 `verify_sign` using
  these creds; rotate the store password in the merchant panel and the env together, then
  replay a signed sandbox IPN fixture (Gate 4) to confirm verification still passes.
- **AI provider key:** the kill switch (`AI_GRADING_KILL_SWITCH`) can park grading while
  rotating; jobs dead-letter as `provider_killed` and are retryable from the admin
  dashboard (Block 39) afterward.

## Incident path

On suspected exposure: (1) flip the relevant kill switch / disable the surface, (2) rotate
the secret following the steps above with the revoke step brought forward, (3) open a
security incident record, (4) audit `admin_audit_logs` and provider logs for misuse in the
exposure window.

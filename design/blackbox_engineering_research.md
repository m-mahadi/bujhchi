# Blackbox Engineering at Scale → Agent Workflow Design
## Research Report for Bujhchi / 999.Workflow.md

*Prepared for: Howl (Adnan Arefeen), Solo Founder, Bujhchi*  
*Purpose: Inform revisions to AI agent development workflow before July 2026 launch*

---

## Table of Contents

1. The Core Mechanism: API Contracts as Seams
2. The Repo Librarian Problem: How Teams Stay Legible
3. The Hidden Test Problem: How Companies Prevent Gaming
4. The Failure Summarizer Problem: Information Hiding in Debugging
5. The Repo Librarian's Limits: When Docs Lie
6. The Stop Rules Problem: When Does an Agent/Team Stop and Ask?
7. The Adversarial Reviewer Problem: Useful Critique vs. Noise
8. Synthesis: What to Actually Change in Your Workflow
9. What to Update in Your Workflow (Concrete Additions)
10. Contradictions with Known Best Practice

---

## Section 1: The Core Mechanism — API Contracts as Seams

### What a Real "API Contract" Document Looks Like

At Google, the canonical contract format is a **Protocol Buffer (proto) file** plus a companion **AIP (API Improvement Proposal)**. The proto defines the wire schema; the AIP defines everything the proto *cannot* express. A complete Google-style API contract contains:

- **Resource model**: what entities exist, their lifecycle, their canonical names
- **Method semantics**: not just signatures — what idempotency guarantees exist, what errors are possible, what ordering guarantees are made
- **Backward compatibility class**: which fields are "stable," "beta," or "experimental" and what that means for how consumers can depend on them
- **Error contract**: every error code returned, under what conditions, and whether the error is retryable
- **Quota and rate limit guarantees**: what traffic can a consumer expect to send without negotiation
- **Deprecation timeline**: when fields or methods will be removed, and the migration path

Google's AIP-180 (Backward Compatibility) explicitly defines a **three-dimensional compatibility requirement**: *source compatibility* (your code still compiles), *wire compatibility* (the bytes on the network still parse), and *semantic compatibility* (the behavior you got before is still what you get). All three must hold across minor versions. Only major version bumps can break semantic compatibility, and even then only with a deprecation notice.

At **Stripe**, the philosophy is that every new endpoint must conform to a 20-page internal API design document. Their contracts go beyond schema to include:

- **Human-readable object IDs** with type prefixes (`ch_`, `cus_`, `pi_`) — a machine-readable contract that leaks the type even in logs
- **Idempotency key semantics**: what happens if you replay the same request
- **Expandable objects**: which fields can be expanded, and what the expanded schema is
- **Test mode behavior**: an exact mirror contract that runs in isolation from production state
- **Metadata field semantics**: exactly what the escape hatch for custom fields guarantees (50 keys, 40-char names, 500-char values — not "some metadata")

The key structural insight: **a contract at these companies is not just a schema — it is a specification of permitted dependencies**. Stripe's date-based versioning (not v1/v2/v3 but `2024-09-30.acacia`) pins each consumer to the exact contract snapshot they wrote against. Monthly releases contain only backward-compatible changes; the twice-yearly major releases (named like `acacia`, `dahlia`) are the only moments when breaking changes can ship.

### How Backward Compatibility Is Enforced

The enforcement mechanism at Google is **automated + multi-layer**:

1. **Build system (Bazel visibility rules)**: A target in package `//team_a/internal:impl` with `visibility = ["//visibility:private"]` will cause any build referencing it from outside `team_a/internal` to fail at **analysis time** — before a single line of code is compiled. You cannot import an internal symbol from another team's package; the build system refuses. This is not a convention — it is a hard gate with no override except adding your package to the allowlist.

2. **Proto breaking change detectors**: Tools like `buf breaking` (used widely in industry) and Google's internal equivalent check every proto diff against a set of forbidden mutations (removing a field, changing a field type, renaming an enum value) and block the PR.

3. **Consumer-driven contract tests**: The provider's CI doesn't just run its own tests — it runs the *consumers'* test suites against the new provider code before the change can land. At Google, the TAP (Test Automation Platform) infrastructure does this automatically across the monorepo: if your change breaks a downstream dependency's tests, your CL cannot merge.

4. **Human review**: Any change that modifies a public API at Google or Stripe requires a reviewer who is explicitly listed as an **OWNER** of the API surface. At Google, the `OWNERS` file in each directory specifies who can approve changes. A change touching a public API in `//payments/api/v1/` must be approved by someone listed in `//payments/api/v1/OWNERS`.

### What Happens When a Team Tries to Import an Internal Symbol

In Bazel: the build fails immediately during the `analysis` phase with an error like:  
`target '//team_b/internal:impl' is not visible from target '//team_a:service'`

This is not a code review comment — it's a hard build failure. The team cannot even run their tests until they resolve it. The resolution paths are: (a) move the symbol to a public target, (b) get explicitly added to the visibility allowlist, or (c) don't use it. Option (b) requires the owning team's consent, creating a social+technical gate.

### How Meta Enforces Internal Module Boundaries

Meta runs one of the largest microservices deployments in the world — thousands of services performing billions of requests per second. Their approach differs from Google's monorepo: they enforce contracts primarily through **service ownership** (each service has a single owning team) and **service mesh encryption** between services, which means unauthorized callers are rejected at the network layer, not just the build layer. The practical effect is that you cannot call a service you're not explicitly authorized to call — the network says no before your code even runs.

For internal module sharing, Meta uses the concept of **"libraries as products"**: shared libraries are published to an internal package registry with the same semver guarantees as external packages, and consuming teams pin to specific versions. The module is shared, but the implementation is hidden behind the published interface.

---

## Section 2: The Repo Librarian Problem — How Teams Stay Legible

### How Real Large Eng Teams Solve the "New Engineer" Problem

Google's answer is documented in *Software Engineering at Google* (the SWE Book). The key insight is that **documentation is treated as a first-class engineering artifact**, not an afterthought. Google's approach:

- Every directory has a `README.md` that orients new readers to the directory's purpose and points to more detailed docs
- Every public API has generated reference docs from in-code comments (godoc, javadoc, etc.)
- Design docs are preserved as historical artifacts — they explain *why* decisions were made, not just *what* was built
- The codebase has a "Readability" review process where new Googlers must pass a language-specific review before they can approve others' code, ensuring everyone has internalized the local conventions

The **readability program** specifically: Craig Silverstein (Google employee #3) would sit down with every new hire and do a line-by-line review of their first major commit. That tradition became formalized into a program where certified "readability reviewers" in each language must approve a new Googler's early CLs. This is about legibility transfer — making the codebase legible to someone who just joined.

Google's internal doc best practice for a module:
```
/module/
  README.md           → What is this, who owns it, how to get started
  docs/
    design.md         → Why it exists, what was considered and rejected
    api.md            → Public API reference
    runbook.md        → How to debug it when something breaks
    onboarding.md     → How to make your first contribution in < 1 day
```

### The Format of Good Internal API Documentation

At **Stripe**, documentation quality affects engineer promotions. They have writing classes for engineers. Their internal API docs follow a strict format (visible in their public docs but also mirrored internally):

- **What it does**: One sentence. What problem does this solve.
- **When to use it** vs. **when not to use it**: Explicit anti-use-cases prevent misuse.
- **Parameters table**: Not just name and type — includes what happens if the field is omitted, what default applies, what validation runs.
- **Response schema**: Every field, with the same level of detail as the request parameters.
- **Error table**: Every error code this endpoint can return, what it means, whether it's retryable.
- **Code examples**: In multiple languages, showing the full happy path and at least one error path.
- **Changelog**: When this endpoint changed, what changed, and (critically) what *didn't* change.

At **Twilio**, guides are structured around *developer goals* rather than API resources. Instead of "POST /Messages", the documentation says "Send your first SMS." This is the key distinction: **good internal docs are organized around what a new consumer is trying to accomplish, not around how the service is implemented**.

### The "Paved Road" / Golden Path Concept

Netflix coined "Paved Road." Spotify calls it "Golden Path." Google calls them "Engineering Practices." The mechanism is the same: **make the correct way the path of least resistance**.

A paved road is an opinionated, end-to-end workflow that guides a developer through a common task (deploy a new service, add a feature, write a test) with:
- A step-by-step tutorial
- Pre-configured templates that bake in best practices
- A portal (Netflix: internal tooling; Spotify: Backstage) where the template is one click away

The paved road creates **implicit contracts across teams who don't talk to each other**. If every team bootstraps new services from the same template, they all get the same logging format, the same health check endpoint, the same error schema. Teams consuming those services can write generic observability tooling against the standard without knowing which team owns which service.

Netflix's Wall-E platform is the canonical example: when building a new service, developers don't read a checklist of security requirements — Wall-E generates a service scaffold that has those requirements baked in. The checklist becomes the default.

### How Stripe's API Design Philosophy Creates Internal Legibility

Stripe's internal legibility comes from **radical consistency**. Because every object has the same structure (prefixed ID, `created` timestamp, `metadata` escape hatch, paginated lists with cursor-based pagination, standard error format), an engineer joining the payments team can immediately read code written by the fraud team. The contract format is itself the legibility mechanism.

The most underrated Stripe internal practice: **"documentation quality is in the career ladder."** This means documentation rot is a performance problem, not just a technical debt item. Engineers are evaluated on whether the APIs they own are well-documented and usable.

---

## Section 3: The Hidden Test Problem — How Companies Prevent Gaming

### Do Real Companies Use "Hidden Test Suites"?

Yes — in specific contexts. The clearest analog is **Google's TAP (Test Automation Platform) presubmit system**:

When you submit a CL (change list) in Google's monorepo, TAP automatically identifies *all downstream packages* that depend on your changed code and runs *their* tests against your change. The CL author never configured these downstream tests — they were written by other teams against their own services. In effect, every other team's test suite is a "hidden test" for your change. If the payments team changes a utility library, the fraud team's tests run against the new library without the payments team knowing what those tests check.

**Consumer-Driven Contract Testing (CDCT) via Pact** formalizes this pattern:
- The **consumer** writes tests expressing what it expects from the provider (request shape, response shape, error conditions)
- These tests generate a "pact" (a contract artifact) that is stored in a central Pact Broker
- The **provider's CI pipeline** automatically pulls all consumer pacts and runs the provider code against them
- The provider team cannot merge a change that breaks any consumer's pact — and they cannot see the consumer's implementation, only the contract expectations

This is structurally identical to your hidden test model: the implementer (provider) is tested against expectations written by parties who will use the output, not by the implementer itself.

### What Is Hermetic Testing and How Does It Enforce Behavioral Contracts

**Hermetic tests** (described extensively in Google's SWE Book) are tests that:
- Spin up their own private dependencies (database, mock API server, message queue)
- Never connect to shared infrastructure or production systems
- Are fully self-contained and produce identical results regardless of who runs them or when

The behavioral contract enforcement comes from what hermetic tests *cannot* rely on: they cannot use implementation details of the provider, because they never touch the provider's internals — only its interface. A hermetic test that calls `POST /v1/payment` can only assert on what comes back over the wire. It cannot assert on database state, internal queue messages, or private method calls.

This distinction matters for your workflow: hermetic tests are what GLM-5.1 (your hidden test writer) should be producing. If a hidden test reaches into implementation internals (checks that a specific function was called, inspects private variables), it is *not* hermetically testing the contract — it's testing the implementation. Contract-enforcing tests only observe the public surface.

### How Companies Prevent "Teaching to the Test"

Google's answer is two-pronged:
1. **Separate authorship of spec and implementation**: The person writing the test should not be the person writing the implementation. Your workflow already does this.
2. **Behavioral intent testing**: Google's testing culture explicitly discourages testing implementation details. The SWE Book states: "test behaviors, not methods." A test that checks `user.save()` was called is testing implementation. A test that checks "after calling `createUser`, the user can subsequently be retrieved" is testing behavior.

The "teaching to the test" failure mode in practice: if an implementer knows that the test checks `response.status === 200`, they can hardcode `return { status: 200 }` and pass. The defense is writing tests that verify a chain of causal behaviors:
- Create a resource → retrieve it → verify fields → modify it → verify modification → delete it → verify gone
This chain is much harder to game than a single-point assertion.

### What Consumer-Driven Contract Testing Is and How It Relates to Your Workflow

In CDCT (Pact model):
1. The **consumer** writes a test against a mock provider that records what requests were sent and what responses were expected
2. That recording becomes a **pact file** (a JSON contract)
3. The **provider's CI** replays those recorded interactions against the real provider and verifies the responses match

The key property: **the provider never sees the consumer's application code, only the recorded expectations**. This is your hidden test model, formalized. Your GLM-5.1 is the "consumer" writing expectations. Your Codex is the "provider" that must satisfy them. The terminal/CI is the Pact Broker's verification step.

The most important gap in the CDCT model (and potentially in your workflow): CDCT only checks that the *interface contract* is satisfied — not that the business logic is correct. A provider can return a well-formed response that is semantically wrong. This is why Google's hidden test model layers behavioral chain tests on top of contract tests.

---

## Section 4: The Failure Summarizer Problem — Information Hiding in Debugging

### How Real Oncall/Support Workflows Solve "Give Enough Info to Fix Without Exposing Internals"

The industry pattern here is **structured error responses** combined with **runbook-driven oncall**. The mechanism:

1. **Structured error codes** (not stack traces): The service returns a machine-readable error code (`QUOTA_EXCEEDED`, `INVALID_PAYMENT_METHOD`, `DOWNSTREAM_UNAVAILABLE`) plus a human-readable message. The message explains what the caller did wrong. It does not contain a stack trace, internal service name, or implementation details.

2. **Runbooks**: When a service returns `DOWNSTREAM_UNAVAILABLE`, the observability platform links the on-call engineer to a runbook that explains: what this error means from the caller's perspective, what SLAs apply, and what the caller-side mitigation is. The runbook does not expose the implementation of the downstream.

3. **Error translation layers**: Services that aggregate calls to multiple downstream services translate downstream errors before surfacing them to callers. A `DatabaseConnectionError` from the data layer becomes a `TemporaryServiceError` at the API boundary. The consumer sees a behavioral description, not an implementation artifact.

This is precisely what your Kimi/GLM failure summarizer does. The formalized version of this pattern is called **error taxonomy**: every error a service can produce is classified by (a) who is at fault (caller, service, dependency), (b) whether it's retryable, and (c) what the caller-side remediation is.

### The "Blast Radius" Discipline

At Amazon, "blast radius" is a first-class design concept. The Bezos API mandate (all services expose APIs, no direct database access, no internal implementation sharing) was explicitly justified as **minimizing blast radius**: if the pricing service fails, it should not automatically take down the checkout system.

Blast radius discipline in practice means:
- **Defining team boundaries as blast radius boundaries**: a team owns exactly the services it can fix when they break. If team A owns service X, and service X's failure can trigger service Y's failure, then team A must either own Y or explicitly design against that cascade.
- **Information hiding as blast radius control**: a team that cannot see service B's implementation cannot accidentally write code that depends on its implementation details. Hiding implementation is not just about encapsulation — it's about limiting the surface area that can cause cascading failures.
- **Service interface as the only supported blast radius**: the explicit contract is the only thing a consuming team is allowed to depend on. If something breaks outside the contract, it's the consumer's bug, not the provider's.

### How Amazon Separates "You Can Call This API" from "You Can Know How It's Implemented"

Amazon's answer is organizational + technical:
- **Organizationally**: the team owning a service is the only team that runs it. "You build it, you run it" means there's no cross-team visibility into implementation — the team that runs it also debugs it. Other teams only interact through the API.
- **Technically**: network-level access control (IAM policies, VPC boundaries) ensures that even if you wanted to access the database directly, you cannot. The API is not just the preferred path — it's the *only* path.

The practical consequence: Amazon teams document their services to the level that allows other teams to *use* them without needing to understand them. The operational runbook (how to fix the service when it breaks) is owned by the service team and not shared. The integration runbook (what to do as a consumer when the service fails) is shared with all consumers.

---

## Section 5: The Repo Librarian's Limits — When Docs Lie

### Most Common Failure Modes of Internal API Documentation

Based on documented industry experience, ranked by frequency:

1. **Design doc rot**: Design documents describe the *proposed* architecture during review. After implementation, nobody updates them. Future engineers read the design doc and implement against it, reproducing bugs or architecture decisions that were already rejected during implementation.

2. **Refactor-without-doc**: An implementation is refactored (endpoint renamed, field restructured, error code changed) but the documentation PR is omitted because "it's just a refactor." The contract now diverges from the implementation silently.

3. **The optimistic doc**: Documentation describes the intended behavior, not the actual behavior. "The API will return results sorted by creation time" — but the implementation sorts by an internal ID that happens to be roughly chronological. Tests pass because the test data happens to be inserted in creation-time order. A consumer sorts by `created_at` and gets different results; the doc says they shouldn't.

4. **The aspirational field**: A field is documented as "will be populated in a future release" and stays in that state for two years. Consumers who read the docs try to use the field and get null.

5. **Version divergence**: Documentation for v1 and v2 of an API coexist but the v1 docs are never updated when v1 receives bugfixes. v1 consumers read stale docs.

### How Google, Meta, and Amazon Enforce Documentation Currency

**Google's model (docs-as-code)**:
- Documentation files (`README.md`, `docs/api.md`) live in the same repository as the code
- A CL (change) touching an API file must also touch the documentation file, or a reviewer can (and should) reject it with "docs not updated"
- The OWNERS file for a directory includes documentation owners who review changes for documentation impact
- Automated tooling checks for documentation coverage (functions without docstrings, exported symbols without comments)

The specific cultural enforcement at Google: the SWE Book states that "a code review should ensure code health," and documentation is part of code health. Reviewers are expected to flag undocumented changes.

**The "docs-as-code" workflow** (pioneered by Google internally, now widespread):
- Documentation lives in the same repo as the code
- Documentation changes go through the same review process as code changes
- CI checks documentation links, formatting, and schema validity
- The review checklist includes: "Does this change require a documentation update?"

The modern tool stack: `vale` for style enforcement, `oasdiff` for OpenAPI breaking-change detection, PR hooks that scan commit diffs against linked documentation.

### The Concept of Living Documentation

**Living documentation** is documentation that is generated or verified from actual running code or tests — not written by hand and left to rot.

The strongest form: **documentation generated from tests**. If a test says `expect(createUser({name: "Alice"})).toEqual({id: "usr_xxx", name: "Alice", created: Date})`, a doc generator can produce "createUser accepts a name field and returns an object with id, name, and created." The test is the authoritative source; the documentation is a rendering of it.

The intermediate form: **OpenAPI specs generated from code** (via annotations or reflection), which are then used to generate docs, mock servers, and SDK stubs. Changes to the implementation automatically propagate to the spec, which propagates to the docs.

Your workflow's rule ("if code and docs disagree, code wins and docs must be corrected") is exactly right and matches the industry best practice. The gap is enforcement: you need the repo librarian (Qwen) to run a diff between the documented API surface and the actual code on every cycle, not just when the librarian is invoked manually.

### How Palantir and Stripe Make API Versioning Visible Across Internal Consumers

**Stripe**: Every API consumer is pinned to a specific API version via the `Stripe-Version` header (or SDK major version). When Stripe introduces a breaking change, they scan all internal consumers to determine who is on which version, notify those teams directly, and provide a migration guide with a deadline. The breaking change cannot ship until either all consumers have migrated or have been explicitly given an extension.

**Stripe's internal governance board** reviews every change with potential public-facing impact. The board has representatives from across the engineering organization. Any engineer can propose an API change; the governance board decides whether it requires a version bump.

The analogous practice for your workflow: your repo librarian should maintain a **consumer registry** — a list of every module that depends on every public API, with the version it's pinned to. When an API changes, the registry identifies the blast radius before the change ships.

---

## Section 6: The Stop Rules Problem — When Does an Agent/Team Stop and Ask?

### How Real Companies Calibrate "Stop and Ask vs. Proceed"

The most rigorous framework is Google's **CL (change list) scope discipline**. The rule: a CL should do exactly one thing. If you are implementing a feature and discover a bug, you fix the bug in a *separate* CL. This is a stop rule: if your implementation task requires changes outside your defined scope, you stop, create a new task, and get it reviewed separately.

At Google, the specific escalation path for a blocked CL is documented in the engineering practices guide:
1. The developer and reviewer try to reach consensus
2. If they can't, a face-to-face meeting (record the results in the CL comments)
3. If still unresolved: escalate to a broader team discussion, then to a Technical Lead, then to the code maintainer (OWNERS file), then to the Eng Manager
4. The rule: "Don't let a CL sit around because the author and reviewer can't reach agreement" — someone must make a decision

This maps to your stop rules: the implementer (Codex) should have explicit escalation paths, not just "stop if uncertain."

### What a "Definition of Done" Looks Like for High-Risk Changes

For payments, security, or multi-service state changes at large companies, the definition of done is a **multi-gate checklist**, not a binary. Examples of explicit gates:

**Google's presubmit gates** (all must pass before a CL can merge):
- All tests pass (including downstream consumer tests)
- Code coverage does not decrease
- Linting and style checks pass
- At least one LGTM from an OWNER
- For security-sensitive code: a security review approval (separate from the functional LGTM)
- For API changes: API governance review approval

**Amazon's Launch Checklist** approach (inferred from public "Working Backwards" documentation):
- Pre-mortem: "What could go wrong?" written as if the launch already failed
- Rollback plan: explicit, tested, with < 30 minutes estimated time to rollback
- Monitoring: dashboards exist, alarms are set, on-call knows about the launch
- Blast radius analysis: who is affected if this fails, what is the fallback
- Security review: passed, with specific sign-off from a security engineer
- Load testing: evidence that the service can handle expected traffic with margin

**Stripe's API review**: Every change that touches the public API surface must pass the governance board review. This is not a rubber stamp — the board has rejected and substantially redesigned proposed APIs. The review asks: is this consistent with existing patterns? Is this the right abstraction? Could this be done with an existing API instead?

### Checklist-Driven Development for High-Risk Changes

The aviation analogy is instructive: pilots use checklists not because they don't know the procedure, but because checklists prevent cognitive shortcuts under pressure. The pre-flight checklist is designed to be used every single time, even by experienced pilots, precisely because familiarity is when errors creep in.

The engineering equivalent is the **pre-launch checklist** (used by Amazon, Google, and many others for high-risk releases). A checklist item is only complete when *evidence* is recorded — not when the engineer believes it's done. "Load tested at 2x expected traffic" requires a test report, not a checkbox.

### Two-Pizza Team Scope Discipline

The real value of the two-pizza team model is not the size — it's the **single-threaded ownership** principle. Each team has exactly one mission, and they own exactly the scope required to accomplish it. This means:
- An agent's scope should be bounded exactly by the surface area it owns
- When a task requires work outside that scope, it's a signal that the task needs to be split or that a different agent should handle the out-of-scope portion
- Amazon's fitness function: each team must define a quantitative measure of whether it succeeded. This forces scope clarity — if you can't measure it, you haven't defined the scope clearly enough

For your workflow: Codex's scope should be bounded by a **surface area map** provided by the repo librarian. If the implementation requires touching files outside the mapped surface area, that is an explicit stop rule — the implementer cannot proceed without founder approval.

---

## Section 7: The Adversarial Reviewer Problem — Useful Critique vs. Noise

### How Google's Critique, Meta's Phabricator, and Stripe Produce Useful Reviews

**Google's review standard** is documented publicly and has one governing principle: *"A reviewer should generally approve a change once it definitely improves the overall code health of the codebase, even if the CL isn't perfect."* This prevents perfectionism paralysis. The review is not a test the code must ace — it's a minimum bar: does this improve things?

The Google review has two explicit dimensions:
1. **LGTM (Looks Good To Me)**: Correctness and comprehension — does the code do what it claims to do? Would a future engineer understand it?
2. **Readability approval**: Separate from LGTM, given by a certified readability reviewer who verifies the code follows language-level style conventions. These are separate roles and can be held by separate people.

The separation matters: a domain expert can give LGTM without being a readability approver. A readability approver can flag style issues without having domain context. You don't need one person who is expert at everything — you need the right person for each dimension.

**Google's comment norms**: Comments are categorized by severity. A comment prefixed `Nit:` is a minor style issue that the author can address or ignore without justification. A comment without prefix is expected to be addressed. A comment that blocks submission must explain *why* it blocks. This prevents reviewers from using nitpicks to block legitimate changes.

**Meta/Phabricator**: Phabricator is Meta's central code review tool. Their review culture is similar to Google's: small CLs, fast turnaround. The key Meta-specific practice is **automated linting and static analysis runs before human review** — reviewers see a pre-vetted diff where all formatting and obvious style issues are already flagged. Human reviewers focus on logic and design.

**Research finding**: A study of 150 developers (Braz et al.) found that "simply asking reviewers to focus on security during the code review increases eight times the probability of vulnerability detection." Having a security checklist added no significant benefit beyond the explicit mental direction. The implication: **the adversarial reviewer's output quality is primarily driven by their mental framing, not by checklists**. Your Kimi must be prompted with an explicit adversarial mindset — "find what is wrong" — not just "review this."

### The Difference Between Liveness and Safety Review

This is not standard industry terminology, but the underlying distinction is real:

**Liveness review** (does this feature work?): Reviews correctness — does the implementation satisfy the spec? Does it handle edge cases? Do all paths return expected results? This is the "happy path" audit.

**Safety review** (can this feature cause harm?): Reviews failure modes — what happens when a dependency is unavailable? What happens under unexpected input? What happens when this is run concurrently? Can this cause data loss, security exposure, or financial loss? This is an adversarial audit.

At Google and Stripe, these are handled by **different reviewers in different passes**:
- The primary reviewer does liveness review
- A security engineer does safety review for security-sensitive changes (authentication, payments, user data)
- An SRE does reliability review for changes to high-traffic or high-criticality services

The failure mode of combining them: a single reviewer focuses on the part they understand best and mentally skips the other. Safety issues are consistently more underweighted because the default mental frame is "does this work?" not "how does this fail?"

### What a Security Review Can Verify Without Seeing Internals

This is the correct question — and the answer is: more than you'd think.

A blackbox security review can verify:
- **Input validation**: Does the API reject invalid inputs correctly? (fuzz the inputs)
- **Authentication and authorization**: Can unauthenticated callers reach protected resources? Can caller A access caller B's data?
- **Error information disclosure**: Do error messages leak internal state (stack traces, internal paths, database schemas)?
- **Rate limiting and quota**: Can a caller exhaust resources by hammering the API?
- **Idempotency**: Does replaying a request produce the right outcome?
- **OWASP Top 10**: SQL injection, XSS, CSRF, and most other common vulnerabilities are detectable through the interface, not the implementation

Google's security review process for internal services uses exactly this approach: the security reviewer has API access and writes tests against the API surface. They do not need source code access.

---

## Section 8: Synthesis — What to Actually Change in Your Workflow

### The 3-5 Most Important Principles You're Missing or Underspecified

**1. You have no consumer registry → blast radius is invisible**

Your workflow has great production of code but no artifact that answers: "If the `/api/v1/mark-attempt` endpoint changes its response schema, which other modules break?" Real-company blackbox engineering has this as a first-class artifact maintained by the platform team (or in your case, the repo librarian). Without it, every API change is flying blind.

**2. You have spec + hidden tests, but no behavioral chain testing rule**

Your hidden test model is sound. But there's no rule ensuring that tests are behavioral (test a causal chain of actions) rather than point assertions (test one return value). A hidden test suite full of single-assertion tests is gameable. The missing rule is: *every hidden test must verify at least two causally-linked observable behaviors* (e.g., create a resource → retrieve it and verify the data; not just "creation returns 201").

**3. Your stop rules are condition-based but not scope-bound**

Codex knows to escalate if it's uncertain or if tests fail 3 times. But it has no explicit rule for when a task requires changes *outside its scope*. In Google's model, touching code outside your assigned scope is itself a stop condition — you create a separate task, not a sprawling PR. Your implementer needs a **surface area contract**: a precise list of files and modules it is allowed to touch. Any required change outside that list is an automatic escalation.

**4. Your repo librarian has no freshness enforcement mechanism**

You have a rule that "code wins over docs if they disagree." But there's no automated process that *detects* the disagreement. In the industry, this is solved by docs-as-code + automated drift detection (PR hooks that flag documentation files as stale when associated code files change). Without this, the rule is aspirational.

**5. You have no explicit liveness/safety split in your review step**

Kimi is your adversarial reviewer. But adversarial reviewing liveness (does it work?) and adversarial reviewing safety (how does it fail?) require different mental frames and different checklists. Currently Kimi does both simultaneously. The industry answer is to separate these into two passes: a correctness pass and a failure-mode pass.

### The Single Most Important Thing to Steal from Google's Monorepo

**Bazel visibility rules — implemented as a module map with explicit surface area.**

Google's most powerful contract enforcement mechanism is not documentation or tests — it's that you physically cannot import something you're not allowed to import. The build fails.

For your workflow, the analog is: the **repo librarian's output must include an explicit "import allowlist"** for each module — what it is allowed to read from, what it is allowed to write to, what APIs it is allowed to call. When Codex generates an implementation that violates this (imports an internal that it shouldn't, calls an API it shouldn't), the failure summarizer should detect it and flag it as a scope violation, not just a test failure.

This one change — making the surface area contract machine-checkable — would make your workflow far more robust than adding more review steps.

---

## Section 9: What to Update in Your Workflow (Concrete Additions)

### New Artifact: Module Surface Area Contract (MSAC)

**Created by**: Claude Opus (planner/architect)  
**Used by**: Codex (implementer), Kimi (reviewer), GLM (test writer)  
**Format**: YAML or structured Markdown

Fields:
```yaml
module_id: payments_service_v1
owner: founder
public_surface:
  endpoints:
    - method: POST
      path: /api/v1/payment-intent
      request_schema: PaymentIntentCreate
      response_schema: PaymentIntentResponse
      error_codes: [INVALID_AMOUNT, INVALID_CURRENCY, USER_NOT_FOUND]
      idempotency: key-based
      stability: stable  # stable | beta | experimental
  events_emitted:
    - payment.intent.created
    - payment.intent.failed
allowed_dependencies:
  reads_from: [user_service.get_user_by_id, scoring_service.get_score]
  writes_to: [payments_db.intents, event_bus.payment_events]
  explicitly_forbidden: [scoring_service.internal_model, user_service.auth_db]
test_behavioral_chains:
  - name: create-then-retrieve
    steps: [create payment intent, retrieve by ID, verify fields match]
  - name: idempotency
    steps: [create with key X, create again with key X, verify same object returned]
codex_scope:
  allowed_files:
    - src/payments/**
    - tests/payments/**
  forbidden_files:
    - src/users/**
    - src/scoring/**
```

**Stop rule addition for Codex**: If implementing a task requires creating or modifying a file not in `codex_scope.allowed_files`, Codex must stop, produce a scope exception report, and escalate to founder before proceeding.

### New Artifact: Behavioral Test Specification (BTS)

**Created by**: Claude Opus (planner), **Executed by**: GLM (hidden test writer)  
**Purpose**: Ensures hidden tests are behavioral chains, not point assertions

Fields:
```yaml
test_suite_id: payments_v1_behavioral
requires_behavioral_chains: true
chains:
  - id: chain_create_retrieve
    given: valid user exists with sufficient balance
    steps:
      - action: POST /api/v1/payment-intent with valid params
        observable: response status 200, response contains intent_id
      - action: GET /api/v1/payment-intent/{intent_id}
        observable: returned object matches creation params
      - action: attempt duplicate POST with same idempotency key
        observable: identical intent_id returned, no new record created
  - id: chain_failure_modes
    given: user with insufficient balance
    steps:
      - action: POST /api/v1/payment-intent for amount exceeding balance
        observable: status 422, error code INSUFFICIENT_FUNDS, error is retryable=false
      - action: POST /api/v1/payment-intent with invalid currency
        observable: status 400, error code INVALID_CURRENCY, message contains "supported currencies"
behavioral_chain_minimum: 2  # Each test must verify >= 2 causally linked observables
implementation_detail_forbidden: true  # No assertions on internal state, queue messages, DB rows
```

### New Artifact: Failure Taxonomy Document (FTD)

**Created by**: Claude Opus  
**Used by**: Kimi (failure summarizer) to translate raw failures  
**Format**: Structured Markdown or JSON

Fields:
```yaml
module_id: payments_service_v1
error_taxonomy:
  INVALID_AMOUNT:
    caller_fault: true
    retryable: false
    behavioral_description: "The amount field was outside the permitted range"
    what_NOT_to_leak: [database constraint name, internal validation function name]
  DOWNSTREAM_UNAVAILABLE:
    caller_fault: false
    retryable: true
    behavioral_description: "A required downstream service is temporarily unavailable"
    what_NOT_to_leak: [which downstream service, internal circuit breaker state]
translation_rule: "Convert all error descriptions to caller-perspective behavioral descriptions. Never include: stack traces, internal service names, database errors, file paths, or implementation function names."
```

This gives Kimi a structured template for failure translation rather than free-form summarization.

### New Artifact: Consumer Registry (CR)

**Maintained by**: Qwen (repo librarian), **Updated by**: Qwen after every implementation cycle  
**Purpose**: Make blast radius visible before changes

Fields:
```yaml
registry:
  payments_service.POST_payment_intent:
    consumers:
      - module: checkout_flow
        pinned_version: v1.2
        fields_used: [intent_id, status, amount, currency]
        critical: true
      - module: admin_dashboard
        pinned_version: v1.1
        fields_used: [intent_id, status]
        critical: false
  scoring_service.get_score:
    consumers:
      - module: payments_service
        pinned_version: v2.0
        fields_used: [score, score_band]
        critical: true
```

When Claude Opus designs a change to any listed API, it must query the consumer registry and include "blast radius" in the spec: a list of every consumer that will be affected by the change and what they depend on.

### Updated Repo Librarian Output: The Module Map (Qwen)

Qwen's current output should be augmented with:
- **API version pinning**: For each module, what version of each dependency is it pinned to
- **Last verified**: The date and commit at which the map was last verified against actual code
- **Drift flag**: Any API where the documented interface diverges from the current code (detected by static analysis)
- **Consumer registry** (above)
- **Golden path pointers**: For each common task (add an endpoint, add a model field, add a test), a pointer to the canonical example in the codebase

### Review Step Split: Liveness Pass vs. Safety Pass (Kimi)

Current: Kimi does one adversarial review.  
Proposed: Two sequential passes with different mental frames.

**Pass 1 — Liveness Review**: Does this implementation satisfy the spec?
- Does every endpoint described in the spec exist and behave as specified?
- Are all error codes described in the error taxonomy returned correctly?
- Do all behavioral chains in the BTS pass?
- Are there behavioral chains in the BTS that Codex *doesn't* cover?

**Pass 2 — Safety Review**: How does this fail, and what harm does failure cause?
- What happens if a dependency is unavailable?
- What happens under unexpected input (null, empty, oversized, malformed)?
- What happens if this is called concurrently?
- Does any error message leak implementation details (violating the FTD)?
- Does the implementation access any forbidden dependencies (violating the MSAC)?
- Is any state mutation non-idempotent when it should be idempotent?

Kimi must complete Pass 1 before starting Pass 2. The two passes must be reported as separate documents. If Pass 1 has critical failures, Pass 2 is skipped (there is no point auditing failure modes of broken code).

### Updated Stop Rules for Codex

Add the following explicit stop conditions:
1. **Scope violation**: Required change is outside `codex_scope.allowed_files` → produce scope exception report, stop, escalate
2. **Forbidden dependency**: Implementation requires accessing a module listed in `allowed_dependencies.explicitly_forbidden` → stop, escalate  
3. **Contract ambiguity**: The spec is self-contradictory or silent on a required behavior → produce ambiguity report listing the specific gaps, stop, escalate
4. **Behavioral chain unimplementable**: A behavioral chain in the BTS requires behavior that contradicts the spec → stop, escalate (do not resolve the contradiction silently)
5. **Test failure exceeds retry limit**: After 3 implementation cycles, the same behavioral chain still fails → produce a root cause hypothesis document and escalate

---

## Section 10: Contradictions with Known Best Practice

### Contradiction 1: Codex Implements From Public Spec Only — Correct, But Underspecified

**Your practice**: Codex never sees hidden tests, only the public spec.  
**Industry practice**: Correct. Google's approach (separate spec/implementation/test authorship) mirrors this.  
**The gap**: Google also requires that the *spec* be formally reviewed and locked before implementation begins. If the spec is ambiguous, the implementer should resolve ambiguity *before* writing code, not during. Your workflow should have a "spec freeze" step where Kimi reviews the spec for ambiguity before Codex receives it. Ambiguity in the spec is not Codex's problem to solve — it's a planning failure.

### Contradiction 2: Single Adversarial Reviewer Handles Both Correctness and Security

**Your practice**: Kimi does adversarial review.  
**Industry practice**: Google, Meta, and Stripe separate these into different reviewer roles or passes.  
**Why this matters**: The adversarial mindset for correctness ("does this work in all cases?") and the adversarial mindset for security ("how can this be abused?") are genuinely different frames. Research shows that security vulnerability detection is dramatically increased when reviewers are explicitly told to focus on security. A single review pass cannot sustain both frames simultaneously — one will dominate. The proposed liveness/safety split resolves this.

### Contradiction 3: No Explicit API Versioning Discipline

**Your practice**: No explicit versioning documented.  
**Industry practice**: Every public API surface has a stability class (stable/beta/experimental) and a change policy (how much notice before a breaking change, what constitutes a breaking change).  
**Why this matters**: For Bujhchi, you are building for real students and teachers. If you change the response schema of an API that your frontend depends on without a versioning discipline, you will break your own product silently. The MSAC proposed above includes stability classes. Treat your own frontend as a "consumer" of your backend APIs and write a consumer registry entry for it.

### Contradiction 4: Failure Summarizer Has No Structured Output Format

**Your practice**: Kimi/GLM converts test failures into behavioral descriptions before passing to Codex.  
**Industry practice**: Error translation layers have structured outputs (error taxonomy, caller-perspective descriptions). Free-form prose failure descriptions can accidentally leak structure — "The test for the `internal_calculate_score` function failed" reveals the internal function name.  
**The fix**: Use the Failure Taxonomy Document (above) to constrain what the failure summarizer is allowed to say. The FTD's `what_NOT_to_leak` field should be machine-enforced: Kimi's failure summary must be checked against a blocklist of prohibited terms before being passed to Codex.

### Contradiction 5: Repo Librarian Is Invoked, Not Continuous

**Your practice**: Qwen maintains AI-readable module maps (presumably updated when invoked).  
**Industry practice**: Documentation drift detection is automated and runs on every commit. The "last verified" timestamp on any documentation artifact is automatically updated when the associated code changes; if the doc is not updated in the same commit, a CI check flags it.  
**Why this matters**: If Qwen's map is invoked only at planning time and not updated after each implementation cycle, it will be stale by the third feature. For Bujhchi's July 2026 launch, you will likely run 20-50 implementation cycles. Qwen must run a drift check as a post-implementation step in every cycle, not just when called.

---

## Closing Note: The Single Most Impactful Upgrade

If you implement only one thing from this report, implement the **Module Surface Area Contract (MSAC)**.

It solves multiple problems simultaneously:
- Gives Codex explicit scope bounds (stop rules become unambiguous)
- Gives Kimi a checklist for scope violation detection
- Gives GLM precise surface area to write behavioral chain tests against
- Gives Qwen a structured format to maintain and drift-check
- Gives you (founder) a single document to review when a change is proposed

Every other artifact in this report flows from the MSAC. Build it first.

---

*End of Research Report*  
*This document should be treated as a living artifact. Update the "what to update" sections in 999.Workflow.md based on this research, then archive this document as a decision record.*

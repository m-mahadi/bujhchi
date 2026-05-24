# Block 02 - First Grading Call Mini-spec

## Scope

Prove that Bujhchi can grade one handwritten answer image from the terminal against one question excerpt and one mark scheme excerpt.

This is a research block. It is not the production grading adapter, prompt registry, retry system, or evaluation harness.

## Initial Model Choice

Target model:

- `gemini-3.1-flash-lite-preview` through Vertex AI, project `bujhchi`, location `us-central1`.

Executable fallback for this machine:

- `gemini-2.5-flash-lite`, because the current Vertex endpoint returns `404 NOT_FOUND` for the Gemini 3.x model IDs tested in this block.

## Inputs

- Question excerpt: Cambridge IGCSE Geography 0460 Paper 4, question `1(b)(i)`.
- Mark scheme excerpt: reliability suggestions for measuring river width.
- Correct answer image: `reference/fixtures/block-02/answer-correct-handwritten.jpg`.
- Wrong answer image: `reference/fixtures/block-02/answer-wrong-handwritten.jpg`.

The answer sheet background was generated with the built-in image generation tool, then exact answer text was overlaid locally for repeatable grading inputs.

## Script Behavior

`scripts/grade-once.ts`:

- loads local environment values from `.env` and `.env.local` if present;
- authenticates to Vertex AI through `VERTEX_API_KEY`, `VERTEX_ACCESS_TOKEN`, or Google ADC;
- sends the question text, mark scheme text, and answer image to Gemini;
- falls back from the target model to the configured fallback model for unavailable or transient provider failures;
- times out provider requests after `30s` by default;
- prints a `GradeResult`-shaped JSON object to stdout;
- supports `--case correct`, `--case wrong`, `--case both`, and the equivalent `--case=...` form.

## Acceptance Checks

- `npx ts-node scripts/grade-once.ts --case correct` returns `marks_awarded: 2`.
- `npx ts-node scripts/grade-once.ts --case wrong` returns `marks_awarded: 0`.
- Both outputs conform to the Block 01 `GradeResult` shape.
- Both calls complete in less than 30 seconds.

## Risks / Non-goals

- Gemini 3.1 Flash-Lite access is not confirmed for this project/location yet.
- The generated answer fixture is readable but not a substitute for real student handwriting.
- The answer image is trusted input in this smoke test; production grading still needs prompt-injection controls around student uploads.
- This does not measure broad grading quality.
- This does not implement OCR, batching, retries, queueing, or production storage.

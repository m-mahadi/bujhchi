# Grading Model Decision

## Status

Accepted for Block 02 research.

## Decision

Use Vertex AI as the grading provider path.

Use `gemini-2.5-flash-lite` as the executable first-call model for the current repo because it is available in project `bujhchi` at location `us-central1` and successfully graded both Block 02 fixtures.

Keep `gemini-3.1-flash-lite-preview` as the target model to revisit once access/model ID support is confirmed for this project and endpoint.

The smoke-test script requests the target model first, then falls back to the configured fallback model when the target is unavailable or the provider returns a transient failure. Provider requests time out after `30s` by default. Recorded latency is end-to-end for the script call and includes auth plus the failed target-model probe before fallback.

## Why

The grading product needs multimodal input because students submit handwritten answer images. Gemini Flash-Lite is the right model family to test first because it is low-latency, low-cost, and supports text+image grading calls through Vertex AI.

Google's model docs list Gemini 3.1 Flash-Lite as a cost-efficient model for high-volume, low-latency use cases, and Google's announcement says 3.1 Flash-Lite is available through Vertex AI with low per-token pricing. The current project endpoint, however, returned `404 NOT_FOUND` for `gemini-3.1-flash-lite-preview`, `gemini-3.1-flash-lite`, and `gemini-3-flash-preview`, so Block 02 uses the working `gemini-2.5-flash-lite` fallback.

Sources:

- https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/google-models
- https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-3-1-flash-lite/
- https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing

## Test Inputs

Question:

- Cambridge IGCSE Geography 0460 Paper 4, question `1(b)(i)`.
- Prompt asks for two ways students could make river-width measurement results reliable.

Mark scheme:

- repeat measurements and take an average;
- another student/pair checks the measurement;
- keep tape taut/stretched out/tight/flexed;
- keep tape at right angles/straight across the river.

Answer images:

- `reference/fixtures/block-02/answer-correct-handwritten.jpg`
- `reference/fixtures/block-02/answer-wrong-handwritten.jpg`

## Results

Correct fixture:

- Actual model: `gemini-2.5-flash-lite`
- Requested model: `gemini-3.1-flash-lite-preview`
- Marks: `2 / 2`
- Latency: about `9.1s`
- Usage: `2348` prompt tokens, `401` output tokens
- Estimated cost on Gemini 2.5 Flash-Lite pricing: about `$0.00040`

Wrong fixture:

- Actual model: `gemini-2.5-flash-lite`
- Requested model: `gemini-3.1-flash-lite-preview`
- Marks: `0 / 2`
- Latency: about `6.3s`
- Usage: `2348` prompt tokens, `359` output tokens
- Estimated cost on Gemini 2.5 Flash-Lite pricing: about `$0.00038`

Gemini 3.1 Flash-Lite pricing estimate for the same token shape would be about `$0.0012` per answer using Google's announced `$0.25 / 1M` input and `$1.50 / 1M` output pricing.

## Context Budget

Current one-answer call:

- one short question excerpt;
- one short mark scheme excerpt;
- one small JPEG answer image;
- about `2.7k` total tokens.

This is small enough for per-answer grading. Full-paper grading should not be sent as one call without a separate context design.

## Fallback Model

`gemini-2.5-flash-lite` remains the fallback until Gemini 3.1 Flash-Lite access is confirmed.

## Consequences

- Vertex ADC works locally on this machine.
- The terminal path can grade handwritten answer images end-to-end.
- The next serious grading work should test real phone photos and more ambiguous partial-credit answers.
- Before production, model access, pricing, prompt-injection handling, and reliability need a broader eval set.

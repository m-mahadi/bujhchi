# Block 06 Sonnet 4.6 Vertex Access Note

Date: 2026-05-26 Asia/Dhaka.

Goal: run Claude Sonnet 4.6 as a strong-reference grader through Vertex AI, not through Claude Code.

## Endpoint Shape Checked

Official Vertex/Anthropic request shape:

- Publisher: `anthropic`
- Model ID: `claude-sonnet-4-6`
- Method: `:rawPredict`
- Request body includes `anthropic_version: "vertex-2023-10-16"`

## Access Probes

All probes used project `bujhchi`, model `claude-sonnet-4-6`, and a tiny text-only prompt (`Return OK.`).

| Location | Endpoint type | Result |
|---|---|---|
| `global` | global | `429 RESOURCE_EXHAUSTED`: quota exceeded for `global_online_prediction_requests_per_base_model` with base model `anthropic-claude-sonnet-4-6`. |
| `us` | multi-region | `429 RESOURCE_EXHAUSTED`: quota exceeded for `us_multi_region_online_prediction_requests_per_base_model` with base model `anthropic-claude-sonnet-4-6`. |
| `us-east5` | regional | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |
| `us-central1` | regional | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |
| `europe-west1` | regional | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |

## Retry

Retried on 2026-05-26 Asia/Dhaka with an even smaller 16-token prompt (`Return exactly OK.`):

| Location | Result |
|---|---|
| `global` | `429 RESOURCE_EXHAUSTED`: quota exceeded for `global_online_prediction_requests_per_base_model` with base model `anthropic-claude-sonnet-4-6`. |
| `us` | `429 RESOURCE_EXHAUSTED`: quota exceeded for `us_multi_region_online_prediction_requests_per_base_model` with base model `anthropic-claude-sonnet-4-6`. |

## Documentation-Grounded Retest

Retested after checking the official Google/Anthropic docs:

- Google lists Claude Sonnet 4.6 as an available Vertex model.
- Anthropic documents the Vertex model ID as `claude-sonnet-4-6`.
- Google documents `rawPredict` and `streamRawPredict` with `anthropic_version: "vertex-2023-10-16"`.
- Google quota tables list Sonnet 4.6 supported locations as `us-east5`, `europe-west1`, `asia-southeast1`, and the `global` endpoint.

Tiny prompt used: `Say OK.` with `max_tokens: 8`.

| Model | Location | Method | Result |
|---|---|---|---|
| `claude-sonnet-4-6` | `global` | `rawPredict` | `429 RESOURCE_EXHAUSTED`: quota exceeded for base model `anthropic-claude-sonnet-4-6`. |
| `claude-sonnet-4-6` | `global` | `streamRawPredict` | `429 RESOURCE_EXHAUSTED`: same quota error. |
| `claude-sonnet-4-6` | `us-east5` | `rawPredict`/`streamRawPredict` | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |
| `claude-sonnet-4-6` | `europe-west1` | `rawPredict`/`streamRawPredict` | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |
| `claude-sonnet-4-6` | `asia-southeast1` | `rawPredict`/`streamRawPredict` | `404 NOT_FOUND`: publisher model not found or project lacks access in this location. |

Model Garden metadata check with `x-goog-user-project: bujhchi`:

| Model | Metadata result |
|---|---|
| `claude-sonnet-4-6` | `200 OK`; `requestAccess: true`; `openGenerationAiStudio: true`. |
| `claude-sonnet-4-5@20250929` | `200 OK`; `requestAccess: true`; `openGenerationAiStudio: true`. |
| `claude-sonnet-4@20250514` | `403`; not available through this project metadata call. |
| `claude-3-7-sonnet@20250219` | `403`; not available through this project metadata call. |
| `claude-3-5-sonnet-v2@20241022` | `403`; not available through this project metadata call. |

Older/current Sonnet smoke tests:

| Model | `global` prediction result |
|---|---|
| `claude-sonnet-4-6` | `429 RESOURCE_EXHAUSTED`. |
| `claude-sonnet-4-5@20250929` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-sonnet-4-5`. |
| `claude-sonnet-4@20250514` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-sonnet-4`. |
| `claude-3-7-sonnet@20250219` | `404 NOT_FOUND`. |
| `claude-3-5-sonnet-v2@20241022` | `404 NOT_FOUND`. |

## Opus Fallback Probe

Tiny prompt used: `Say OK.` with `max_tokens: 8`.

| Model | `global` prediction result | Regional result summary |
|---|---|---|
| `claude-opus-4-7` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-opus-4-7`. | `404 NOT_FOUND` in `us-east5`, `europe-west1`, and `asia-southeast1`. |
| `claude-opus-4-6` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-opus-4-6`. | `404 NOT_FOUND` in `us-east5`, `europe-west1`, and `asia-southeast1`. |
| `claude-opus-4-5@20251101` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-opus-4-5`. | `404 NOT_FOUND` in `us-east5`, `europe-west1`, and `asia-southeast1`. |
| `claude-opus-4-1@20250805` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-opus-4-1`. | `404 NOT_FOUND` in `us-east5`, `europe-west1`, and `asia-southeast1`. |
| `claude-opus-4@20250514` | `429 RESOURCE_EXHAUSTED` for base model `anthropic-claude-opus-4`. | `404 NOT_FOUND` in `us-east5`, `europe-west1`, and `asia-southeast1`. |

## Anthropic Vertex SDK Retest

Retested on 2026-05-26 Asia/Dhaka using the official Python SDK path from Anthropic's Vertex examples:

- Installed `anthropic[vertex]` into isolated scratch dependencies under `D:\bujhchi-worktrees\block06-prompt-refine\.tmp\anthropic-vertex-pydeps`.
- Used `from anthropic import AnthropicVertex`.
- Used `AnthropicVertex(region="global", project_id="bujhchi")`.
- Used model `claude-sonnet-4-6`.
- Tiny prompt: `Say exactly OK.`

Result:

```text
anthropic.RateLimitError: Error code: 429 - {'error': {'code': 429, 'message': 'Quota exceeded for aiplatform.googleapis.com/global_online_prediction_requests_per_base_model with base model: anthropic-claude-sonnet-4-6. Please submit a quota increase request. https://cloud.google.com/vertex-ai/docs/generative-ai/quotas-genai.', 'status': 'RESOURCE_EXHAUSTED'}}
```

Also retested the exact REST streaming shape against:

```text
https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/publishers/anthropic/models/claude-sonnet-4-6:streamRawPredict
```

Request body included `anthropic_version: "vertex-2023-10-16"`, `stream: true`, and the tiny prompt `Say exactly OK.`. The request used ADC-derived Google auth plus `x-goog-user-project: bujhchi`.

Result:

```json
{
  "status_code": 429,
  "body_prefix": "[{\"error\":{\"code\":429,\"message\":\"Quota exceeded for aiplatform.googleapis.com/global_online_prediction_requests_per_base_model with base model: anthropic-claude-sonnet-4-6. Please submit a quota increase request. https://cloud.google.com/vertex-ai/docs/generative-ai/quotas-genai.\",\"status\":\"RESOURCE_EXHAUSTED\"}}]"
}
```

## Outcome

Sonnet 4.6 is a valid Vertex Model Garden model ID and the request shape is correct. The `bujhchi` project cannot currently run even an 8-token Sonnet 4.6 prompt because `global` prediction quota for `anthropic-claude-sonnet-4-6` is exhausted or effectively zero, and documented regional endpoints return no-access/not-found responses. No Sonnet 4.6 grader report was produced through Vertex AI.

Opus models are also blocked for the same reason on `global`: the project currently has exhausted or effectively zero online prediction quota for the Anthropic Opus base models. No Opus grader report was produced through Vertex AI.

The earlier Claude Code attempt was intentionally abandoned and should not be treated as the requested Vertex Sonnet grader run.

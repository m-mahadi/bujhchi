# Grading Spike 01

A disposable local prototype for testing one question:

> Can Gemini grade real handwritten answers against a real exam question paper and mark scheme well enough to be useful for Bujhchi?

## Scope

This spike intentionally includes only:

- upload any question paper (`PDF`) once
- upload any mark scheme (`PDF`) once
- then grade one question at a time:
  - enter a question reference such as `2(a)` or `5`
  - upload however many handwritten answer images belong to that one question
  - receive a structured grading result plus raw JSON

This spike intentionally excludes:

- users
- authentication
- classes
- assignments
- databases
- queues
- storage architecture
- product UI polish

## Run locally

```bash
npm install
npm start
```

Then open:

```text
http://localhost:3000
```

## Environment

Copy `.env.example` to `.env` and set:

```text
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash
```

## What to test once sample answers are available

Use a spread of examples:

1. clearly correct answer
2. partially correct answer
3. wrong answer
4. messy-but-readable handwriting
5. one answer split across multiple images

The spike is successful only if the output is:

- mark-scheme-faithful
- useful to a student
- inspectable by a human
- honest when it is uncertain

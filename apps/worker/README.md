# apps/worker

Background worker for async platform work.

Owns:

- grading jobs;
- OCR and paper parsing jobs;
- retries and dead-letter handling;
- scheduled/deadline processing;
- notification fanout.

Must not own:

- React/UI code;
- browser/mobile transport behavior;
- product rules duplicated outside domain modules.

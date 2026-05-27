# packages/db

Supabase database ownership.

Owns:

- migrations;
- RLS tests;
- generated database types;
- seed fixtures;
- SQL/RPC documentation.

Must not own:

- provider SDK calls;
- React UI;
- product state rules that belong in domain modules.

## Local workflow

Block 07 standardizes on the repo-root pnpm commands:

- `pnpm db:start`
- `pnpm migrate`
- `pnpm db:types`
- `pnpm db:status`
- `pnpm db:stop`

Notes:

- `supabase/config.toml` lives at the repo root under `supabase/`.
- `supabase/migrations/` is intentionally empty in Block 07. Block 08 owns the first real product migrations.
- `pnpm migrate` applies pending local migrations with `supabase migration up --local`; it is not a destructive reset command.
- `src/types.ts` is a safe bootstrap export until `pnpm db:types` can overwrite it from a running local Supabase stack.
- `pnpm db:types` intentionally includes the `auth` schema in generated DB types for database-side work such as `auth.users`, even though `auth` is not part of the public PostgREST API schema list.

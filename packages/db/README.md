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

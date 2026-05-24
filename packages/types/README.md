# @bujhchi/types

Shared compile-time TypeScript types for Bujhchi.

This package owns the early cross-package type contracts that do not belong to a specific app, transport layer, database schema, or provider adapter.

## Rules

- Type/interface exports only.
- No runtime helpers, classes, enums, or default exports.
- No Zod, Supabase clients, provider SDKs, or app-specific imports.
- Keep entity interfaces thin until the owning implementation block needs more detail.

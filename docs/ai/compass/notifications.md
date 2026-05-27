# notifications

owner: Monir
lifecycle: planned
blast_radius_unit: notification fanout, recipient privacy, and support visibility
last_verified: 2026-05-27 @ 4713393

## purpose

Owns notification eligibility, redaction rules, delivery intent, and future notification job semantics.

## public_surface

- `packages/domain/src/notifications/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- push/email provider SDKs in domain logic
- UI-only presentation helpers

## key_files

- `packages/domain/src/notifications/index.ts`
- `packages/domain/src/notifications/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Notification rows are durable product state; provider delivery adapters come later.
- Redaction and audience rules matter as much as transport success.

## common_modification_recipes

- Keep notification intent and redaction in domain rules, not in transport-specific adapters.
- Add stable notification surfaces deliberately and register consumers when they appear.
- Update this compass after any notification payload contract changes.

## what_breaks_if_wrong

Users can receive the wrong message, see sensitive data, or miss important delivery and processing events.

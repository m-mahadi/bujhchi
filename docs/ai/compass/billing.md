# billing

owner: Monir
lifecycle: planned
blast_radius_unit: plans, credits, purchases, refunds, and teacher entitlement state
last_verified: 2026-05-27 @ 4713393

## purpose

Owns plan state, credit lots, credit spend and restore rules, purchase fulfillment, and refund-side business decisions.

## public_surface

- `packages/domain/src/billing/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- payment provider SDKs in domain logic
- app UI code

## key_files

- `packages/domain/src/billing/index.ts`
- `packages/domain/src/billing/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Credit spend and processing enqueue must remain transactionally aligned in later blocks.
- Billing rules are high-risk and should stay explicit even when the implementation is still thin.

## common_modification_recipes

- Read payment, credit, and refund design sections before changing billing rules.
- Keep provider-specific behavior in integrations, not in domain exports.
- Update the consumer registry before changing any stable billing surface.

## what_breaks_if_wrong

Teachers can be charged incorrectly, credits can drift, or fulfillment and refund state can become unrecoverable.

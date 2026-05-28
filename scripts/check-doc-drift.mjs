#!/usr/bin/env node
// scripts/check-doc-drift.mjs
//
// Enforces that docs/ai/block-status.md's "Key schema reference" table
// matches reality: every `create table public.<name>` in
// supabase/migrations/*.sql must be listed in block-status.md against the
// exact migration that creates it, and every backticked name in the
// reference table must be a real table.
//
// Run from repo root:   pnpm check:docs
// Or directly:          node scripts/check-doc-drift.mjs
//
// Exits non-zero on drift; intended as a CI gate.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const MIG_DIR = join(REPO, "supabase", "migrations");
const BLOCK_STATUS = join(REPO, "docs", "ai", "block-status.md");

// 1. Truth: extract every public-schema table from the migrations.
const actual = new Map(); // tableName -> migration filename
const migrationFiles = readdirSync(MIG_DIR)
  .filter((x) => x.endsWith(".sql"))
  .sort();

for (const f of migrationFiles) {
  const sql = readFileSync(join(MIG_DIR, f), "utf8");
  for (const m of sql.matchAll(/create\s+table\s+public\.([a-z_][a-z0-9_]*)/gi)) {
    const name = m[1].toLowerCase();
    if (actual.has(name)) {
      console.warn(
        `note: \`${name}\` is created in both ${actual.get(name)} and ${f}`,
      );
    }
    actual.set(name, f);
  }
}

// 2. Doc: extract migration→tables mapping from block-status.md.
const md = readFileSync(BLOCK_STATUS, "utf8");

const declared = new Map(); // tableName -> migration filename (declared)
for (const row of md.matchAll(
  /^\|\s*`(\d+_[a-z0-9_]+\.sql)`\s*\|\s*(.+?)\s*\|\s*$/gm,
)) {
  const mig = row[1];
  const col2 = row[2];
  if (/_?\(no tables/i.test(col2)) continue;
  for (const tableMatch of col2.matchAll(/`([a-z_][a-z0-9_]*)`/g)) {
    declared.set(tableMatch[1], mig);
  }
}

// 3. Validate both directions.
const errors = [];

for (const [name, mig] of declared) {
  if (!actual.has(name)) {
    errors.push(
      `block-status.md claims \`${name}\` is in ${mig}, but no migration creates it`,
    );
  } else if (actual.get(name) !== mig) {
    errors.push(
      `block-status.md says \`${name}\` is in ${mig}, but it is actually in ${actual.get(name)}`,
    );
  }
}

for (const [name, mig] of actual) {
  if (!declared.has(name)) {
    errors.push(
      `Table \`${name}\` is created in ${mig} but not listed in block-status.md "Key schema reference"`,
    );
  }
}

if (errors.length) {
  console.error(
    `Doc drift detected (${errors.length} issue${errors.length === 1 ? "" : "s"}):`,
  );
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}

console.log(
  `OK — ${actual.size} tables across ${migrationFiles.length} migrations, all verified.`,
);

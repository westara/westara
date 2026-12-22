/**
 * Writes the multi-sheet Westara import template (JSON) to fixtures.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildWestaraImportTemplate } from "../apps/westara/lib/captain/import/seed-workbook.js";

const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "../apps/westara/fixtures/Westara-Import-Template.json",
);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(buildWestaraImportTemplate()));
console.log(`Wrote ${out}`);

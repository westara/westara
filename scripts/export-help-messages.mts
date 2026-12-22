/**
 * Export HELP_FAQ_SECTIONS + HELP_RESOURCES → package FAQ SSOT.
 *
 * Canonical path (product + marketing-web):
 *   packages/marketing-shared/content/help-en.json
 *
 * Optional legacy mirrors under messages/help-content-*.json (kept in sync when present).
 * Runtime loads the package path via i18n/request.ts — prefer editing help-shared then re-export.
 *
 * Run: pnpm exec tsx scripts/export-help-messages.mts
 */
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  HELP_FAQ_SECTIONS,
  HELP_RESOURCES,
} from "../apps/westara/lib/captain/core/help-shared.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPackage = join(
  root,
  "packages",
  "marketing-shared",
  "content",
  "help-en.json",
);
/** Product app mirror (legacy path still read in some tooling). */
const outMirror = join(
  root,
  "apps",
  "westara",
  "messages",
  "help-content-en.json",
);

const payload = {
  sections: HELP_FAQ_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    description: section.description,
    items: section.items.map((item) => ({
      id: item.id,
      question: item.question,
      answer: item.answer,
      keywords: item.keywords ?? "",
      links: item.links?.map((link) => ({
        label: link.label,
        href: link.href,
        external: link.external ?? false,
      })),
    })),
  })),
  resources: HELP_RESOURCES.map((resource) => ({
    label: resource.label,
    href: resource.href,
    description: resource.description,
    ...(resource.external === true ? { external: true } : {}),
  })),
};

const json = `${JSON.stringify(payload, null, 2)}\n`;
writeFileSync(outPackage, json, "utf8");
const mirrors: string[] = [];
if (existsSync(dirname(outMirror))) {
  writeFileSync(outMirror, json, "utf8");
  mirrors.push(outMirror);
}
console.log(
  `Wrote SSOT ${outPackage} — ${payload.sections.length} sections, ${payload.sections.reduce((n, s) => n + s.items.length, 0)} items` +
    (mirrors.length ? ` (+ mirror ${mirrors.join(", ")})` : ""),
);

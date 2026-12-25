/**
 * One deliberate product-version cut.
 * Writes WESTARA_PRODUCT_VERSION_FALLBACK and apps/westara/package.json together.
 * Does not commit, tag, or run on deploy.
 *
 *   pnpm version:beta
 *   pnpm version:rc
 *   pnpm version:release
 *   pnpm version:patch
 *   pnpm version:beta -- --dry-run
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  bumpWestaraProductVersion,
  parseWestaraProductVersion,
  WESTARA_VERSION_STEPS,
  type WestaraVersionStep,
} from "../packages/brand-shared/src/product-version-shared.ts";
import { REPO_ROOT } from "./repo-paths.mts";

const VERSION_FILE = join(
  REPO_ROOT,
  "packages/brand-shared/src/product-version-shared.ts",
);
const PACKAGE_FILE = join(REPO_ROOT, "apps/westara/package.json");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function isStep(value: string): value is WestaraVersionStep {
  return (WESTARA_VERSION_STEPS as readonly string[]).includes(value);
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const dryRun = args.includes("--dry-run");
const positional = args.filter((arg) => arg !== "--dry-run");
const stepArg = positional[0];

if (positional.length !== 1 || !stepArg || !isStep(stepArg)) {
  fail(
    "Usage: pnpm version:beta | version:rc | version:release | version:patch [-- --dry-run]",
  );
}

const source = readFileSync(VERSION_FILE, "utf8");
const constant = source.match(
  /export const WESTARA_PRODUCT_VERSION_FALLBACK = "([^"]+)";/,
);
if (!constant?.[1]) {
  fail(
    "WESTARA_PRODUCT_VERSION_FALLBACK was not found in product-version-shared.ts.",
  );
}

const packageSource = readFileSync(PACKAGE_FILE, "utf8");
const packageVersion = packageSource.match(/^ {2}"version": "([^"]+)"/m);
if (!packageVersion?.[1]) {
  fail('apps/westara/package.json has no top-level "version".');
}
if (packageVersion[1] !== constant[1]) {
  fail(
    `apps/westara/package.json is ${packageVersion[1]} and the constant is ${constant[1]}. Make them match before a cut.`,
  );
}

const current = parseWestaraProductVersion(constant[1]);
if (!current) fail(`Current version ${constant[1]} is not a Westara version.`);

let next: ReturnType<typeof bumpWestaraProductVersion>;
try {
  next = bumpWestaraProductVersion(current, stepArg);
} catch (error) {
  fail(error instanceof Error ? error.message : "Version cut failed.");
}

if (stepArg === "release" && current.channel === "beta") {
  console.log(
    "No RC on this line. The header pill comes off with the plain version.",
  );
}

console.log(`${current.raw} → ${next.raw}`);
console.log(
  `Tag after the commit: git tag -a v${next.raw} -m "Westara Software ${next.raw}"`,
);

if (dryRun) {
  console.log("Dry run. No files written.");
  process.exit(0);
}

const nextSource = source.replace(
  `export const WESTARA_PRODUCT_VERSION_FALLBACK = "${current.raw}";`,
  `export const WESTARA_PRODUCT_VERSION_FALLBACK = "${next.raw}";`,
);
if (nextSource === source) {
  fail("The version constant was not replaced.");
}

const nextPackage = packageSource.replace(
  /^ {2}"version": "[^"]+"/m,
  `  "version": "${next.raw}"`,
);
if (nextPackage === packageSource) {
  fail("apps/westara/package.json version was not replaced.");
}

writeFileSync(VERSION_FILE, nextSource);
writeFileSync(PACKAGE_FILE, nextPackage);
console.log("Updated the constant and apps/westara/package.json.");

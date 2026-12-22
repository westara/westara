/**
 * Value-import cycles under apps/westara.
 *
 * Type-only imports are ignored (they do not create a runtime cycle).
 * Dynamic import() is ignored (callers use it to stay off the static graph).
 *
 * Known clusters that predate zhBfYUA are listed in
 * scripts/circular-import-baseline.json. A cycle must match a baseline entry
 * exactly. A new cycle fails. A baseline entry that is no longer a cycle fails
 * so the list shrinks when a cluster is untangled.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import ts from "typescript";

import { REPO_ROOT } from "./repo-paths.mts";

const APP_ROOT = join(REPO_ROOT, "apps/westara");
const BASELINE_PATH = join(REPO_ROOT, "scripts/circular-import-baseline.json");
const EXTENSIONS = [".ts", ".tsx"];
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  "dist",
  "coverage",
  "test-results",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (
      EXTENSIONS.some((ext) => name.endsWith(ext)) &&
      !name.endsWith(".d.ts")
    ) {
      out.push(path);
    }
  }
  return out;
}

const files = walk(APP_ROOT);
const fileSet = new Set(files);

function resolveSpecifier(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(APP_ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null;
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => join(base, `index${ext}`)),
  ];
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

function valueSpecifiers(sourceText: string, fileName: string): string[] {
  const source = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const specs: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const clause = node.importClause;
      if (!clause) {
        specs.push(node.moduleSpecifier.text);
      } else if (!clause.isTypeOnly) {
        let hasValue = Boolean(clause.name);
        const named = clause.namedBindings;
        if (named && ts.isNamespaceImport(named)) hasValue = true;
        if (named && ts.isNamedImports(named)) {
          hasValue =
            hasValue || named.elements.some((element) => !element.isTypeOnly);
        }
        if (hasValue) specs.push(node.moduleSpecifier.text);
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !node.isTypeOnly
    ) {
      const clause = node.exportClause;
      if (!clause || ts.isNamespaceExport(clause)) {
        specs.push(node.moduleSpecifier.text);
      } else if (clause.elements.some((element) => !element.isTypeOnly)) {
        specs.push(node.moduleSpecifier.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specs;
}

const graph = new Map<string, string[]>();
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const deps = new Set<string>();
  for (const spec of valueSpecifiers(text, file)) {
    const resolved = resolveSpecifier(file, spec);
    if (resolved && resolved !== file) deps.add(resolved);
  }
  graph.set(file, [...deps]);
}

const index = new Map<string, number>();
const low = new Map<string, number>();
const stack: string[] = [];
const onStack = new Set<string>();
let nextId = 0;
const cycles: string[][] = [];

function strong(node: string) {
  index.set(node, nextId);
  low.set(node, nextId);
  nextId += 1;
  stack.push(node);
  onStack.add(node);
  for (const next of graph.get(node) ?? []) {
    if (!index.has(next)) {
      strong(next);
      low.set(node, Math.min(low.get(node) ?? 0, low.get(next) ?? 0));
    } else if (onStack.has(next)) {
      low.set(node, Math.min(low.get(node) ?? 0, index.get(next) ?? 0));
    }
  }
  if (low.get(node) === index.get(node)) {
    const component: string[] = [];
    let cursor: string | undefined;
    do {
      cursor = stack.pop();
      if (!cursor) break;
      onStack.delete(cursor);
      component.push(cursor);
    } while (cursor !== node);
    if (component.length > 1) cycles.push(component);
  }
}

for (const file of files) {
  if (!index.has(file)) strong(file);
}

function rel(path: string): string {
  return path.slice(APP_ROOT.length + 1);
}

const found = cycles
  .map((component) => component.map(rel).sort())
  .sort((a, b) => a.join("\0").localeCompare(b.join("\0")));

const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as string[][];
const baselineKeys = new Set(
  baseline.map((entry) => [...entry].sort().join("\0")),
);
const foundKeys = new Set(found.map((entry) => entry.join("\0")));

const unexpected = found.filter((entry) => !baselineKeys.has(entry.join("\0")));
const stale = baseline.filter(
  (entry) => !foundKeys.has([...entry].sort().join("\0")),
);

if (unexpected.length > 0 || stale.length > 0) {
  if (unexpected.length > 0) {
    console.error(
      `circular imports: ${unexpected.length} cycle(s) not in the baseline`,
    );
    for (const entry of unexpected) {
      console.error(`--- ${entry.length}`);
      for (const file of entry) console.error(`  ${file}`);
    }
  }
  if (stale.length > 0) {
    console.error(
      `circular imports: ${stale.length} baseline entr${stale.length === 1 ? "y" : "ies"} no longer a cycle — remove from scripts/circular-import-baseline.json`,
    );
    for (const entry of stale) {
      console.error(`--- ${entry.length}`);
      for (const file of entry) console.error(`  ${file}`);
    }
  }
  process.exit(1);
}

console.log(
  `circular imports: 0 new cycles (${files.length} files, ${baseline.length} baselined)`,
);

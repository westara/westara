import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const appRoot = fileURLToPath(new URL("../../../", import.meta.url));
const EXTENSIONS = [".ts", ".tsx"];

/**
 * Cash and merchant-logo routes must not pull a `use client` module.
 * A client reference in a route handler shows up as `X is not a function`.
 */
const ROUTE_ROOTS = [
  "app/api/budget/cash/route.ts",
  "app/api/merchant-logos/resolve/route.ts",
  "app/api/merchant-logos/[domain]/route.ts",
];

function resolveSpecifier(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(appRoot, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null;
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => join(base, `index${ext}`)),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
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
      specs.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specs;
}

function isUseClient(source: string): boolean {
  return /^\uFEFF?\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use client["']/.test(
    source,
  );
}

/** Import chain from the route to the first `use client` file, or null. */
function clientImportChain(root: string): string[] | null {
  const parent = new Map<string, string>();
  const seen = new Set<string>([root]);
  const queue = [root];
  while (queue.length > 0) {
    const file = queue.shift();
    if (!file) break;
    const text = readFileSync(file, "utf8");
    if (file !== root && isUseClient(text)) {
      const chain = [file];
      let cursor = file;
      while (parent.has(cursor)) {
        const previous = parent.get(cursor);
        if (!previous) break;
        chain.push(previous);
        cursor = previous;
      }
      return chain.reverse();
    }
    for (const spec of valueSpecifiers(text, file)) {
      const next = resolveSpecifier(file, spec);
      if (!next || seen.has(next)) continue;
      seen.add(next);
      parent.set(next, file);
      queue.push(next);
    }
  }
  return null;
}

describe("server routes stay off client modules", () => {
  it.each(ROUTE_ROOTS)("%s does not import a use client module", (route) => {
    const chain = clientImportChain(join(appRoot, route));
    expect(chain, chain?.join(" → ")).toBeNull();
  });
});

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  pickClientMessages,
  ROOT_CLIENT_MESSAGE_PATHS,
  rootClientMessages,
} from "@/lib/i18n/client-messages-shared";

const ROOT = process.cwd();
const APP = path.join(ROOT, "app");

/** Route trees that wrap themselves in FullClientMessagesProvider. */
const FULL_MESSAGE_TREES = [
  { dir: "app/(captain)", layout: "app/(captain)/layout.tsx" },
  { dir: "app/(ops)", layout: "app/(ops)/layout.tsx" },
  { dir: "app/(auth)/onboarding", layout: "app/(auth)/onboarding/layout.tsx" },
  { dir: "app/(auth)/setup", layout: "app/(auth)/setup/layout.tsx" },
] as const;

const ENTRY_FILE =
  /^(page|layout|template|loading|error|global-error|not-found|default)\.tsx$/;
const IMPORT_RE =
  /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;
const TRANSLATIONS_RE =
  /\buseTranslations\(\s*(?:\{\s*namespace:\s*)?(?:(['"])([^'"]*)\1|([^)'"]*?))\s*\)/g;
const USE_MESSAGES_RE = /\buseMessages\(/;

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function resolveImport(spec: string, from: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function entryFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...entryFiles(full));
    else if (ENTRY_FILE.test(name)) out.push(full);
  }
  return out;
}

type Reach = {
  namespaces: Map<string, string>;
  dynamic: string[];
  useMessages: string[];
};

function reachable(entries: string[]): Reach {
  const seen = new Set<string>();
  const stack = [...entries];
  const reach: Reach = { namespaces: new Map(), dynamic: [], useMessages: [] };
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = path.relative(ROOT, file);
    const source = stripComments(readFileSync(file, "utf8"));
    for (const match of source.matchAll(TRANSLATIONS_RE)) {
      if (match[2] !== undefined) {
        if (!reach.namespaces.has(match[2]))
          reach.namespaces.set(match[2], rel);
      } else {
        reach.dynamic.push(`${rel}: ${match[0]}`);
      }
    }
    if (USE_MESSAGES_RE.test(source)) reach.useMessages.push(rel);
    for (const match of source.matchAll(IMPORT_RE)) {
      const target = resolveImport(
        (match[1] ?? match[2] ?? match[3]) as string,
        file,
      );
      if (target) stack.push(target);
    }
  }
  return reach;
}

function coveredByRoot(namespace: string): boolean {
  return ROOT_CLIENT_MESSAGE_PATHS.some(
    (allowed) => namespace === allowed || namespace.startsWith(`${allowed}.`),
  );
}

describe("pickClientMessages", () => {
  it("copies whole namespaces and dotted sub-trees, nothing else", () => {
    const messages = {
      auth: { a: "A" },
      nav: { legalFooter: { x: "X" }, items: { big: "no" } },
      pages: { recommend: { r: "R" }, other: { o: "no" } },
      budget: { huge: "no" },
    };
    expect(
      pickClientMessages(messages, [
        "auth",
        "nav.legalFooter",
        "pages.recommend",
      ]),
    ).toEqual({
      auth: { a: "A" },
      nav: { legalFooter: { x: "X" } },
      pages: { recommend: { r: "R" } },
    });
  });

  it("skips a missing path and merges a narrow path into a broad one", () => {
    const messages = { nav: { legalFooter: { x: "X" }, items: { i: "I" } } };
    expect(
      pickClientMessages(messages, ["nope.deep", "nav.legalFooter"]),
    ).toEqual({
      nav: { legalFooter: { x: "X" } },
    });
    expect(pickClientMessages(messages, ["nav.legalFooter", "nav"])).toEqual(
      messages,
    );
  });
});

describe("root client catalog", () => {
  const locales = readdirSync(path.join(ROOT, "messages"))
    .filter((name) => /^[a-z]{2}\.json$/.test(name))
    .map((name) => name.replace(".json", ""));

  it("keeps every allow-listed path present in every locale", () => {
    for (const locale of locales) {
      const full = JSON.parse(
        readFileSync(path.join(ROOT, "messages", `${locale}.json`), "utf8"),
      );
      const picked = pickClientMessages(full, ROOT_CLIENT_MESSAGE_PATHS);
      for (const allowed of ROOT_CLIENT_MESSAGE_PATHS) {
        const value = allowed
          .split(".")
          .reduce<unknown>(
            (node, key) => (node as Record<string, unknown> | undefined)?.[key],
            picked,
          );
        expect(value, `${locale}: ${allowed}`).toBeDefined();
      }
    }
  });

  it("drops help content and the big product namespaces", () => {
    const full = JSON.parse(
      readFileSync(path.join(ROOT, "messages", "en.json"), "utf8"),
    );
    const root = rootClientMessages({ ...full, helpContent: { sections: [] } });
    expect(Object.keys(root).sort()).toEqual([
      "auth",
      "common",
      "contractRequests",
      "kuendigen",
      "nav",
      "pages",
      "profile",
    ]);
    // 531 KB raw today; the root provider must stay a small fraction of it.
    expect(JSON.stringify(root).length).toBeLessThan(
      JSON.stringify(full).length / 4,
    );
  });
});

describe("routes under the root provider only read root namespaces", () => {
  const fullDirs = FULL_MESSAGE_TREES.map((tree) => path.join(ROOT, tree.dir));
  const rootEntries = [
    path.join(APP, "layout.tsx"),
    ...entryFiles(APP).filter(
      (file) => !fullDirs.some((dir) => file.startsWith(`${dir}${path.sep}`)),
    ),
  ];

  it("finds the entry files it is meant to guard", () => {
    const rel = rootEntries.map((file) => path.relative(ROOT, file));
    expect(rel).toContain("app/(auth)/login/page.tsx");
    expect(rel).toContain("app/(auth)/register/page.tsx");
    expect(rel).not.toContain("app/(captain)/layout.tsx");
  });

  it("reads only allow-listed namespaces, with literal names", () => {
    const reach = reachable(rootEntries);
    const outside = [...reach.namespaces]
      .filter(([namespace]) => !coveredByRoot(namespace))
      .map(([namespace, file]) => `${namespace} (first seen in ${file})`);
    expect(outside).toEqual([]);
    expect(reach.dynamic).toEqual([]);
    // useMessages() would read the whole catalog; keep it out of these trees.
    expect(reach.useMessages).toEqual([]);
  });

  it("wraps each full-catalog tree in FullClientMessagesProvider", () => {
    for (const tree of FULL_MESSAGE_TREES) {
      const layout = readFileSync(path.join(ROOT, tree.layout), "utf8");
      expect(layout, tree.layout).toContain("<FullClientMessagesProvider>");
    }
  });
});

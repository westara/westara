import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { monorepoRoot, westaraAppRoot } from "./monorepo-root";

const repoRoot = monorepoRoot();
const appRoot = westaraAppRoot();
const eslintConfigSource = readFileSync(
  path.join(repoRoot, "eslint.config.mjs"),
  "utf8",
);
const packageJson = JSON.parse(
  readFileSync(path.join(repoRoot, "package.json"), "utf8"),
) as {
  scripts: Record<string, string>;
};

/** Loading eslint-config-next is heavy; default 5s Vitest timeout flakes under load. */
const ESLINT_API_TIMEOUT_MS = 60_000;

describe("eslint config regressions", () => {
  it("ignores vendored agent skill directories", () => {
    expect(eslintConfigSource).toContain(".agents/**");
    expect(eslintConfigSource).toContain("agent/**");
  });

  it("scopes layer fences to apps/westara", () => {
    expect(eslintConfigSource).toContain("apps/westara");
  });

  it("points next.rootDir at both App Router apps and cwd fallback", () => {
    expect(eslintConfigSource).toContain(
      'rootDir: ["apps/westara/", "apps/marketing-web/", "."]',
    );
  });

  it("fails the lint script on warnings", () => {
    expect(packageJson.scripts.lint).toContain("--max-warnings 0");
  });

  it("runs lint as part of pnpm check", () => {
    expect(packageJson.scripts.check).toContain("pnpm lint");
  });

  it("runs migrate + build only on Vercel (product app; quality is CI)", () => {
    const vercelJson = JSON.parse(
      readFileSync(path.join(appRoot, "vercel.json"), "utf8"),
    ) as { buildCommand?: string };

    // Ship-only: quality gates run on GitHub CI (`pnpm check`), not Vercel.
    expect(vercelJson.buildCommand).toContain("db:migrate:deploy");
    expect(vercelJson.buildCommand).not.toContain("pnpm lint");
    expect(vercelJson.buildCommand).not.toContain("pnpm check");
    expect(vercelJson.buildCommand).toContain("--filter westara build");
  });

  describe("ESLint API", () => {
    let eslint: ESLint;

    beforeAll(() => {
      // Construct once — next plugin graph dominates wall time.
      eslint = new ESLint({ cwd: repoRoot });
    }, ESLINT_API_TIMEOUT_MS);

    it(
      "marks agent skill sources as ignored by ESLint",
      async () => {
        await expect(
          eslint.isPathIgnored("agent/skills/benchmark-sandbox/run-eval.ts"),
        ).resolves.toBe(true);
        await expect(
          eslint.isPathIgnored(".agents/skills/benchmark-sandbox/run-eval.ts"),
        ).resolves.toBe(true);
      },
      ESLINT_API_TIMEOUT_MS,
    );

    it(
      "still lints application source",
      async () => {
        const results = await eslint.lintFiles([
          "apps/westara/providers/captain-theme-context.tsx",
        ]);

        expect(results).toHaveLength(1);
        expect(results[0]?.filePath).toContain("captain-theme-context.tsx");
        expect(results[0]?.errorCount ?? 0).toBe(0);
        expect(results[0]?.warningCount ?? 0).toBe(0);
      },
      ESLINT_API_TIMEOUT_MS,
    );
  });

  describe("ESLint API from product app cwd (Vercel Root Directory)", () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    afterEach(() => {
      warnSpy?.mockRestore();
    });

    it(
      "does not warn that the Pages directory is missing",
      async () => {
        warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const eslintFromApp = new ESLint({ cwd: appRoot });
        const results = await eslintFromApp.lintFiles([
          "providers/captain-theme-context.tsx",
        ]);

        expect(results).toHaveLength(1);
        expect(results[0]?.errorCount ?? 0).toBe(0);
        const pagesDirWarnings = warnSpy.mock.calls
          .flat()
          .map(String)
          .filter((msg: string) =>
            msg.includes("Pages directory cannot be found"),
          );
        expect(pagesDirWarnings).toEqual([]);
      },
      ESLINT_API_TIMEOUT_MS,
    );
  });
});

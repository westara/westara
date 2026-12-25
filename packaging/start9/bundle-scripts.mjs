/**
 * Bundles the scripts the image runs next to the app into one file each, so
 * the container needs no node_modules or TypeScript runner for them.
 *
 *   node packaging/start9/bundle-scripts.mjs <output folder>
 *
 * esbuild comes with tsx; it is not a dependency of its own.
 */

import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const outdir = process.argv[2];
if (!outdir) {
  console.error("Usage: node bundle-scripts.mjs <output folder>");
  process.exit(1);
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requireFromRoot = createRequire(resolve(repoRoot, "package.json"));
const requireFromTsx = createRequire(
  requireFromRoot.resolve("tsx/package.json"),
);
const { build } = requireFromTsx("esbuild");

await build({
  absWorkingDir: repoRoot,
  entryPoints: [
    "scripts/prepare-self-host-db.mts",
    "scripts/run-internal-cron.mts",
    "scripts/reset-captain-password.mts",
    "scripts/create-sovereign-admin.mts",
    "scripts/add-household-member.mts",
    "scripts/disable-account.mts",
  ],
  outdir: resolve(outdir),
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  // pg loads this optional native driver only when asked to.
  external: ["pg-native"],
  // App helpers (create-sovereign-admin) import "@/..." and "server-only",
  // which only resolves to its no-op under the react-server condition.
  conditions: ["react-server"],
  alias: {
    "@": resolve(repoRoot, "apps/westara"),
    // CLI scripts run outside a Next request; cache busts are no-ops there.
    "next/cache": resolve(repoRoot, "scripts/next-cache-cli-stub.mts"),
  },
  // pg is CommonJS and calls require() for Node built-ins.
  banner: {
    js:
      'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' +
      // Next.js internals pulled in by the app helpers reference CommonJS __dirname.
      ' import { fileURLToPath as __bundleFileURLToPath } from "node:url"; import { dirname as __bundleDirname } from "node:path";' +
      " const __filename = __bundleFileURLToPath(import.meta.url); const __dirname = __bundleDirname(__filename);",
  },
});

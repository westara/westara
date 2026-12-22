/**
 * Bake allowlisted Brand Lab + Ops markdown (and a few source files)
 * into apps/westara/.generated/in-app-docs.
 *
 * Copies stay for `pnpm dev` + standalone. Production Vercel ships
 * contents.json next to `in-app-docs-baked.ts` (`new URL` + import.meta.url;
 * Turbopack does not apply NFT includes). SSOT stays docs/ + catalog.
 * Never copy into public/.
 */

import { copyInAppDocs } from "@/lib/in-app-docs-copy";
import { inAppDocsDestRoot } from "@/lib/in-app-docs-shared";

import { REPO_ROOT, WESTARA_ROOT } from "./repo-paths.mts";

const destRoot = inAppDocsDestRoot(WESTARA_ROOT);
const { files } = copyInAppDocs({ repoRoot: REPO_ROOT, destRoot });
console.log(`Wrote ${files.length} in-app docs → ${destRoot}`);

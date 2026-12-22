import { describe, expect, it } from "vitest";

import {
  DEV_CHUNK_LOAD_ERROR_PATTERN,
  DEV_HMR_CHUNK_PATTERN,
  isDevChunkLoadRecoveryError,
  isDevHmrChunkContext,
  NEXT_DEBUG_CHANNEL_STORAGE_PREFIX,
  PWA_DEV_PURGE_SCRIPT,
} from "./pwa-dev-shared";

describe("pwa dev purge", () => {
  it("matches ChunkLoadError helpers used in tests", () => {
    expect(
      DEV_CHUNK_LOAD_ERROR_PATTERN.test(
        "Failed to load chunk /_next/static/x.js",
      ),
    ).toBe(true);
    expect(
      DEV_HMR_CHUNK_PATTERN.test(
        "%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts",
      ),
    ).toBe(true);
  });

  it("classifies HMR vs app chunk errors", () => {
    expect(
      isDevHmrChunkContext(
        "Failed to load chunk /_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_1c0w2_1._.js",
      ),
    ).toBe(true);
    expect(
      isDevChunkLoadRecoveryError(
        { name: "ChunkLoadError" },
        "Failed to load chunk /_next/static/chunks/app_layout_tsx_0exuld6._.js",
      ),
    ).toBe(true);
    expect(
      isDevChunkLoadRecoveryError(
        { name: "ChunkLoadError" },
        "Failed to load chunk /_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_hmr-client_ts_1mojsay._.js",
      ),
    ).toBe(false);
  });

  it("purges workers without navigation side effects", () => {
    expect(PWA_DEV_PURGE_SCRIPT).toContain("unregister");
    expect(PWA_DEV_PURGE_SCRIPT).toContain("caches.delete");
    expect(PWA_DEV_PURGE_SCRIPT).toContain("dev_reset=1");
    expect(PWA_DEV_PURGE_SCRIPT).toContain(NEXT_DEBUG_CHANNEL_STORAGE_PREFIX);
    expect(PWA_DEV_PURGE_SCRIPT).not.toContain("location.reload");
    expect(PWA_DEV_PURGE_SCRIPT).not.toContain("location.replace");
    expect(PWA_DEV_PURGE_SCRIPT).not.toContain("unhandledrejection");
    expect(PWA_DEV_PURGE_SCRIPT).not.toContain("ChunkLoadError");
  });
});

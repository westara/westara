import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";
import { PWA_SW_SKIP_WAITING_TYPE } from "@/lib/captain/core/pwa-shared";

const serviceWorkerSource = readFileSync(
  path.join(process.cwd(), "public/sw.js"),
  "utf8",
);

const pwaProviderSource = readFileSync(
  path.join(process.cwd(), "components/captain/pwa-provider.tsx"),
  "utf8",
);

const rootLayoutSource = readFileSync(
  path.join(process.cwd(), "app/layout.tsx"),
  "utf8",
);

const pwaChunkRecoverySource = readFileSync(
  path.join(process.cwd(), "components/captain/pwa-chunk-recovery.tsx"),
  "utf8",
);

const proxySource = readFileSync(path.join(process.cwd(), "proxy.ts"), "utf8");

const nextConfigSource = readFileSync(
  path.join(process.cwd(), "next.config.ts"),
  "utf8",
);

const pwaDevSharedSource = readFileSync(
  path.join(process.cwd(), "lib/captain/core/pwa-dev-shared.ts"),
  "utf8",
);

const manifestSource = readFileSync(
  path.join(process.cwd(), "app/manifest.ts"),
  "utf8",
);

const installCardSource = readFileSync(
  path.join(process.cwd(), "components/captain/pwa-install-card.tsx"),
  "utf8",
);

const userMenuSource = readFileSync(
  path.join(process.cwd(), "components/captain/sidebar-user-menu.tsx"),
  "utf8",
);

const commandPaletteSource = readFileSync(
  path.join(process.cwd(), "components/captain/command-palette.tsx"),
  "utf8",
);

const offlinePageSource = readFileSync(
  path.join(process.cwd(), "app/offline/page.tsx"),
  "utf8",
);

const packageJsonSource = readFileSync(
  path.join(process.cwd(), "package.json"),
  "utf8",
);

const bridgeHeroLiveHookSource = readFileSync(
  path.join(process.cwd(), "hooks/use-bridge-hero-live-gold.ts"),
  "utf8",
);

const bridgeHeroLiveIslandSource = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/bridge/bridge-hero-live-gold.tsx",
  ),
  "utf8",
);

const bridgePageSource = readBridgePageSources();

describe("pwa cache regressions", () => {
  it("does not intercept Next.js build chunks in the service worker", () => {
    const nextStaticStart = serviceWorkerSource.indexOf(
      'if (url.pathname.startsWith("/_next/static/"))',
    );
    expect(nextStaticStart).toBeGreaterThan(-1);

    const nextStaticBlock = serviceWorkerSource.slice(
      nextStaticStart,
      serviceWorkerSource.indexOf("\n  if (", nextStaticStart + 1),
    );

    expect(nextStaticBlock).toContain("return;");
    expect(nextStaticBlock).not.toContain("event.respondWith");
    expect(nextStaticBlock).not.toContain("caches.match(request)");
  });

  it("cleans up stale production service workers and PWA caches during development", () => {
    expect(rootLayoutSource).toContain("captain-pwa-display-bootstrap");
    expect(rootLayoutSource).toContain("captain-pwa-bip-bootstrap");
    expect(rootLayoutSource).toContain("CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT");
    expect(rootLayoutSource).toContain("captain-pwa-dev-purge");
    expect(pwaProviderSource).toContain("installPromptRef.current ??");
    expect(pwaProviderSource).toContain("consumeDeferredBeforeInstallPrompt");
    expect(pwaProviderSource).toContain("setPwaBipManagedByProvider");
    expect(rootLayoutSource).toContain('process.env.NODE_ENV !== "production"');
    expect(proxySource).toContain('path === "/sw.js"');
    expect(proxySource).toContain("DEV_NOOP_SERVICE_WORKER");
    expect(nextConfigSource).not.toContain('source: "/_next/static/:path*"');
    const nextAssetHeaderStart = nextConfigSource.indexOf(
      'source: "/_next/:path*"',
    );
    const nextAssetHeader = nextConfigSource.slice(
      nextAssetHeaderStart,
      nextConfigSource.indexOf('source: "/:path*"', nextAssetHeaderStart),
    );
    expect(nextAssetHeader).toContain('key: "X-Robots-Tag"');
    expect(nextAssetHeader).toContain('value: "noindex"');
    // Cache-Control on these paths made reactDebugChannel reload in a loop.
    expect(nextAssetHeader).not.toContain("Cache-Control");
    expect(nextConfigSource).toContain("reactDebugChannel: false");
    expect(nextConfigSource).not.toContain(
      'source: "/((?!_next/static|_next/image|favicon.ico).*)"',
    );
    expect(pwaProviderSource).toContain(
      'process.env.NODE_ENV !== "production"',
    );
    expect(pwaProviderSource).toContain("navigator.serviceWorker");
    expect(pwaProviderSource).toContain(".getRegistrations()");
    expect(pwaProviderSource).toContain(".unregister()");
    expect(pwaProviderSource).toContain("window.caches.delete(key)");
    expect(pwaProviderSource).not.toContain('key.startsWith("captain-pwa-")');
  });

  it("recovers from stale production chunks with a one-shot reload", () => {
    expect(rootLayoutSource).toContain("PwaChunkRecovery");
    expect(pwaChunkRecoverySource).toContain(
      'process.env.NODE_ENV !== "production"',
    );
    expect(pwaChunkRecoverySource).toContain("unhandledrejection");
    expect(pwaChunkRecoverySource).toContain("PWA_CHUNK_RELOAD_SESSION_KEY");
    expect(pwaChunkRecoverySource).toContain("shouldReloadForVersionSkew");
    expect(nextConfigSource).toContain("NEXT_DEPLOYMENT_ID");
    expect(nextConfigSource).toContain("VERCEL_DEPLOYMENT_ID");
    expect(nextConfigSource).toContain("readWestaraDeploymentId");
    expect(pwaProviderSource).toContain("window.location.reload()");
    // Waiting worker: toast on visible tabs only; first install must not reload.
    expect(pwaProviderSource).toContain("resolvePwaWaitingWorkerAction");
    expect(pwaProviderSource).toContain("PWA_SW_SKIP_WAITING_TYPE");
    expect(pwaProviderSource).toContain("hadController");
    expect(pwaProviderSource).toContain("if (!hadController) return");
    expect(pwaProviderSource).toContain("if (!registration) return");
    expect(pwaProviderSource).not.toContain("?.update().then");
    expect(pwaProviderSource).toContain("trackInstalling(reg.installing)");
    expect(pwaProviderSource).toContain("reloadThisClientWhenActivated");
    expect(pwaProviderSource).toContain(".catch(() => {})");
    expect(pwaProviderSource).toContain(".update()");
    expect(pwaProviderSource).toContain("visibilitychange");
    expect(pwaProviderSource).toContain("pageshow");
    expect(pwaProviderSource).toContain("updateTitle");
    expect(pwaProviderSource).not.toContain("setInterval");
    expect(serviceWorkerSource).toContain(
      `event.data?.type === "${PWA_SW_SKIP_WAITING_TYPE}"`,
    );
    expect(serviceWorkerSource).toContain("if (isFirstInstall)");
    expect(serviceWorkerSource).toContain("shouldClaimOnActivate");
    // Version string may bump on asset cutovers — assert shape + precache contract.
    expect(serviceWorkerSource).toMatch(
      /const CACHE_VERSION = "captain-pwa-v\d+-[a-z0-9-]+"/,
    );
    expect(serviceWorkerSource).toContain("precacheUrls");
    expect(serviceWorkerSource).not.toContain("cache.addAll(PRECACHE_URLS)");
    expect(serviceWorkerSource).toContain('"/offline"');
    expect(serviceWorkerSource).toContain('"/manifest.webmanifest"');
  });

  it("Profile recovery opens the install coach sheet, not only the card", () => {
    const eventIdx = pwaProviderSource.indexOf(
      "CAPTAIN_OPEN_PWA_INSTALL_EVENT",
    );
    expect(eventIdx).toBeGreaterThan(-1);
    const onOpenStart = pwaProviderSource.lastIndexOf(
      "const onOpen = () => {",
      pwaProviderSource.indexOf(
        "addEventListener(CAPTAIN_OPEN_PWA_INSTALL_EVENT",
      ),
    );
    expect(onOpenStart).toBeGreaterThan(-1);
    const onOpenBlock = pwaProviderSource.slice(
      onOpenStart,
      pwaProviderSource.indexOf("};", onOpenStart) + 2,
    );
    expect(onOpenBlock).toContain("setForceOpen(true)");
    expect(onOpenBlock).toContain("setCoachOpen(true)");
  });

  it("keeps a quiet install entry in the account menu and Search", () => {
    expect(userMenuSource).toContain("openCaptainPwaInstall");
    expect(userMenuSource).toContain("captain-account-menu-pwa-install");
    expect(commandPaletteSource).toContain('id: "install-app"');
    expect(commandPaletteSource).toContain("openCaptainPwaInstall");
  });

  it("defaults to Turbopack dev with webpack fallback and purge-only pre-hydration", () => {
    // Default `pnpm dev` is Turbopack (no --webpack). Webpack remains as `dev:webpack`
    // for HMR/PWA edge cases; production SW is never registered in development.
    expect(packageJsonSource).toMatch(/"dev"\s*:\s*"[^"]*next dev -p 3003"/);
    expect(packageJsonSource).not.toMatch(
      /"dev"\s*:\s*"[^"]*next dev -p 3003 --webpack"/,
    );
    expect(packageJsonSource).toContain('"dev:webpack"');
    expect(packageJsonSource).toContain("--webpack");
    expect(pwaDevSharedSource).toContain("PWA_DEV_PURGE_SCRIPT");
    expect(pwaDevSharedSource).not.toContain("location.reload");
    expect(pwaDevSharedSource).not.toContain("_reloadForStaleChunks");
  });

  it("keeps install chrome on the dark app room, unlocked orientation, and desktop-only FAB lift", () => {
    expect(manifestSource).toContain("CAPTAIN_PWA_CHROME_COLOR");
    expect(manifestSource).toContain("display_override");
    expect(manifestSource).toContain("handle_links");
    expect(manifestSource).toContain("launch_handler");
    expect(manifestSource).not.toContain("portrait-primary");
    expect(manifestSource).not.toContain("getLocale");
    expect(manifestSource).not.toContain("window-controls-overlay");
    expect(manifestSource).toContain('lang: "en"');
    expect(rootLayoutSource).toContain("interactiveWidget");
    expect(rootLayoutSource).toContain("CAPTAIN_PWA_STARTUP_IMAGES");
    expect(installCardSource).not.toContain(
      "captain-fixed-above-mobile-nav--elevated",
    );
    expect(offlinePageSource).toContain("min-h-dvh");
    expect(offlinePageSource).toContain("captain-type-label");
    expect(offlinePageSource).not.toContain("text-[10px]");
    expect(offlinePageSource).toContain("{online ? (");
  });

  it("does not cache HTML navigations in the service worker", () => {
    const navStart = serviceWorkerSource.indexOf(
      "if (isNavigation(request)) {",
    );
    expect(navStart).toBeGreaterThan(-1);
    const navBlock = serviceWorkerSource.slice(
      navStart,
      serviceWorkerSource.indexOf(
        "\n  // Never cache Next.js build chunks",
        navStart,
      ),
    );
    expect(navBlock).toContain("fetch(request)");
    expect(navBlock).toContain('caches.match("/offline")');
    expect(navBlock).not.toContain("caches.match(request)");
    expect(navBlock).not.toContain("cache.put");
  });

  it("refreshes Übersicht gold via bar-stats refetch and conditional router.refresh, not reload", () => {
    expect(bridgePageSource).toContain("BridgeHeroLiveGold");
    expect(bridgePageSource).toContain(
      'enabled={personFilter.kind === "all" && showBookDay}',
    );
    expect(bridgeHeroLiveIslandSource).toContain("useBridgeHeroLiveGold");
    expect(bridgeHeroLiveIslandSource).toContain("BridgeKpiSection");
    expect(bridgeHeroLiveHookSource).toContain("useCaptainBarStats");
    expect(bridgeHeroLiveHookSource).toContain("refetch()");
    expect(bridgeHeroLiveHookSource).toContain("router.refresh()");
    expect(bridgeHeroLiveHookSource).toContain("visibilitychange");
    expect(bridgeHeroLiveHookSource).toContain("pageshow");
    expect(bridgeHeroLiveHookSource).toContain(
      'window.addEventListener("focus"',
    );
    expect(bridgeHeroLiveHookSource).not.toContain("location.reload");
    expect(bridgeHeroLiveHookSource).not.toContain(
      "isCaptainStandaloneDisplay",
    );
    expect(bridgeHeroLiveHookSource).not.toContain("display-mode");
    expect(bridgeHeroLiveIslandSource).not.toContain(
      "isCaptainStandaloneDisplay",
    );
    expect(bridgeHeroLiveIslandSource).not.toContain("display-mode");
    expect(pwaProviderSource).not.toContain("useBridgeHeroLiveGold");
    expect(pwaProviderSource).not.toContain("decideBridgeHeroLiveGold");
    expect(pwaProviderSource).not.toContain("router.refresh");
  });
});

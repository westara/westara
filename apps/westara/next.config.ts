import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { resolveDeploymentModeFromEnv } from "../../packages/deployment-shared/src/mode-shared";
import { parseDotenvAssignment } from "./lib/env-root-local-shared";
import { resolveSentryDist } from "./lib/observability/sentry-options-shared";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const appDir = path.dirname(fileURLToPath(import.meta.url));
/** Monorepo root (apps/westara → ../..) — required for correct NFT file tracing. */
const monorepoRoot = path.join(appDir, "../..");

/**
 * Next only auto-loads `.env*` from `apps/westara`. Local SSOT is the repo-root
 * `.env.local` (symlink into this app dir). Fill missing keys so a missing
 * symlink does not crash `authSecret()` with NEXTAUTH_SECRET.
 */
function applyRootEnvLocalIfMissing(): void {
  const envPath = path.join(monorepoRoot, ".env.local");
  if (!existsSync(envPath)) return;
  for (const raw of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const parsed = parseDotenvAssignment(raw);
    if (!parsed || process.env[parsed.key] !== undefined) continue;
    process.env[parsed.key] = parsed.value;
  }
}

applyRootEnvLocalIfMissing();

function readWestaraPackageVersion(): string {
  try {
    const raw = readFileSync(path.join(appDir, "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "";
  } catch {
    return "";
  }
}

/**
 * Deployment id for version skew. Vercel Skew Protection (12h on westara)
 * sets NEXT_DEPLOYMENT_ID and Next copies it onto `deploymentId` during
 * config load. Pin the same value here so a build that only has
 * VERCEL_DEPLOYMENT_ID still hard-reloads on mismatch.
 * Do not hard-code an id: Next throws when it disagrees with NEXT_DEPLOYMENT_ID.
 */
function readWestaraDeploymentId(): string | undefined {
  const fromNext = process.env.NEXT_DEPLOYMENT_ID?.trim();
  if (fromNext) return fromNext;
  if (process.env.VERCEL === "1") {
    const fromVercel = process.env.VERCEL_DEPLOYMENT_ID?.trim();
    if (fromVercel) return fromVercel;
  }
  return undefined;
}

/**
 * Version this commit ships as (scripts/release-version.mjs: env override, tag
 * on HEAD, else next after the latest reachable tag). Empty keeps the constant.
 */
function readWestaraProductVersion(): string {
  try {
    return execFileSync(
      process.execPath,
      [path.join(monorepoRoot, "scripts/release-version.mjs"), "resolve"],
      {
        cwd: monorepoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "inherit"],
      },
    ).trim();
  } catch {
    return "";
  }
}

/** Full Vercel sha, build arg, else `git rev-parse --short=7`. Empty when unavailable. */
function readWestaraGitCommit(): string {
  const vercel = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (vercel) return vercel;
  const buildArg = process.env.WESTARA_GIT_COMMIT?.trim();
  if (buildArg) return buildArg;
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
      cwd: monorepoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/**
 * Standalone is for Docker / Start9 / self-host (`next start` with slim node_modules).
 * Vercel must not use it: monorepo + standalone NFT can fail with
 * ENOENT next-server.js.nft.json (and Vercel already ships its own runtime).
 */
const useStandaloneOutput =
  process.env.NODE_ENV === "production" &&
  process.env.SKIP_STANDALONE_OUTPUT !== "1" &&
  process.env.VERCEL !== "1" &&
  process.env.E2E_SKIP_RATE_LIMITS !== "true";

/**
 * Next 16.3 gzip drain-listener leak — skip in `next dev`, E2E `next start`,
 * and sovereign standalone (where Caddy / Nginx / StartOS compresses at the proxy).
 */
const buildDeploymentMode = resolveDeploymentModeFromEnv({
  deploymentMode: process.env.DEPLOYMENT_MODE,
  sovereignModeFlag: process.env.SOVEREIGN_MODE,
});
const disableNodeGzip =
  process.env.NODE_ENV === "development" ||
  process.env.E2E_SKIP_RATE_LIMITS === "true" ||
  buildDeploymentMode === "sovereign";

const westaraDeploymentId = readWestaraDeploymentId();
const westaraProductVersion = readWestaraProductVersion();

/**
 * CI's quality-mac job sets CI_TYPECHECKED=1 on its build step after `tsc` passed
 * on the same tsconfig, so the build skips its second, identical type check.
 * Vercel and local builds never set it and keep the check.
 */
const skipBuildTypecheck = process.env.CI_TYPECHECKED === "1";

const nextConfig: NextConfig = {
  ...(westaraDeploymentId ? { deploymentId: westaraDeploymentId } : {}),
  ...(skipBuildTypecheck ? { typescript: { ignoreBuildErrors: true } } : {}),
  // About card reads these on the client. The pure helper formats them.
  // Date is the UTC day this config was evaluated (the build). No synthetic sha.
  env: {
    NEXT_PUBLIC_WESTARA_PACKAGE_VERSION: readWestaraPackageVersion(),
    NEXT_PUBLIC_WESTARA_PRODUCT_VERSION: westaraProductVersion,
    NEXT_PUBLIC_WESTARA_BUILD_DATE: new Date().toISOString().slice(0, 10),
    NEXT_PUBLIC_WESTARA_GIT_COMMIT: readWestaraGitCommit(),
    // Browser Sentry cannot read VERCEL_ENV. Inline it so a preview build is
    // not tagged production. Empty off Vercel (local, CI, self-host).
    NEXT_PUBLIC_WESTARA_DEPLOY_ENV: process.env.VERCEL_ENV?.trim() ?? "",
  },
  transpilePackages: [
    "@captain/brand-shared",
    "@captain/deployment-shared",
    "@captain/entitlements-shared",
    "@captain/billing-shared",
    "@captain/marketing-shared",
  ],

  // Trace workspace packages / hoisted deps from monorepo root (pnpm).
  outputFileTracingRoot: monorepoRoot,

  // Do not enable standalone during `next dev` or on Vercel (see useStandaloneOutput).
  ...(useStandaloneOutput ? { output: "standalone" as const } : {}),
  // React Compiler adds a Babel pass on compile. Keep it for production runtime
  // wins; skip in `next dev` so first-route compiles stay fast on modest machines.
  // If a re-render bug appears only on Vercel, reproduce with `pnpm build && pnpm start`.
  reactCompiler: process.env.NODE_ENV === "production",
  // Next 16.3 pipes HTML/RSC through gzip and stacks `drain` on the zlib stream
  // (`MaxListenersExceededWarning` on [Gzip]). Skip Node gzip in `next dev` and
  // E2E `next start` (long Playwright runs otherwise leak until the port dies);
  // production / Vercel still compress at the edge.
  ...(disableNodeGzip ? { compress: false as const } : {}),
  // Next 16 defaults reactDebugChannel to true; its cache-restore fallback calls
  // location.reload() when sessionStorage lacks debug chunks — loops after Fast Refresh.
  experimental: {
    reactDebugChannel: false,
    // Security-upgrade reminders. Does not upgrade the app by itself.
    agentUpgrade: "security",
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "@base-ui/react",
      "@dnd-kit/core",
      "@dnd-kit/sortable",
      "@tanstack/react-table",
    ],
  },
  // Standalone / webpack NFT only. Next 16 Turbopack (Vercel) never applies
  // these globs - Ops sheets ship contents.json via `new URL`.
  // `[docId]` must not appear unescaped (picomatch character class).
  outputFileTracingIncludes: {
    "/api/ops/docs/*": [".generated/in-app-docs/**"],
  },
  // Brand Lab is gone. The brand book lives on brand.westara.io; old staff
  // bookmarks go there permanently instead of ending in a 404.
  async redirects() {
    const destination = "https://brand.westara.io";
    return [
      { source: "/brand-lab", destination, permanent: true },
      { source: "/ops/brand", destination, permanent: true },
      { source: "/ops/brand/:path*", destination, permanent: true },
      { source: "/api/ops/brand/:path*", destination, permanent: true },
    ];
  },
  async rewrites() {
    const afterFiles = [
      {
        source: "/apple-touch-icon.png",
        destination: "/brand/apple-touch-icon.png",
      },
      {
        source: "/apple-touch-icon-precomposed.png",
        destination: "/brand/apple-touch-icon.png",
      },
      // Next 16 static metadata PNGs are served with extension; bare paths still requested.
      {
        source: "/icon",
        destination: "/icon.png",
      },
      {
        source: "/apple-icon",
        destination: "/apple-icon.png",
      },
    ];
    // First-party Umami collect, hosted service only: a self-hosted app never
    // forwards to westara.io. afterFiles runs after the filesystem, so the
    // static public/stats/script.js still wins over this proxy.
    const mode = resolveDeploymentModeFromEnv({
      deploymentMode: process.env.DEPLOYMENT_MODE,
      sovereignModeFlag: process.env.SOVEREIGN_MODE,
    });
    if (mode === "saas") {
      afterFiles.push({
        source: "/stats/:path*",
        destination: "https://stats.westara.io/:path*",
      });
    }
    return { beforeFiles: [], afterFiles, fallback: [] };
  },
  async headers() {
    const opsRobotsHeader = {
      key: "X-Robots-Tag",
      value: "noindex, nofollow, noarchive, nosnippet",
    };

    const securityHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Content-Security-Policy",
        value: [
          "frame-ancestors 'none'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          // Holding logos are /api/logos on this host. https: keeps bank marks
          // and avatar photos, which are arbitrary HTTPS URLs. data: and blob:
          // are profile photos and the crop preview.
          "img-src 'self' data: blob: https:",
        ].join("; "),
      },
      {
        key: "Strict-Transport-Security",
        value: "max-age=15552000; includeSubDomains",
      },
      // First-paint system theme + installed-PWA display (cutover skip).
      {
        key: "Accept-CH",
        value: "Sec-CH-Prefers-Color-Scheme, Sec-CH-Display-Mode",
      },
      {
        key: "Critical-CH",
        value: "Sec-CH-Prefers-Color-Scheme, Sec-CH-Display-Mode",
      },
      {
        key: "Vary",
        value:
          "Accept-Language, Sec-CH-Prefers-Color-Scheme, Sec-CH-Display-Mode",
      },
    ];

    const headers: {
      source: string;
      headers: { key: string; value: string }[];
    }[] = [
      {
        source: "/_next/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/ops",
        headers: [opsRobotsHeader],
      },
      {
        source: "/ops/:path*",
        headers: [opsRobotsHeader],
      },
      {
        source: "/api/ops",
        headers: [opsRobotsHeader],
      },
      {
        source: "/api/ops/:path*",
        headers: [opsRobotsHeader],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];

    // Dev HTML no-store was removed — it interacted with Next.js reactDebugChannel
    // cache detection (transferSize === 0) and amplified post–Fast Refresh reload loops.

    return headers;
  },
};

const nextWithIntl = withNextIntl(nextConfig);

/** Sentry v1: wrap build; source-map upload only when SENTRY_AUTH_TOKEN is set. */
export default withSentryConfig(nextWithIntl, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  release: {
    name: westaraProductVersion || readWestaraPackageVersion() || undefined,
    dist: resolveSentryDist(),
  },
  silent: !process.env.CI,
  // Avoid failing builds / CI without Sentry upload credentials.
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN?.trim(),
  },
  // Tunnel / Vercel cron monitors stay first-party for v1 (health + CRON_FAILURE_WEBHOOK_URL).
  widenClientFileUpload: Boolean(process.env.SENTRY_AUTH_TOKEN?.trim()),
});

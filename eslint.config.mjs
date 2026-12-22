import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** Product app root (after monorepo lift). */
const PRODUCT = "apps/westara";

/** @type {import("eslint").Linter.Config[]} */
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: {
        // App Router apps (no pages/). Include `.` so Vercel Root Directory
        // cwd (apps/westara or apps/marketing-web) still finds ./app —
        // otherwise @next/next/no-html-link-for-pages warns and no-ops.
        rootDir: ["apps/westara/", "apps/marketing-web/", "."],
      },
    },
    rules: {
      // Fail CI on warnings — keeps agent-skill ignores and app fixes from regressing quietly.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  // SaaS layer fences — see docs/saas-layered-architecture.md
  {
    files: [
      `${PRODUCT}/components/**/*.{ts,tsx}`,
      `${PRODUCT}/hooks/**/*.{ts,tsx}`,
      `${PRODUCT}/providers/**/*.{ts,tsx}`,
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "UI must not import server-only modules. Use API routes or client-safe *-shared.ts.",
            },
            {
              name: "stripe",
              message:
                "UI must not import Stripe. Use billing API routes and *-shared presentation helpers.",
            },
            {
              name: "@ai-sdk/xai",
              message:
                "UI must not construct xAI clients. Call /api/ai/* and use @ai-sdk/react hooks only.",
            },
            {
              name: "resend",
              message:
                "UI must not import Resend. Send email from server capabilities only.",
            },
            {
              name: "pg",
              message: "UI must not import pg. Database access is server-only.",
            },
            {
              name: "@neondatabase/serverless",
              message:
                "UI must not import Neon. Database access is server-only.",
            },
            {
              name: "@sentry/nextjs",
              message:
                "UI must use reportException from @/lib/observability/report-exception — do not import @sentry/nextjs.",
            },
          ],
          patterns: [
            {
              group: ["@/lib/db", "@/lib/db/*"],
              message:
                "UI must not import @/lib/db. Use API routes or server components that call domain services.",
            },
            {
              group: ["@/lib/env.server", "@/lib/env.server/*"],
              message:
                "UI must not import env.server (secrets). Use public runtime config only.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [`${PRODUCT}/lib/**/*-shared.ts`, "packages/**/*-shared.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "*-shared.ts must stay client-safe — no server-only. Put DB/secrets in a non-shared server module.",
            },
            {
              name: "resend",
              message: "*-shared.ts must not import Resend.",
            },
            {
              name: "@ai-sdk/xai",
              message: "*-shared.ts must not import xAI SDK.",
            },
            {
              name: "pg",
              message: "*-shared.ts must not import pg.",
            },
            {
              name: "@sentry/nextjs",
              message: "*-shared.ts must not import Sentry SDK.",
            },
          ],
          patterns: [
            {
              group: ["@/lib/db", "@/lib/db/*"],
              message: "*-shared.ts must not import @/lib/db.",
            },
            {
              group: ["@/components", "@/components/*"],
              message:
                "*-shared.ts must not import components. Move shared types into lib/*-shared.ts instead.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [`${PRODUCT}/lib/**/*.{ts,tsx}`],
    ignores: [
      "**/*.test.ts",
      `${PRODUCT}/lib/**/*.test.ts`,
      // Sole allowed vendor adapter import sites.
      `${PRODUCT}/lib/captain/ai/xai-client.ts`,
      `${PRODUCT}/lib/email/resend-client.ts`,
      // Sentry capture helper (init files live at app root, not under lib/).
      `${PRODUCT}/lib/observability/report-exception.ts`,
      // Server-only cron check-ins (captureCheckIn is not in the client/edge builds).
      `${PRODUCT}/lib/observability/with-sentry-cron-monitor.ts`,
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@ai-sdk/xai",
              message:
                "Use createCaptainXaiProvider from @/lib/captain/ai/xai-client — do not import @ai-sdk/xai elsewhere.",
            },
            {
              name: "resend",
              message:
                "Use sendCaptainEmail / getResendClient from @/lib/email/resend-client — do not import resend elsewhere.",
            },
            {
              name: "@sentry/nextjs",
              message:
                "Use reportException from @/lib/observability/report-exception (or sentry.*.config / instrumentation* at app root).",
            },
          ],
          patterns: [
            {
              group: ["@/components", "@/components/*"],
              message:
                "lib must not import @/components (layer inversion). Put shared types in *-shared.ts.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [`${PRODUCT}/app/**/*.{ts,tsx}`],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@ai-sdk/xai",
              message:
                "API/transport must not construct xAI clients. Use createCaptainXaiProvider from @/lib/captain/ai/xai-client.",
            },
            {
              name: "resend",
              message:
                "API/transport must not import Resend. Use sendCaptainEmail from @/lib/email/resend-client.",
            },
            {
              name: "@sentry/nextjs",
              message:
                "Use reportException from @/lib/observability/report-exception — do not import @sentry/nextjs in app routes.",
            },
          ],
        },
      ],
    },
  },
  // Marketing public app — pure packages + Next/React only.
  {
    files: ["apps/marketing-web/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "marketing-web must stay public/static — no server-only modules.",
            },
            {
              name: "stripe",
              message:
                "marketing-web must not import Stripe. Deep-link to Westara product checkout.",
            },
            {
              name: "@ai-sdk/xai",
              message: "marketing-web must not import xAI.",
            },
            {
              name: "resend",
              message: "marketing-web must not import Resend.",
            },
            {
              name: "pg",
              message: "marketing-web must not import pg.",
            },
          ],
          patterns: [
            // Local `@/*` is marketing-web only. Ban climbing into product app.
            {
              group: [
                "../../*",
                "../../**",
                "../../../**",
                "**/lib/captain/**",
                "**/lib/db/**",
                "**/components/captain/**",
                "**/apps/westara/**",
              ],
              message:
                "marketing-web must not import westara product code. Use @captain/*-shared packages only.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [`${PRODUCT}/**/*.{ts,tsx}`, "apps/marketing-web/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='type'][value.value='date']",
          message:
            "Use LocaleDateInput from @/components/ui/german-date-input. Native type=date pickers cannot dismiss after a typed date.",
        },
        {
          selector:
            "JSXAttribute[name.name='type'][value.value='datetime-local']",
          message:
            "Split date + time: LocaleDateInput for the calendar day, type=time for the clock.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Nested Next app build output
    "apps/**/.next/**",
    "**/.generated/**",
    // Unmodified Umami tracker source. The served script is public/stats/script.js.
    "apps/marketing-web/vendor/**",
    // Vendored agent skills (not application source)
    ".agents/**",
    "agent/**",
    "global/**",
    "skills/**",
    // Local prompt workbenches (.git/info/exclude). CommonJS node scripts, not application source.
    ".grok-prompts/**",
    // Playwright artifacts (may not exist until first e2e run)
    "**/test-results/**",
    "**/playwright-report/**",
  ]),
]);

export default eslintConfig;

import { defineConfig } from "drizzle-kit";

import { resolveMigrationDatabaseUrl } from "./apps/westara/lib/db/direct-database-url-shared";

const databaseUrl = resolveMigrationDatabaseUrl(process.env)?.url;
if (!databaseUrl) {
  throw new Error(
    "DIRECT_URL or DATABASE_URL_UNPOOLED is required. Local and CI may use DATABASE_URL when both are unset. Vercel does not fall back.",
  );
}

export default defineConfig({
  schema: [
    "./apps/westara/lib/db/auth-schema.ts",
    "./apps/westara/lib/db/domain-schema.ts",
    "./apps/westara/lib/db/cash-wallet-schema.ts",
    "./apps/westara/lib/db/contract-requests-schema.ts",
    "./apps/westara/lib/db/support-tickets-schema.ts",
    "./apps/westara/lib/db/tradingview-schema.ts",
  ],
  out: "./apps/westara/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
});

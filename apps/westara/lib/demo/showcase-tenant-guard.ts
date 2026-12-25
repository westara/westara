/**
 * Marker guard and CLI for the showcase tenant.
 * Dry-run is the default. Production writes need --execute and --confirm-prod-demo.
 * The catalog demo seed is a different gate and is not used here.
 */

import { tmpdir } from "node:os";
import path from "node:path";

import { parse as parsePgConnectionString } from "pg-connection-string";

import {
  DEMO_E2E_HOST_MARKER,
  DEMO_SEED_ALLOWED_HOSTS,
} from "@/lib/demo/demo-seed-guard-shared";
import { isFixtureDeleteProductionHost } from "@/lib/ops/fixture-cleanup-checks";

import { SHOWCASE_PRICE_LOG_DEFAULT } from "./showcase-price-plan";
import {
  SHOWCASE,
  SHOWCASE_EMAILS,
  SHOWCASE_LEGACY_EMAILS,
  SHOWCASE_PEOPLE,
  type ShowcasePersonKey,
} from "./showcase-tenant-config";

const RETARGET_PARAM = /^(host|hostaddr|options)$/i;

export type ShowcaseHostClass = "local" | "e2e" | "production";

export type ShowcaseArgs = {
  execute: boolean;
  purge: boolean;
  confirmProdDemo: boolean;
  loginOut: string;
  /** Append-only log of inserted price rows. Never a password. */
  priceLog: string;
};

export type ShowcaseMemberRow = {
  email: string;
  householdId: string;
  householdName: string;
  isDemo: boolean;
  role: string;
};

export function showcaseLoginEmails(): string[] {
  return [SHOWCASE_EMAILS.jan, SHOWCASE_EMAILS.lena];
}

export function showcaseAllEmails(): string[] {
  return Object.values(SHOWCASE_EMAILS);
}

export function showcaseAllPurgeEmails(): string[] {
  return [...Object.values(SHOWCASE_EMAILS), ...SHOWCASE_LEGACY_EMAILS];
}

export function showcasePersonForEmail(
  email: string,
): ShowcasePersonKey | null {
  const found = (
    Object.entries(SHOWCASE_EMAILS) as [ShowcasePersonKey, string][]
  ).find(([, value]) => value === email.toLowerCase());
  return found?.[0] ?? null;
}

/** Portable default for `--login-out`. The seed script writes it with mode 600. */
export const SHOWCASE_LOGIN_OUT_DEFAULT = path.join(
  tmpdir(),
  "westara-showcase.login",
);

export function parseShowcaseArgs(argv: readonly string[]): ShowcaseArgs {
  let execute = false;
  let purge = false;
  let confirmProdDemo = false;
  let loginOut = SHOWCASE_LOGIN_OUT_DEFAULT;
  let priceLog = SHOWCASE_PRICE_LOG_DEFAULT;
  for (const arg of argv) {
    if (arg === "--") continue;
    if (arg === "--execute") {
      execute = true;
      continue;
    }
    if (arg === "--purge") {
      purge = true;
      continue;
    }
    if (arg === "--confirm-prod-demo") {
      confirmProdDemo = true;
      continue;
    }
    if (arg === "--login-out") {
      throw new Error("Showcase --login-out needs a path.");
    }
    if (arg.startsWith("--login-out=")) {
      const path = arg.slice("--login-out=".length).trim();
      if (!path) throw new Error("Showcase --login-out needs a path.");
      loginOut = path;
      continue;
    }
    if (arg === "--price-log") {
      throw new Error("Showcase --price-log needs a path.");
    }
    if (arg.startsWith("--price-log=")) {
      const path = arg.slice("--price-log=".length).trim();
      if (!path) throw new Error("Showcase --price-log needs a path.");
      priceLog = path;
      continue;
    }
    throw new Error(`Showcase refused unknown flag ${arg}.`);
  }
  return { execute, purge, confirmProdDemo, loginOut, priceLog };
}

function foldPathFlag(
  argv: readonly string[],
  flag: "--login-out" | "--price-log",
): string[] {
  const folded: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === flag) {
      const path = argv[i + 1];
      if (!path || path.startsWith("--")) {
        throw new Error(`Showcase ${flag} needs a path.`);
      }
      folded.push(`${flag}=${path}`);
      i += 1;
      continue;
    }
    folded.push(arg);
  }
  return folded;
}

/** `--login-out PATH` and `--price-log PATH` are two argv tokens. */
export function parseShowcaseArgv(argv: readonly string[]): ShowcaseArgs {
  const withLogin = foldPathFlag(argv, "--login-out");
  return parseShowcaseArgs(foldPathFlag(withLogin, "--price-log"));
}

function rawHasRetargetParam(raw: string): boolean {
  const query = raw.split("#", 1)[0]?.split("?")[1] ?? "";
  if (!query) return false;
  for (const part of query.split("&")) {
    const name = part.split("=", 1)[0] ?? "";
    if (!name) continue;
    try {
      const decoded = decodeURIComponent(name.replaceAll("+", " "));
      if (RETARGET_PARAM.test(decoded)) return true;
    } catch {
      return true;
    }
  }
  return false;
}

export function classifyShowcaseHost(connectionString: string): {
  hostClass: ShowcaseHostClass;
  host: string;
} {
  const raw = connectionString.trim();
  if (!raw) throw new Error("Showcase database URL is empty.");
  if (!/^postgres(ql)?:\/\//i.test(raw)) {
    throw new Error("Showcase database URL is not a postgres URI.");
  }
  if (rawHasRetargetParam(raw)) {
    throw new Error(
      "Showcase refused host, hostaddr, or options on the database URL.",
    );
  }
  let parsed: ReturnType<typeof parsePgConnectionString>;
  try {
    parsed = parsePgConnectionString(raw);
  } catch {
    throw new Error("Showcase could not parse the database host.");
  }
  for (const key of Object.keys(parsed)) {
    if (/^(hostaddr|options)$/i.test(key)) {
      throw new Error(
        "Showcase refused host, hostaddr, or options on the database URL.",
      );
    }
  }
  const parsedHost = typeof parsed.host === "string" ? parsed.host.trim() : "";
  if (!parsedHost || parsedHost.includes(",") || parsedHost.includes("/")) {
    throw new Error("Showcase refused the database host.");
  }
  const host = parsedHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return { hostClass: "local", host };
  }
  if (host.includes(DEMO_E2E_HOST_MARKER)) {
    const allowed = (DEMO_SEED_ALLOWED_HOSTS as readonly string[]).includes(
      host,
    );
    if (!allowed) throw new Error("Showcase refused the database host.");
    return { hostClass: "e2e", host };
  }
  if (isFixtureDeleteProductionHost(host) || host.length > 0) {
    return { hostClass: "production", host };
  }
  throw new Error("Showcase refused the database host.");
}

export function showcaseWriteAllowed(input: {
  hostClass: ShowcaseHostClass;
  execute: boolean;
  confirmProdDemo: boolean;
}): boolean {
  if (!input.execute) return false;
  if (input.hostClass === "local" || input.hostClass === "e2e") return true;
  return input.confirmProdDemo;
}

/**
 * Shared price rows use the owner URL. A local household must not write
 * them on any other host. Production still needs --confirm-prod-demo.
 */
export function showcasePriceHostAllowed(input: {
  appHostClass: ShowcaseHostClass;
  appHost: string;
  ownerHostClass: ShowcaseHostClass;
  ownerHost: string;
  confirmProdDemo: boolean;
}): boolean {
  if (input.appHostClass === "local") return input.ownerHostClass === "local";
  if (input.appHostClass === "e2e") {
    return input.ownerHostClass === "e2e" && input.ownerHost === input.appHost;
  }
  return (
    input.confirmProdDemo &&
    input.ownerHostClass === "production" &&
    input.ownerHost === input.appHost
  );
}

/**
 * One demo household, exact emails, exact name, is_demo.
 * Anything else refuses and the caller writes nothing.
 */
export function assessShowcaseMembers(
  rows: readonly ShowcaseMemberRow[],
):
  | { ok: true; householdId: string | null; replace: boolean }
  | { ok: false; message: string } {
  if (rows.length === 0) return { ok: true, householdId: null, replace: false };
  const expected = new Set(showcaseAllEmails());
  const legacy = new Set<string>(SHOWCASE_LEGACY_EMAILS);
  const emails = new Set(rows.map((row) => row.email.toLowerCase()));
  for (const email of emails) {
    if (!expected.has(email) && !legacy.has(email)) {
      return { ok: false, message: "Showcase refused an unexpected member." };
    }
  }
  const households = new Set(rows.map((row) => row.householdId));
  if (households.size !== 1) {
    return { ok: false, message: "Showcase refused more than one household." };
  }
  const sample = rows[0];
  if (!sample) {
    return { ok: false, message: "Showcase refused the household." };
  }
  if (sample.householdName !== SHOWCASE.householdName || !sample.isDemo) {
    return {
      ok: false,
      message: "Showcase refused a household that is not the demo marker.",
    };
  }
  for (const req of expected) {
    if (!emails.has(req)) {
      return {
        ok: false,
        message: "Showcase refused a partial demo household.",
      };
    }
  }
  for (const row of rows) {
    const email = row.email.toLowerCase();
    if (legacy.has(email)) {
      if (row.role !== "viewer") {
        return { ok: false, message: "Showcase refused a member role." };
      }
      continue;
    }
    const person = showcasePersonForEmail(email);
    if (!person || row.role !== SHOWCASE_PEOPLE[person].role) {
      return { ok: false, message: "Showcase refused a member role." };
    }
  }
  return { ok: true, householdId: sample.householdId, replace: true };
}

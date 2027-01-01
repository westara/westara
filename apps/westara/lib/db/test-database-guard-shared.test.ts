import { afterEach, describe, expect, it, vi } from "vitest";

import {
  blankRemoteDatabaseUrls,
  remoteDatabaseNotice,
} from "./test-database-guard-shared";

const LOCAL = "postgresql://u:p@localhost:5432/db";
const REMOTE = "postgresql://u:s3cret@db.example.invalid/db";
const NAMES = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "DIRECT_URL",
  "DATABASE_SERVICE_URL",
];

const envWith = (values: Record<string, string>) =>
  ({ ...values }) as unknown as NodeJS.ProcessEnv;

describe("blankRemoteDatabaseUrls", () => {
  it.each([
    LOCAL,
    "postgres://u:p@127.0.0.1:5433/db",
    "postgresql://u:p@[::1]:5432/db",
    "postgresql://u:p@LOCALHOST/db?sslmode=disable",
    `DATABASE_URL="${LOCAL}"`,
  ])("keeps a local address: %s", (url) => {
    const env = envWith({ DATABASE_URL: url });
    expect(blankRemoteDatabaseUrls(env)).toEqual([]);
    expect(env.DATABASE_URL).toBe(url);
  });

  it.each([
    REMOTE,
    `DATABASE_URL=${REMOTE}`,
    "postgresql://u:p@localhost.example.invalid/db",
    "postgresql://localhost:p@db.example.invalid/db",
    "postgresql://u:p@localhost/db?host=db.example.invalid",
    "postgresql:///db",
    "not a url",
  ])("blanks anything else: %s", (url) => {
    const env = envWith({ DATABASE_URL: url });
    expect(blankRemoteDatabaseUrls(env)).toEqual(["DATABASE_URL"]);
    expect(env.DATABASE_URL).toBe("");
  });

  it("leaves empty and missing names alone", () => {
    const env = envWith({ DATABASE_URL: "", DIRECT_URL: "  " });
    expect(blankRemoteDatabaseUrls(env)).toEqual([]);
    expect(env).toEqual({ DATABASE_URL: "", DIRECT_URL: "  " });
  });

  // The service address wins over the runtime one, so a local DATABASE_URL
  // alone would still let writes through.
  it("checks each name alone", () => {
    const env = envWith({
      DATABASE_URL: LOCAL,
      DATABASE_URL_UNPOOLED: REMOTE,
      DIRECT_URL: REMOTE,
      DATABASE_SERVICE_URL: REMOTE,
    });
    expect(blankRemoteDatabaseUrls(env)).toEqual(NAMES.slice(1));
    expect(env).toEqual({
      DATABASE_URL: LOCAL,
      DATABASE_URL_UNPOOLED: "",
      DIRECT_URL: "",
      DATABASE_SERVICE_URL: "",
    });
  });

  it("names the variables and never the address", () => {
    const notice = remoteDatabaseNotice(["DATABASE_URL", "DIRECT_URL"]);
    expect(notice).toContain("DATABASE_URL, DIRECT_URL");
    expect(notice).not.toMatch(/postgres(ql)?:|example|s3cret/);
  });
});

describe("the vitest configs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it.each([
    ["vitest.config", () => import("../../vitest.config")],
    ["vitest.unit.config", () => import("../../vitest.unit.config")],
  ])("%s blanks remote addresses and says so once", async (_name, load) => {
    for (const name of NAMES) vi.stubEnv(name, REMOTE);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.resetModules();
    await load();
    expect(NAMES.map((name) => process.env[name])).toEqual(["", "", "", ""]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(remoteDatabaseNotice(NAMES));
  });
});

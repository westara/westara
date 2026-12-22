import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "@/lib/logger";

import {
  attachPoolErrorHandler,
  resetPoolRegistryForTests,
} from "./connection";

describe("attachPoolErrorHandler", () => {
  afterEach(() => {
    resetPoolRegistryForTests();
    vi.restoreAllMocks();
  });

  it("logs idle admin terminate as warn and does not throw", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const pool = new EventEmitter();

    attachPoolErrorHandler(
      pool as never,
      "postgresql://neondb_owner:s3cret@ep-example.neon.tech/neondb",
    );

    const err = Object.assign(
      new Error("terminating connection due to administrator command"),
      { code: "57P01" },
    );
    expect(() => pool.emit("error", err)).not.toThrow();

    expect(warn).toHaveBeenCalledWith(
      "db.pool.idle_client_terminated",
      expect.objectContaining({
        host: "ep-example.neon.tech/neondb",
        code: "57P01",
      }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("logs unexpected pool errors at error level", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const pool = new EventEmitter();

    attachPoolErrorHandler(pool as never, "postgresql://u:p@localhost:5432/db");

    pool.emit("error", new Error("disk I/O error"));

    expect(error).toHaveBeenCalledWith(
      "db.pool.client_error",
      expect.objectContaining({ message: "disk I/O error" }),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs a SQLSTATE from the cause when the pool error message is empty", () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const pool = new EventEmitter();

    attachPoolErrorHandler(
      pool as never,
      "postgresql://neondb_owner:s3cret@ep-example.neon.tech/neondb",
    );

    const err = new Error("");
    err.cause = Object.assign(
      new Error("password authentication failed for user neondb_owner"),
      { code: "28P01" },
    );
    pool.emit("error", err);

    expect(error).toHaveBeenCalledWith(
      "db.pool.client_error",
      expect.objectContaining({
        host: "ep-example.neon.tech/neondb",
        code: "28P01",
      }),
    );
    const meta = error.mock.calls[0]?.[1] as {
      message?: string;
      host?: string;
    };
    expect(meta.host).not.toMatch(/s3cret/);
    expect(meta.message).toBe(
      "password authentication failed for user neondb_owner",
    );
  });

  it("warns on a bare Neon socket event instead of an empty error", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const pool = new EventEmitter();

    attachPoolErrorHandler(pool as never, "postgresql://u:p@localhost:5432/db");
    pool.emit("error", new Event("error"));

    expect(warn).toHaveBeenCalledWith(
      "db.pool.idle_client_terminated",
      expect.objectContaining({
        code: "ECONNRESET",
        message: "driver socket error",
      }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("treats Neon 08P01 server conn crashed as idle warn", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const pool = new EventEmitter();

    attachPoolErrorHandler(
      pool as never,
      "postgresql://captain_app:x@ep-x-pooler.neon.tech/neondb",
    );

    const err = Object.assign(new Error("server conn crashed?"), {
      code: "08P01",
    });
    expect(() => pool.emit("error", err)).not.toThrow();

    expect(warn).toHaveBeenCalledWith(
      "db.pool.idle_client_terminated",
      expect.objectContaining({ code: "08P01" }),
    );
    expect(error).not.toHaveBeenCalled();
  });
});

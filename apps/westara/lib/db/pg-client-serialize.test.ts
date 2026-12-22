import { EventEmitter } from "node:events";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";

import { serializePgClient, wrapPgPoolConnect } from "./pg-client-serialize";

type QueryResult = { rows: unknown[] };

function createMockClient() {
  let inFlight = 0;
  let maxInFlight = 0;
  const query = vi.fn(async (): Promise<QueryResult> => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 10));
    inFlight -= 1;
    return { rows: [] };
  });

  return {
    client: { query } as unknown as import("pg").PoolClient,
    getMaxInFlight: () => maxInFlight,
    query,
  };
}

describe("serializePgClient", () => {
  it("runs overlapping client.query calls sequentially", async () => {
    const mock = createMockClient();
    const client = serializePgClient(mock.client);

    await Promise.all([
      client.query("SELECT 1"),
      client.query("SELECT 2"),
      client.query("SELECT 3"),
    ]);

    expect(mock.getMaxInFlight()).toBe(1);
    expect(mock.query).toHaveBeenCalledTimes(3);
  });

  it("rejects Neon socket events as connection errors", async () => {
    const query = vi.fn(async () => {
      throw new Event("error");
    });
    const client = serializePgClient({
      query,
    } as unknown as import("pg").PoolClient);

    await expect(client.query("begin")).rejects.toMatchObject({
      message: "Connection terminated unexpectedly",
      code: "ECONNRESET",
    });
  });
});

describe("wrapPgPoolConnect", () => {
  it("keeps a checked-out client from crashing on a socket event and releases a leaked checkout", async () => {
    const release = vi.fn();
    const client = new EventEmitter() as pg.PoolClient;
    client.release = release;

    const pool = new EventEmitter() as pg.Pool;
    pool.connect = vi.fn() as pg.Pool["connect"];
    wrapPgPoolConnect(pool);
    pool.emit("acquire", client);
    await new Promise((resolve) => process.nextTick(resolve));

    expect(() => client.emit("error", new Event("error"))).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
    expect(release).toHaveBeenCalledTimes(1);

    client.release(new Error("drizzle finally"));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("does not release a newer checkout when an older socket error settles", async () => {
    const release = vi.fn();
    const client = new EventEmitter() as pg.PoolClient;
    client.release = release;

    const pool = new EventEmitter() as pg.Pool;
    pool.connect = vi.fn() as pg.Pool["connect"];
    wrapPgPoolConnect(pool);
    pool.emit("acquire", client);
    await new Promise((resolve) => process.nextTick(resolve));

    client.emit("error", new Event("error"));
    const nextRelease = vi.fn();
    client.release = nextRelease;
    await new Promise((resolve) => setImmediate(resolve));

    expect(release).not.toHaveBeenCalled();
    expect(nextRelease).not.toHaveBeenCalled();
  });
});

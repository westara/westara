import type pg from "pg";

import {
  driverSocketError,
  isDriverSocketEvent,
} from "@/lib/db/pool-config-shared";

const guardedClients = new WeakSet<object>();

type ReleaseFn = (err?: Error | boolean) => void;

/**
 * pg@9 removes implicit per-client query queuing. Drizzle transactions (and
 * Promise.all inside withUserDb) can overlap client.query() calls on one
 * PoolClient — serialize them to stay compatible through pg@8 and beyond.
 * Neon socket failures arrive as DOM events; turn those into Errors so
 * Drizzle’s cause chain stays retriable.
 */
export function serializePgClient(client: pg.PoolClient): pg.PoolClient {
  let tail = Promise.resolve();
  const query = client.query.bind(client);

  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "query") {
        return (...args: Parameters<typeof query>) => {
          const run = tail.then(() =>
            Promise.resolve(query(...args)).catch((err: unknown) => {
              throw normalizeQueryRejection(err);
            }),
          );
          tail = run.then(
            () => undefined,
            () => undefined,
          );
          return run;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function"
        ? (value as (...a: never[]) => unknown).bind(target)
        : value;
    },
  });
}

function normalizeQueryRejection(err: unknown): unknown {
  if (isDriverSocketEvent(err)) return driverSocketError(err);
  if (err instanceof Error && /^Unhandled error\./.test(err.message)) {
    return driverSocketError(err);
  }
  return err;
}

/**
 * Checked-out clients have no pg error listener (the pool removes it on
 * acquire). Neon then emits a DOM event: Node throws `Unhandled error. ()`
 * and Drizzle’s `BEGIN` sits outside try/finally, so the client is never
 * released and the pool fills up.
 */
function armCheckedOutClient(client: pg.PoolClient): void {
  if (!guardedClients.has(client)) {
    guardedClients.add(client);
    client.on("error", (err: Error) => {
      const failure = normalizeQueryRejection(err);
      const error =
        failure instanceof Error
          ? failure
          : new Error("Connection terminated unexpectedly");
      // Capture this checkout's release. A later acquire replaces it; calling
      // the new one would free a client another request is using.
      const expected = client.release as ReleaseFn | undefined;
      // After the in-flight query rejects. Drizzle releases on a failed body;
      // a failed BEGIN never does.
      setImmediate(() => {
        if (
          !expected ||
          client.release !== expected ||
          !isCaptainRelease(expected)
        ) {
          return;
        }
        try {
          expected(error);
        } catch {
          // Pool already removed the client.
        }
      });
    });
  }
  process.nextTick(() => wrapCheckoutRelease(client));
}

function isCaptainRelease(release: ReleaseFn): boolean {
  return (release as { __captainWrapped?: boolean }).__captainWrapped === true;
}

/** One-shot per checkout. The pool assigns a fresh `release` on every acquire. */
function wrapCheckoutRelease(client: pg.PoolClient): void {
  const current = client.release as ReleaseFn | undefined;
  if (!current || isCaptainRelease(current)) return;
  let done = false;
  const wrapped: ReleaseFn & { __captainWrapped?: boolean } = (err) => {
    if (done) return;
    done = true;
    current(err);
  };
  wrapped.__captainWrapped = true;
  client.release = wrapped;
}

/** Wrap pool.connect() so checked-out clients serialize overlapping queries. */
export function wrapPgPoolConnect(pool: pg.Pool): pg.Pool {
  pool.on("acquire", (client: pg.PoolClient) => {
    armCheckedOutClient(client);
  });
  const originalConnect = pool.connect.bind(pool);
  pool.connect = ((...args: unknown[]) => {
    const callback = args.find((arg) => typeof arg === "function");
    if (callback) {
      return originalConnect(...(args as Parameters<typeof originalConnect>));
    }
    return originalConnect().then(serializePgClient);
  }) as typeof pool.connect;
  return pool;
}

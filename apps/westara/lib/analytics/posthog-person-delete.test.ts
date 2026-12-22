import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type Exec = (q: unknown) => Promise<unknown>;
const execute = vi.fn<Exec>();
vi.mock("@/lib/db", () => ({
  withOwnerDb: vi.fn(async (fn: (db: { execute: Exec }) => unknown) =>
    fn({ execute }),
  ),
}));

import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  deletePosthogPersonsForAccount,
  retryQueuedPosthogDeletions,
} from "@/lib/analytics/posthog-person-delete";
import { posthogDistinctId } from "@/lib/analytics/posthog-shared";

const dialect = new PgDialect();
const q = (call: unknown[]) => dialect.sqlToQuery(call[0] as SQL);

const USER = "8f0b2d0e-1111-4c4c-9999-123456789abc";
const HH = "11111111-2222-4333-8444-555555555555";
const ok = () =>
  new Response(
    JSON.stringify({ persons_queued_for_deletion: 1, deletion_errors: [] }),
    {
      status: 202,
    },
  );

describe("deletePosthogPersonsForAccount", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    execute.mockReset().mockResolvedValue({ rows: [] });
    vi.stubEnv("POSTHOG_API_KEY", "phc_test");
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "phx_test");
    vi.stubEnv("POSTHOG_PROJECT_ID", "123");
    vi.stubEnv("POSTHOG_API_HOST", "");
    vi.stubEnv("POSTHOG_DISTINCT_ID_SALT", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("calls EU bulk_delete with hashed distinct_ids and delete_events", async () => {
    fetchMock.mockResolvedValue(ok());
    const r = await deletePosthogPersonsForAccount({
      userId: USER,
      householdIds: [HH],
    });
    expect(r).toEqual({ outcome: "ok", queued: false });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://eu.posthog.com/api/projects/123/persons/bulk_delete/",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      distinct_ids: [
        posthogDistinctId("user", USER),
        posthogDistinctId("household", HH),
      ],
      delete_events: true,
    });
    expect(String(init.body)).not.toContain(USER);
    expect(execute).not.toHaveBeenCalled();
  });

  it("household-only delete sends only the h_ id", async () => {
    fetchMock.mockResolvedValue(ok());
    await deletePosthogPersonsForAccount({ userId: null, householdIds: [HH] });
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body),
    );
    expect(body.distinct_ids).toEqual([posthogDistinctId("household", HH)]);
  });

  it("queues hashed ids when PostHog returns 500, without throwing", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 500 }));
    await expect(
      deletePosthogPersonsForAccount({ userId: USER }),
    ).resolves.toEqual({
      outcome: "failed",
      queued: true,
    });
    const query = q(execute.mock.calls[0]);
    expect(query.sql).toContain("insert into posthog_deletion_queue");
    expect(query.params).toContain(posthogDistinctId("user", USER));
    expect(query.params).toContain("failed");
    expect(JSON.stringify(query.params)).not.toContain(USER);
  });

  it("queues when 202 carries deletion_errors", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ deletion_errors: [{ person_uuid: "x", step: "s" }] }),
        {
          status: 202,
        },
      ),
    );
    const r = await deletePosthogPersonsForAccount({ userId: USER });
    expect(r).toEqual({ outcome: "failed", queued: true });
  });

  it("queues on network error", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network"));
    const r = await deletePosthogPersonsForAccount({ userId: USER });
    expect(r).toEqual({ outcome: "failed", queued: true });
  });

  it("queues as skipped when capture is on but delete creds are missing", async () => {
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "");
    const r = await deletePosthogPersonsForAccount({ userId: USER });
    expect(r).toEqual({ outcome: "skipped", queued: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(q(execute.mock.calls[0]).params).toContain("skipped");
  });

  it("does nothing when PostHog is not configured at all", async () => {
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "");
    vi.stubEnv("POSTHOG_API_KEY", "");
    const r = await deletePosthogPersonsForAccount({ userId: USER });
    expect(r).toEqual({ outcome: "skipped", queued: false });
    expect(execute).not.toHaveBeenCalled();
  });

  it("never throws even if the queue insert fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 500 }));
    execute.mockRejectedValueOnce(new Error("db down"));
    await expect(
      deletePosthogPersonsForAccount({ userId: USER }),
    ).resolves.toEqual({
      outcome: "failed",
      queued: false,
    });
  });
});

describe("retryQueuedPosthogDeletions", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    execute.mockReset();
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "phx_test");
    vi.stubEnv("POSTHOG_PROJECT_ID", "123");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("deletes the row on success and backs off on failure", async () => {
    // The claim counts the attempt, so the rows come back with the new count.
    execute
      .mockResolvedValueOnce({
        rows: [
          { id: 1, distinct_ids: ["u_a"], attempts: 1 },
          { id: 2, distinct_ids: ["u_b"], attempts: 10 },
        ],
      })
      .mockResolvedValue({ rows: [] });
    fetchMock
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(new Response("no", { status: 503 }));
    const r = await retryQueuedPosthogDeletions();
    expect(r).toEqual({
      due: 2,
      deleted: 1,
      failed: 1,
      skipped: 0,
      alerting: 1,
    });
    const del = q(execute.mock.calls[1]);
    expect(del.sql).toContain("delete from posthog_deletion_queue");
    expect(del.params).toEqual([1]);
    const upd = q(execute.mock.calls[2]);
    expect(upd.sql).toContain("update posthog_deletion_queue");
    // The attempt count was already applied by the claim, so the re-schedule
    // only writes the reason, the status and the next attempt.
    expect(upd.sql).not.toContain("attempts =");
    expect(upd.params).toContain(503);
    expect(upd.params).toContain("failed");
  });

  it("claims the due rows in one statement, so two cron runs cannot share a row", async () => {
    execute
      .mockResolvedValueOnce({
        rows: [{ id: 1, distinct_ids: ["u_a"], attempts: 1 }],
      })
      .mockResolvedValue({ rows: [] });
    fetchMock.mockResolvedValueOnce(ok());
    await retryQueuedPosthogDeletions();
    const claim = q(execute.mock.calls[0] as unknown[]);
    // One statement takes the rows, counts the attempt and pushes the next
    // attempt out. A plain select would let two runs read the same row.
    expect(claim.sql).toContain("update posthog_deletion_queue");
    expect(claim.sql).toContain("for update skip locked");
    expect(claim.sql).toContain("attempts = attempts + 1");
    expect(claim.sql).toContain("returning");
    // The claim is not a separate select.
    expect(claim.sql).not.toContain("select id, distinct_ids, attempts from");
  });

  it("keeps rows as skipped while creds are missing", async () => {
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "");
    execute
      .mockResolvedValueOnce({
        rows: [{ id: 3, distinct_ids: ["u_c"], attempts: 0 }],
      })
      .mockResolvedValue({ rows: [] });
    const r = await retryQueuedPosthogDeletions();
    expect(r.skipped).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

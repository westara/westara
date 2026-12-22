import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withOwnerDb = vi.fn();

vi.mock("@/lib/db", () => ({
  withOwnerDb: (...args: unknown[]) => withOwnerDb(...args),
}));

import {
  getNotesOptInDetail,
  getNotesOptInOverview,
} from "@/lib/ops/notes-opt-in-overview";

const USER = "11111111-1111-4111-8111-111111111111";

function columnNames(
  node: unknown,
  found: string[] = [],
  seen = new Set<unknown>(),
): string[] {
  if (!node || typeof node !== "object" || seen.has(node)) return found;
  seen.add(node);
  const record = node as {
    name?: unknown;
    table?: unknown;
    queryChunks?: unknown;
  };
  if (typeof record.name === "string" && record.table) found.push(record.name);
  if (Array.isArray(record.queryChunks)) {
    for (const chunk of record.queryChunks) columnNames(chunk, found, seen);
  }
  return found;
}

function chain(result: unknown, wheres: unknown[]) {
  const self = new Proxy(function query() {}, {
    get(_target, prop) {
      if (prop === "then") {
        return (
          onFulfilled: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(onFulfilled, onRejected);
      }
      return (...args: unknown[]) => {
        if (prop === "where") wheres.push(args[0]);
        return self;
      };
    },
    apply() {
      return self;
    },
  });
  return self;
}

describe("getNotesOptInDetail audit query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads notes audit rows by user_id and drops ip and user agent", async () => {
    const wheres: unknown[] = [];
    let selects = 0;
    withOwnerDb.mockImplementation(async (fn: (db: unknown) => unknown) =>
      fn({
        select: () => {
          selects += 1;
          if (selects === 1) {
            return chain(
              [
                {
                  userId: USER,
                  status: "confirmed",
                  consentVersion: "notes-v2",
                  confirmMethod: "in_app_verified",
                  source: "signup",
                  optedInAt: new Date("2026-09-28T00:00:00.000Z"),
                  confirmedAt: new Date("2026-09-28T01:00:00.000Z"),
                  withdrawnAt: null,
                  policyVersion: "2026-10-03",
                  checkboxText: "the sentence",
                  email: "erika@example.com",
                },
              ],
              wheres,
            );
          }
          return chain(
            [
              {
                createdAt: new Date("2026-09-28T01:00:00.000Z"),
                action: "comms.email_confirm",
                metadata: {
                  status: "confirmed",
                  source: "signup",
                  consentVersion: "notes-v2",
                  confirmMethod: "in_app_verified",
                  ipHash: "secret",
                  userAgent: "Mozilla",
                },
              },
            ],
            wheres,
          );
        },
      }),
    );

    const detail = await getNotesOptInDetail(USER);
    expect(detail?.email).toBe("erika@example.com");
    expect(detail?.audit).toEqual([
      {
        at: "2026-09-28T01:00:00.000Z",
        action: "comms.email_confirm",
        status: "confirmed",
        source: "signup",
        consentVersion: "notes-v2",
        confirmMethod: "in_app_verified",
      },
    ]);
    expect(JSON.stringify(detail?.audit)).not.toMatch(/secret|Mozilla/);

    const auditWhere = wheres.find((clause) =>
      columnNames(clause).includes("action"),
    );
    expect(columnNames(auditWhere)).toEqual(
      expect.arrayContaining(["user_id", "action"]),
    );
    expect(columnNames(auditWhere)).not.toContain("entity_id");
  });
});

describe("getNotesOptInOverview", () => {
  it("pages the list in SQL and does not load every row", async () => {
    const calls: {
      methods: string[];
      limit?: number;
      offset?: number;
    }[] = [];

    function resultFor(call: (typeof calls)[number]) {
      if (call.methods.includes("groupBy")) return [];
      if (call.limit == null) return [{ n: 60 }];
      if (call.limit === 25 && call.offset === 25) {
        return [
          {
            userId: USER,
            status: "pending",
            consentVersion: "notes-v2",
            confirmMethod: null,
            source: "profile",
            optedInAt: new Date("2026-09-30T00:00:00.000Z"),
            confirmedAt: null,
            withdrawnAt: null,
            policyVersion: "2026-10-03",
          },
        ];
      }
      return [];
    }

    withOwnerDb.mockImplementation(async (fn: (db: unknown) => unknown) =>
      fn({
        select: () => {
          const call: (typeof calls)[number] = { methods: [] };
          calls.push(call);
          const self = new Proxy(function query() {}, {
            get(_target, prop) {
              if (prop === "then") {
                return (
                  onFulfilled: (value: unknown) => unknown,
                  onRejected?: (reason: unknown) => unknown,
                ) =>
                  Promise.resolve(resultFor(call)).then(
                    onFulfilled,
                    onRejected,
                  );
              }
              return (...args: unknown[]) => {
                call.methods.push(String(prop));
                if (prop === "limit") call.limit = Number(args[0]);
                if (prop === "offset") call.offset = Number(args[0]);
                return self;
              };
            },
            apply() {
              return self;
            },
          });
          return self;
        },
      }),
    );

    const overview = await getNotesOptInOverview({ page: 2 });
    expect(overview.page).toBe(2);
    expect(overview.pageCount).toBe(3);
    expect(overview.pageSize).toBe(25);
    expect(overview.entries.map((entry) => entry.userId)).toEqual([USER]);
    expect(JSON.stringify(overview.entries)).not.toMatch(/@/);

    const paged = calls.filter((call) => call.offset != null);
    expect(paged).toEqual([expect.objectContaining({ limit: 25, offset: 25 })]);
    for (const call of calls) {
      const bounded =
        call.methods.includes("groupBy") ||
        call.limit != null ||
        (call.limit == null && !call.methods.includes("orderBy"));
      expect(bounded).toBe(true);
    }
  });
});

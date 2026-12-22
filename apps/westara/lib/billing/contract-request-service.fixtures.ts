/** Shared test doubles for contract-request-service tests. */
import { vi } from "vitest";
import type {
  ContractEmailMatch,
  ContractMailPort,
  ContractPaidInvoice,
  ContractRequestDeps,
  ContractRequestPatch,
  ContractRequestStorePort,
  ContractStripePort,
  NewContractRequest,
  StoredContractRequest,
} from "@/lib/billing/contract-request-service";
import {
  processContractRequest,
  submitContractRequest,
} from "@/lib/billing/contract-request-service";
import { contractRequestInputSchema } from "@/lib/billing/contract-request-shared";

export const NOW = new Date("2026-09-27T10:00:00Z");

export const NO_MATCH: ContractEmailMatch = {
  role: "none",
  userId: null,
  householdId: null,
  ambiguous: false,
  paymentMethod: null,
  stripeSubscriptionId: null,
  btcpayInvoiceId: null,
};

export const OWNER: ContractEmailMatch = {
  role: "owner",
  userId: "11111111-1111-4111-8111-111111111111",
  householdId: "22222222-2222-4222-8222-222222222222",
  ambiguous: false,
  paymentMethod: "stripe",
  stripeSubscriptionId: "sub_from_db_row",
  btcpayInvoiceId: null,
};

type MemRow = StoredContractRequest & {
  key: string;
  executionClaimedAt: Date | null;
  objectionOutcome: string | null;
  stripeApplyAt?: Date | null;
  contractEndAt?: Date | null;
};

export function memoryStore(match: ContractEmailMatch = NO_MATCH) {
  const rows = new Map<string, MemRow>();
  const patches: ContractRequestPatch[] = [];
  const audits: Parameters<ContractRequestStorePort["audit"]>[0][] = [];
  let n = 0;
  const store: ContractRequestStorePort = {
    async insertIfAbsent(input: NewContractRequest) {
      for (const row of rows.values()) {
        if (row.key === input.idempotencyKey) return { row, created: false };
      }
      n += 1;
      const id = `0000000${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
      const row: MemRow = {
        id,
        key: input.idempotencyKey,
        type: input.type,
        kind: input.kind,
        name: input.name,
        email: input.email,
        confirmationEmail: input.confirmationEmail,
        planHint: input.planHint,
        contractRef: input.contractRef,
        requestedDate: input.requestedDate,
        orderDate: input.orderDate,
        reason: input.reason,
        locale: input.locale,
        submittedAt: input.submittedAt,
        status: "received",
        notes: input.notes,
        matchedSubscriptionId: null,
        stripeAction: null,
        refundAmountCents: null,
        objectedAt: null,
        executedAt: null,
        executionClaimedAt: null,
        objectionOutcome: null,
      };
      rows.set(id, row);
      return { row, created: true };
    },
    async findById(id) {
      const row = rows.get(id);
      return row ? { ...row } : null;
    },
    async update(id, patch) {
      patches.push(patch);
      const row = rows.get(id);
      if (!row) return;
      const next = { ...row } as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) next[k] = v;
      }
      rows.set(id, next as MemRow);
    },
    matchEmail: vi.fn(async () => match),
    latestConsent: vi.fn(async () => null),
    async claimExecution(id, actorUserId, at) {
      const row = rows.get(id);
      if (!row) return null;
      if (
        row.status !== "pending_review" ||
        row.objectedAt ||
        row.executedAt ||
        row.executionClaimedAt
      ) {
        return null;
      }
      const next = { ...row, executionClaimedAt: at };
      rows.set(id, next);
      void actorUserId;
      return { ...next };
    },
    async recordObjection(id, at) {
      const row = rows.get(id);
      if (!row || row.objectedAt) return false;
      rows.set(id, { ...row, objectedAt: at });
      return true;
    },
    async updateIfNotObjected(id, patch) {
      const row = rows.get(id);
      if (!row || row.objectedAt) return false;
      await store.update(id, patch);
      return true;
    },
    async listDeferredDue(now) {
      return [...rows.values()]
        .filter(
          (r) =>
            r.stripeAction?.startsWith("deferred_") &&
            r.stripeApplyAt &&
            r.stripeApplyAt.getTime() <= now.getTime() &&
            !r.objectedAt,
        )
        .map((r) => ({ ...r }));
    },
    async claimDeferredApply(id, at) {
      const row = rows.get(id);
      if (
        !row?.stripeApplyAt ||
        !row.stripeAction?.startsWith("deferred_") ||
        row.objectedAt ||
        row.executionClaimedAt
      ) {
        return null;
      }
      const next = { ...row, executionClaimedAt: at };
      rows.set(id, next);
      return { ...next };
    },
    async findLateRefundCandidates(subscriptionId) {
      return [...rows.values()]
        .filter(
          (r) =>
            r.type === "cancel" &&
            r.matchedSubscriptionId === subscriptionId &&
            r.stripeApplyAt &&
            r.contractEndAt &&
            !r.objectedAt,
        )
        .map((r) => ({ ...r }));
    },
    audit: vi.fn(async (entry) => {
      audits.push(entry);
    }),
  };
  return { store, rows, patches, audits };
}

export type StripeMock = ContractStripePort & {
  calls: string[];
  /** Every write-ish method (retrieve excluded). */
  writes: () => number;
  /** Every method incl. retrieve / listPayments. */
  total: () => number;
};

export function stripeMock(
  over: Partial<Awaited<ReturnType<ContractStripePort["retrieve"]>>> = {},
): StripeMock {
  const calls: string[] = [];
  const m = {
    calls,
    retrieve: vi.fn(async (id: string) => ({
      id,
      status: "active",
      cancelAtPeriodEnd: false,
      periodEnd: new Date("2026-10-20T08:00:00Z"),
      startedAt: new Date("2026-09-20T08:00:00Z"),
      billingAnchorAt: null as Date | null,
      interval: "month" as const,
      trialEnd: null,
      currentPeriodStart: new Date("2026-09-20T08:00:00Z"),
      currentPeriodPriceCents: 999,
      currency: "eur",
      ...over,
    })),
    setCancelAtPeriodEnd: vi.fn(async (_id: string, key: string) => {
      calls.push(`period_end:${key}`);
      return { endAt: new Date("2026-10-20T08:00:00Z") };
    }),
    setCancelAt: vi.fn(async (_id: string, at: Date, key: string) => {
      calls.push(`cancel_at:${key}`);
      return { endAt: at };
    }),
    revertCancel: vi.fn(
      async (_id: string, mode: "period_end" | "cancel_at", key: string) => {
        calls.push(`revert:${mode}:${key}`);
      },
    ),
    cancelNow: vi.fn(async (_id: string, key: string) => {
      calls.push(`cancel_now:${key}`);
    }),
    listPayments: vi.fn(async () => [
      { amountPaidCents: 999, refundedCents: 0, currency: "eur" },
    ]),
    listPaidInvoices: vi.fn(async (): Promise<ContractPaidInvoice[]> => []),
    refundInvoiceInFull: vi.fn(
      async (i: { invoiceId: string; idempotencyKey: string }) => {
        calls.push(`refund:${i.invoiceId}:${i.idempotencyKey}`);
        return { creditNoteId: `cn_${i.invoiceId}` };
      },
    ),
  };
  const writeFns = [
    m.setCancelAtPeriodEnd,
    m.setCancelAt,
    m.revertCancel,
    m.cancelNow,
    m.refundInvoiceInFull,
  ];
  return {
    ...m,
    writes: () => writeFns.reduce((a, f) => a + f.mock.calls.length, 0),
    total: () =>
      [...writeFns, m.retrieve, m.listPayments].reduce(
        (a, f) => a + f.mock.calls.length,
        0,
      ),
  };
}

export function mailMock(): ContractMailPort & {
  receipts: Parameters<ContractMailPort["sendReceipt"]>[0][];
  support: Parameters<ContractMailPort["sendSupport"]>[0][];
  notices: Parameters<ContractMailPort["sendLateRefundNotice"]>[0][];
} {
  const receipts: Parameters<ContractMailPort["sendReceipt"]>[0][] = [];
  const support: Parameters<ContractMailPort["sendSupport"]>[0][] = [];
  const notices: Parameters<ContractMailPort["sendLateRefundNotice"]>[0][] = [];
  return {
    receipts,
    support,
    notices,
    sendLateRefundNotice: vi.fn(async (i) => {
      notices.push(i);
      return true;
    }),
    sendReceipt: vi.fn(async (i) => {
      receipts.push(i);
      return true;
    }),
    sendSupport: vi.fn(async (i) => {
      support.push(i);
      return true;
    }),
  };
}

export function deps(
  store: ContractRequestStorePort,
  stripe: ContractStripePort | null,
  mail: ContractMailPort,
): ContractRequestDeps {
  return {
    store,
    stripe,
    mail,
    calculateRefund: ({ payments }) => ({
      method: "full_refund",
      currency: payments[0]?.currency ?? null,
      totalPaidCents: 999,
      proRataValueCents: 100,
      wertersatzCents: 0,
      refundCents: 999,
      daysUsed: 7,
      daysInPeriod: 30,
      paidServiceStart: null,
      receivedAt: NOW.toISOString(),
      consentVersion: null,
      note: "test",
    }),
    objectionUrl: (id) => `https://app.test/einwand?token=signed-${id}`,
    now: () => NOW,
  };
}

export const ctx = {
  ipHash: null,
  userAgent: "ua",
  locale: "de",
  honeypotTripped: false,
};

export function input(over: Record<string, unknown> = {}) {
  return contractRequestInputSchema.parse({
    type: "cancel",
    name: "Anna",
    email: "anna@example.com",
    ...over,
  });
}

export async function submitAndProcess(
  match: ContractEmailMatch,
  over: Record<string, unknown> = {},
  stripe: StripeMock | null = stripeMock(),
) {
  const mem = memoryStore(match);
  const mail = mailMock();
  const d = deps(mem.store, stripe, mail);
  const { processId } = await submitContractRequest(input(over), ctx, d);
  await processContractRequest(processId as string, d);
  const merged = Object.assign({}, ...mem.patches) as ContractRequestPatch;
  const row = () => mem.rows.get(processId as string);
  return { mem, mail, stripe, merged, processId: processId as string, d, row };
}

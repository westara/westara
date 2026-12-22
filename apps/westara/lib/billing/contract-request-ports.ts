/**
 * Stripe + mail ports of the contract-request pipeline (split from
 * contract-request-service.ts for the god-file line cap). Types only.
 */
import type { ContractReceiptOutcome } from "@/lib/billing/contract-request-email-shared";
import type {
  AnyRefundCalc,
  ContractEmailMatch,
  StoredContractRequest,
} from "@/lib/billing/contract-request-service";
import type {
  ContractRequestDecision,
  ContractRequestReceipt,
  ContractSubscriptionFacts,
  ContractWindowStatus,
} from "@/lib/billing/contract-request-shared";

export type ContractStripePort = {
  retrieve(subscriptionId: string): Promise<
    | (ContractSubscriptionFacts & {
        trialEnd: Date | null;
        currentPeriodStart: Date | null;
        currentPeriodPriceCents: number | null;
        currency: string | null;
      })
    | null
  >;
  setCancelAtPeriodEnd(
    subscriptionId: string,
    idempotencyKey: string,
  ): Promise<{ endAt: Date | null }>;
  setCancelAt(
    subscriptionId: string,
    at: Date,
    idempotencyKey: string,
  ): Promise<{ endAt: Date | null }>;
  /** Undo our own reversible schedule (objection link). */
  revertCancel(
    subscriptionId: string,
    mode: "period_end" | "cancel_at",
    idempotencyKey: string,
  ): Promise<void>;
  cancelNow(subscriptionId: string, idempotencyKey: string): Promise<void>;
  listPayments(
    subscriptionId: string,
  ): Promise<
    { amountPaidCents: number; refundedCents: number; currency: string }[]
  >;
  /** Paid invoices with the start of the service period they charge. */
  listPaidInvoices(subscriptionId: string): Promise<ContractPaidInvoice[]>;
  /**
   * The only automatic refund (Legal NOTES §9.1a): full refund of one
   * invoice via a credit note. Same key per invoice → Stripe replays.
   */
  refundInvoiceInFull(input: {
    invoiceId: string;
    amountCents: number;
    idempotencyKey: string;
    metadata: Record<string, string>;
  }): Promise<{ creditNoteId: string }>;
};

export type ContractPaidInvoice = {
  id: string;
  amountPaidCents: number;
  refundedCents: number;
  currency: string;
  periodStart: Date | null;
};

export type ContractMailPort = {
  sendReceipt(input: {
    to: string;
    receipt: ContractRequestReceipt;
    outcome: ContractReceiptOutcome;
    locale: string;
    /** "Das war ich nicht" link — account inbox only. */
    objectionUrl?: string | null;
  }): Promise<boolean>;
  sendSupport(input: {
    row: StoredContractRequest;
    decision: ContractRequestDecision | null;
    match: ContractEmailMatch | null;
    windowStatus: ContractWindowStatus | null;
    contractEndAt: Date | null;
    stripeAction: string | null;
    refundCalc: AnyRefundCalc | null;
  }): Promise<boolean>;
  /** Customer notice after an automatic late-charge refund (account inbox). */
  sendLateRefundNotice(input: {
    to: string;
    name: string;
    locale: string;
    requestId: string;
    contractEndAt: Date;
    amountCents: number;
    currency: string;
  }): Promise<boolean>;
};

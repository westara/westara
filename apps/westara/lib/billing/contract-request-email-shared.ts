/**
 * Receipt email (to the declarant) and ops notification (to support@).
 * Pure builders — copy comes from `contractRequests` messages.
 */

import {
  buildWestaraEmailDocumentHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import {
  type ContractRequestKind,
  type ContractRequestReceipt,
  type ContractRequestStatus,
  type ContractRequestType,
  type ContractWindowStatus,
  contractExecutionMode,
} from "@/lib/billing/contract-request-shared";

/** Subset of `contractRequests` messages used by receipts (screen + email). */
export type ContractRequestEmailCopy = {
  receipt: {
    reference: string;
    submittedAt: string;
    type: string;
    typeCancel: string;
    typeWithdraw: string;
    kind: string;
    kindOrdinary: string;
    kindExtraordinary: string;
    name: string;
    email: string;
    confirmationEmail: string;
    plan: string;
    planSolo: string;
    planFamily: string;
    planUnknown: string;
    contractRef: string;
    requestedDate: string;
    nextPossible: string;
    orderDate: string;
    reason: string;
    none: string;
    viaCancelButton: string;
    viaWithdrawButton: string;
    extraordinaryWithoutReason: string;
  };
  email: {
    cancelSubject: string;
    withdrawSubject: string;
    greeting: string;
    cancelIntro: string;
    withdrawIntro: string;
    receivedAt: string;
    provider: string;
    dataHeading: string;
    endDateHeading: string;
    nextStepsHeading: string;
    cancelScheduled: string;
    cancelExtraordinary: string;
    cancelExtraordinaryNoDate: string;
    cancelNoMatch: string;
    cancelPending: string;
    cancelSeeAccountEmail: string;
    cancelYearlyRefund: string;
    withdrawEnded: string;
    withdrawRefund: string;
    withdrawRefundAmount: string;
    withdrawLate: string;
    withdrawNoMatch: string;
    withdrawPending: string;
    withdrawSeeAccountEmail: string;
    keepThis: string;
    questions: string;
    signoff: string;
    objectionHeading: string;
    objectionCancel: string;
    objectionPending: string;
    objectionCta: string;
    objectionValidity: string;
    /** Legal NOTES §9.1a no. 5 — deferred short-notice case only. */
    objectionShortNotice: string;
    neutralSubject: string;
    neutralGreeting: string;
    neutralIntro: string;
    lateRefundSubject: string;
    lateRefundIntro: string;
    lateRefundAmount: string;
    lateRefundNothingToDo: string;
  };
};

/** Replace `{name}` placeholders (messages use ICU-style simple args). */
export function fillCopy(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? (values[key] ?? "") : match,
  );
}

const FORMAT_TAG: Record<string, string> = {
  en: "en-GB",
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  it: "it-IT",
  pt: "pt-PT",
  nl: "nl-NL",
  da: "da-DK",
  pl: "pl-PL",
  el: "el-GR",
  ru: "ru-RU",
};

export function formatContractTimestamp(iso: string, locale: string): string {
  const tag = FORMAT_TAG[locale] ?? "de-DE";
  // dateStyle/timeStyle cannot be combined with timeZoneName: spell it out.
  return new Intl.DateTimeFormat(tag, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Europe/Berlin",
    timeZoneName: "short",
  }).format(new Date(iso));
}

export function formatContractDate(
  value: Date | string,
  locale: string,
): string {
  const tag = FORMAT_TAG[locale] ?? "de-DE";
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00.000Z`)
      : new Date(value);
  return new Intl.DateTimeFormat(tag, {
    dateStyle: "long",
    timeZone: "Europe/Berlin",
  }).format(date);
}

/** Date + time (no seconds), Berlin, with zone — e.g. "30. September 2026 um 12:00 MESZ". */
export function formatContractDateTime(value: Date, locale: string): string {
  const tag = FORMAT_TAG[locale] ?? "de-DE";
  return new Intl.DateTimeFormat(tag, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Berlin",
    timeZoneName: "short",
  }).format(value);
}

/**
 * Legal NOTES §9.1a no. 5: only in the deferred short-notice case, and only
 * next to the objection link. Deadline = the confirmed end (Berlin time).
 */
export function contractShortNoticeObjectionLine(
  outcome: ContractReceiptOutcome,
  e: Pick<ContractRequestEmailCopy["email"], "objectionShortNotice">,
  locale: string,
): string | null {
  if (outcome.kind !== "cancel_scheduled" || !outcome.shortNotice) return null;
  return fillCopy(e.objectionShortNotice, {
    deadline: formatContractDateTime(outcome.endAt, locale),
  });
}

export type ContractReceiptRow = { label: string; value: string };

function planLabel(
  plan: ContractRequestReceipt["plan"],
  copy: ContractRequestEmailCopy["receipt"],
): string {
  if (plan === "solo") return copy.planSolo;
  if (plan === "family") return copy.planFamily;
  return copy.planUnknown;
}

/** Rows shown on screen and in the email — same data, same order. */
export function contractReceiptRows(
  receipt: ContractRequestReceipt,
  copy: ContractRequestEmailCopy["receipt"],
  locale: string,
): ContractReceiptRow[] {
  const isCancel = receipt.type === "cancel";
  const rows: ContractReceiptRow[] = [
    // Repeats / previews carry no reference.
    ...(receipt.reference
      ? [{ label: copy.reference, value: receipt.reference }]
      : []),
    {
      label: copy.submittedAt,
      value: formatContractTimestamp(receipt.submittedAt, locale),
    },
    {
      label: copy.type,
      value: isCancel ? copy.typeCancel : copy.typeWithdraw,
    },
  ];
  if (isCancel) {
    rows.push({
      label: copy.kind,
      value:
        receipt.kind === "extraordinary"
          ? copy.kindExtraordinary
          : copy.kindOrdinary,
    });
    if (receipt.reason) {
      rows.push({ label: copy.reason, value: receipt.reason });
    }
  }
  rows.push(
    { label: copy.name, value: receipt.name },
    { label: copy.email, value: receipt.email },
    { label: copy.plan, value: planLabel(receipt.plan, copy) },
  );
  if (receipt.contractRef) {
    rows.push({ label: copy.contractRef, value: receipt.contractRef });
  }
  if (isCancel) {
    rows.push({
      label: copy.requestedDate,
      value: receipt.requestedDate
        ? formatContractDate(receipt.requestedDate, locale)
        : copy.nextPossible,
    });
  } else if (receipt.orderDate) {
    rows.push({
      label: copy.orderDate,
      value: formatContractDate(receipt.orderDate, locale),
    });
  }
  rows.push({
    label: copy.confirmationEmail,
    value: receipt.confirmationEmail,
  });
  return rows;
}

/**
 * What the receipt says about the end / next steps. Detailed outcomes only
 * go to the account e-mail; a differing confirmation address gets
 * `see_account_email` (anti-enumeration).
 */
export type ContractReceiptOutcome =
  | {
      kind: "cancel_scheduled";
      endAt: Date;
      /**
       * Short-notice (deferred) case: the receipt adds the Legal sentence
       * with the end date/time (Berlin) as the objection deadline.
       */
      shortNotice?: boolean;
      /** Yearly after year one: unused full months refund (calculated). */
      refundCents?: number | null;
      currency?: string | null;
    }
  | { kind: "cancel_extraordinary"; fallbackEndAt: Date | null }
  | { kind: "cancel_no_match" }
  | { kind: "cancel_pending" }
  | {
      kind: "withdraw_ended";
      endAt: Date;
      refundCents: number | null;
      currency: string | null;
    }
  | { kind: "withdraw_late" }
  | { kind: "withdraw_no_match" }
  | { kind: "withdraw_pending" }
  | { kind: "see_account_email" };

export type ContractRequestEmail = {
  subject: string;
  html: string;
  text: string;
};

export function formatContractMoney(
  cents: number,
  currency: string,
  locale: string,
): string {
  const tag = FORMAT_TAG[locale] ?? "de-DE";
  return new Intl.NumberFormat(tag, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** Next-steps paragraphs for the outcome. */
export function contractOutcomeLines(
  receipt: ContractRequestReceipt,
  outcome: ContractReceiptOutcome,
  e: ContractRequestEmailCopy["email"],
  locale: string,
): string[] {
  const isCancel = receipt.type === "cancel";
  switch (outcome.kind) {
    case "cancel_scheduled": {
      const lines = [
        fillCopy(e.cancelScheduled, {
          date: formatContractDate(outcome.endAt, locale),
        }),
      ];
      if (outcome.refundCents && outcome.currency) {
        lines.push(
          fillCopy(e.cancelYearlyRefund, {
            amount: formatContractMoney(
              outcome.refundCents,
              outcome.currency,
              locale,
            ),
          }),
        );
      }
      return lines;
    }
    case "cancel_extraordinary":
      return [
        outcome.fallbackEndAt
          ? fillCopy(e.cancelExtraordinary, {
              date: formatContractDate(outcome.fallbackEndAt, locale),
            })
          : e.cancelExtraordinaryNoDate,
      ];
    case "cancel_no_match":
      return [e.cancelNoMatch];
    case "cancel_pending":
      return [e.cancelPending];
    case "withdraw_ended": {
      const lines = [
        fillCopy(e.withdrawEnded, {
          timestamp: formatContractTimestamp(
            outcome.endAt.toISOString(),
            locale,
          ),
        }),
        e.withdrawRefund,
      ];
      if (outcome.refundCents !== null && outcome.currency) {
        lines.push(
          fillCopy(e.withdrawRefundAmount, {
            amount: formatContractMoney(
              outcome.refundCents,
              outcome.currency,
              locale,
            ),
          }),
        );
      }
      return lines;
    }
    case "withdraw_late":
      return [e.withdrawLate];
    case "withdraw_no_match":
      return [e.withdrawNoMatch];
    case "withdraw_pending":
      return [e.withdrawPending];
    case "see_account_email":
      return [isCancel ? e.cancelSeeAccountEmail : e.withdrawSeeAccountEmail];
  }
}

export function buildContractRequestReceiptEmail(input: {
  receipt: ContractRequestReceipt;
  outcome: ContractReceiptOutcome;
  copy: ContractRequestEmailCopy;
  locale: string;
  assetOrigin: string;
  /** "Westara GbR, address, support@…" */
  providerLine: string;
  legalFooterHtml?: string;
  legalFooterText?: string;
  /** Signed "Das war ich nicht" link (account inbox only). */
  objectionUrl?: string | null;
  /** Link validity shown in the mail. */
  objectionValidDays?: number;
}): ContractRequestEmail {
  const { receipt, copy, locale, outcome } = input;
  const e = copy.email;
  if (outcome.kind === "see_account_email") {
    return buildNeutralAcknowledgement(input);
  }
  const isCancel = receipt.type === "cancel";
  const subject = isCancel ? e.cancelSubject : e.withdrawSubject;
  const greeting = fillCopy(e.greeting, { name: receipt.name });
  const intro = isCancel ? e.cancelIntro : e.withdrawIntro;
  const receivedAt = fillCopy(e.receivedAt, {
    timestamp: formatContractTimestamp(receipt.submittedAt, locale),
  });
  const via = isCancel
    ? copy.receipt.viaCancelButton
    : copy.receipt.viaWithdrawButton;
  const provider = fillCopy(e.provider, { provider: input.providerLine });
  const outcomeLines = [
    ...(receipt.extraordinaryWithoutReason
      ? [copy.receipt.extraordinaryWithoutReason]
      : []),
    ...contractOutcomeLines(receipt, outcome, e, locale),
  ];
  const heading = isCancel ? e.endDateHeading : e.nextStepsHeading;
  const rows = contractReceiptRows(receipt, copy.receipt, locale);
  const objection = input.objectionUrl
    ? {
        url: input.objectionUrl,
        body:
          contractExecutionMode(receipt.type, receipt.kind) ===
          "immediate_reversible"
            ? e.objectionCancel
            : e.objectionPending,
        validity: fillCopy(e.objectionValidity, {
          days: String(input.objectionValidDays ?? 30),
        }),
        shortNotice: contractShortNoticeObjectionLine(outcome, e, locale),
      }
    : null;

  const text = [
    greeting,
    "",
    intro,
    receivedAt,
    via,
    "",
    e.dataHeading,
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    heading,
    ...outcomeLines,
    ...(objection
      ? [
          "",
          e.objectionHeading,
          objection.body,
          ...(objection.shortNotice ? [objection.shortNotice] : []),
          `${e.objectionCta}: ${objection.url}`,
          objection.validity,
        ]
      : []),
    "",
    provider,
    e.keepThis,
    e.questions,
    "",
    e.signoff,
    ...(input.legalFooterText ? ["", input.legalFooterText] : []),
  ].join("\n");

  const rowsHtml = rows
    .map(
      (r) =>
        `<tr><td style="padding:4px 12px 4px 0;vertical-align:top;color:${WESTARA_EMAIL_LAYOUT.whisper};font-size:13px;white-space:nowrap;">${escapeEmailHtml(r.label)}</td><td style="padding:4px 0;vertical-align:top;font-size:14px;color:${WESTARA_EMAIL_LAYOUT.ink};word-break:break-word;">${escapeEmailHtml(r.value)}</td></tr>`,
    )
    .join("");
  const outcomeHtml = outcomeLines
    .map(
      (l) => `<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(l)}</p>`,
    )
    .join("");

  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: receivedAt,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(greeting)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(intro)}<br />${escapeEmailHtml(receivedAt)}<br />${escapeEmailHtml(via)}</p>
<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(e.dataHeading)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">${rowsHtml}</table>
<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(heading)}</p>
${outcomeHtml}
${
  objection
    ? `<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(e.objectionHeading)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(objection.body)}</p>
${objection.shortNotice ? `<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(objection.shortNotice)}</p>\n` : ""}<p style="${WESTARA_EMAIL_STYLE.body}"><a href="${escapeEmailAttr(objection.url)}" style="color:${WESTARA_EMAIL_LAYOUT.link};font-weight:600;">${escapeEmailHtml(e.objectionCta)}</a></p>
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(objection.validity)}</p>`
    : ""
}
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(provider)}<br />${escapeEmailHtml(e.keepThis)} ${escapeEmailHtml(e.questions)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(e.signoff)}</p>`,
  });

  return { subject, html, text };
}

/**
 * Customer notice after an automatic late-charge refund (Legal NOTES §9.1a
 * no. 2). Same layout, greeting, provider line and footer as the receipt.
 */
export function buildContractLateRefundNoticeEmail(input: {
  name: string;
  reference: string;
  contractEndAt: Date;
  amountCents: number;
  currency: string;
  copy: ContractRequestEmailCopy;
  locale: string;
  assetOrigin: string;
  providerLine: string;
  legalFooterHtml?: string;
  legalFooterText?: string;
}): ContractRequestEmail {
  const { copy, locale } = input;
  const e = copy.email;
  const subject = e.lateRefundSubject;
  const greeting = fillCopy(e.greeting, { name: input.name });
  const intro = fillCopy(e.lateRefundIntro, {
    date: formatContractDateTime(input.contractEndAt, locale),
  });
  const amount = fillCopy(e.lateRefundAmount, {
    amount: formatContractMoney(input.amountCents, input.currency, locale),
  });
  const reference = `${copy.receipt.reference}: ${input.reference}`;
  const provider = fillCopy(e.provider, { provider: input.providerLine });
  const text = [
    greeting,
    "",
    intro,
    amount,
    e.lateRefundNothingToDo,
    "",
    reference,
    "",
    provider,
    e.questions,
    "",
    e.signoff,
    ...(input.legalFooterText ? ["", input.legalFooterText] : []),
  ].join("\n");
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: amount,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(greeting)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(intro)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(amount)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(e.lateRefundNothingToDo)}</p>
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(reference)}</p>
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(provider)}<br />${escapeEmailHtml(e.questions)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(e.signoff)}</p>`,
  });
  return { subject, html, text };
}

/**
 * Neutral acknowledgement for a confirmation address that differs from the
 * account e-mail (Legal NOTES §9 no. 4): date/time only — no name, no
 * contract data, no end date, no objection link.
 */
function buildNeutralAcknowledgement(input: {
  receipt: ContractRequestReceipt;
  copy: ContractRequestEmailCopy;
  locale: string;
  assetOrigin: string;
  providerLine: string;
  legalFooterHtml?: string;
  legalFooterText?: string;
}): ContractRequestEmail {
  const e = input.copy.email;
  const subject = e.neutralSubject;
  const intro = fillCopy(e.neutralIntro, {
    timestamp: formatContractTimestamp(input.receipt.submittedAt, input.locale),
  });
  const provider = fillCopy(e.provider, { provider: input.providerLine });
  const text = [
    e.neutralGreeting,
    "",
    intro,
    "",
    provider,
    e.questions,
    "",
    e.signoff,
    ...(input.legalFooterText ? ["", input.legalFooterText] : []),
  ].join("\n");
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: intro,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(e.neutralGreeting)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(intro)}</p>
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(provider)}<br />${escapeEmailHtml(e.questions)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(e.signoff)}</p>`,
  });
  return { subject, html, text };
}

/** Internal ops notification (English, staff-only). */
export function buildContractRequestSupportEmail(input: {
  requestId: string;
  reference: string;
  type: ContractRequestType;
  kind: ContractRequestKind;
  status: ContractRequestStatus;
  windowStatus: ContractWindowStatus | null;
  name: string;
  email: string;
  confirmationEmail: string;
  planHint: string | null;
  contractRef: string | null;
  requestedDate: string | null;
  orderDate: string | null;
  reason: string | null;
  submittedAt: string;
  refundCalc: string | null;
  matchedRole: string | null;
  matchedHouseholdId: string | null;
  matchedSubscriptionId: string | null;
  stripeAction: string | null;
  reviewReason: string | null;
  refundReviewRequired: boolean;
  contractEndAt: string | null;
  opsUrl: string;
  assetOrigin: string;
}): ContractRequestEmail {
  const flag =
    input.status === "needs_review"
      ? "ACTION NEEDED"
      : input.status === "pending_review"
        ? "CHECK + EXECUTE (SLA 1 working day)"
        : input.status === "objected"
          ? "OBJECTION RECORDED"
          : input.status;
  const subject = `[Contract ${input.type}] ${flag} · ${input.reference}`;
  const lines: [string, string][] = [
    ["Reference", input.reference],
    ["Type", `${input.type} (${input.kind})`],
    ["Status", input.status],
    ["Review reason", input.reviewReason ?? "—"],
    ["Withdrawal window", input.windowStatus ?? "—"],
    ["Submitted", input.submittedAt],
    ["Name", input.name],
    ["Account email", input.email],
    ["Confirmation email", input.confirmationEmail],
    ["Plan (as entered)", input.planHint ?? "—"],
    ["Contract ref", input.contractRef ?? "—"],
    ["Requested date", input.requestedDate ?? "next possible"],
    ["Order date", input.orderDate ?? "—"],
    ["Reason", input.reason ?? "—"],
    ["Matched role", input.matchedRole ?? "—"],
    ["Household", input.matchedHouseholdId ?? "—"],
    ["Subscription", input.matchedSubscriptionId ?? "—"],
    ["Stripe action", input.stripeAction ?? "—"],
    [
      "Refund",
      input.refundReviewRequired
        ? `DUE within 14 days — ${input.refundCalc ?? "calculate manually"}`
        : "no",
    ],
    ["Contract end", input.contractEndAt ?? "to confirm"],
  ];
  const text = [
    subject,
    "",
    ...lines.map(([k, v]) => `${k}: ${v}`),
    "",
    `Open in ops: ${input.opsUrl}`,
  ].join("\n");
  const rows = lines
    .map(
      ([k, v]) =>
        `<tr><td style="padding:3px 12px 3px 0;color:${WESTARA_EMAIL_LAYOUT.whisper};font-size:13px;white-space:nowrap;vertical-align:top;">${escapeEmailHtml(k)}</td><td style="padding:3px 0;font-size:14px;color:${WESTARA_EMAIL_LAYOUT.ink};word-break:break-word;">${escapeEmailHtml(v)}</td></tr>`,
    )
    .join("");
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: `${input.type} · ${input.status}`,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">${rows}</table>
<p style="${WESTARA_EMAIL_STYLE.body}"><a href="${escapeEmailAttr(input.opsUrl)}" style="color:${WESTARA_EMAIL_LAYOUT.link};font-weight:600;">Open in ops</a></p>`,
  });
  return { subject, html, text };
}

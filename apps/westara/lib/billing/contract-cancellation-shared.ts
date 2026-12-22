/**
 * §312k cancellation: fields, Stripe decision, and confirmation text.
 * Pure. No Stripe, no database.
 */

import { z } from "zod";

import { CAPTAIN_LOCALES, type CaptainLocale } from "@/lib/i18n/config";

export const CANCELLATION_TIME_ZONE = "Europe/Berlin";

export const cancellationKindSchema = z.enum(["ordinary", "extraordinary"]);
export const cancellationPlanSchema = z.enum(["solo", "family"]);
export const cancellationTimingSchema = z.enum(["next_possible", "date"]);

export type CancellationKind = z.infer<typeof cancellationKindSchema>;
export type CancellationPlan = z.infer<typeof cancellationPlanSchema>;
export type CancellationTiming = z.infer<typeof cancellationTimingSchema>;

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const cancellationSubmitSchema = z
  .object({
    kind: cancellationKindSchema,
    reason: z.string().trim().max(500).optional(),
    name: z.string().trim().min(1).max(120),
    accountEmail: z.string().trim().email().max(320),
    plan: cancellationPlanSchema,
    timing: cancellationTimingSchema,
    requestedEndOn: isoDateSchema.optional(),
    confirmationEmail: z.string().trim().email().max(320),
    locale: z.enum(CAPTAIN_LOCALES).optional(),
  })
  .strict();

export type CancellationSubmit = z.infer<typeof cancellationSubmitSchema>;

export type CancellationPrefill = {
  name: string;
  accountEmail: string;
  confirmationEmail: string;
  plan: CancellationPlan | null;
  /** Berlin civil date while a signup trial or Stripe trial is still running. */
  trialEndsOn: string | null;
};

/**
 * End date to show before someone cancels a trial that has not been charged.
 * Signup trial wins over a Stripe `trialing` period. A missing or past end
 * stays hidden.
 */
export function cancellationTrialEndsOn(input: {
  billingMode: string | null;
  subscriptionStatus: string | null;
  periodEnd: Date | null;
  compedUntil: Date | null;
  now: Date;
}): string | null {
  if (
    input.billingMode === "trial" &&
    input.compedUntil &&
    input.compedUntil.getTime() > input.now.getTime()
  ) {
    return berlinTodayIso(input.compedUntil);
  }
  if (
    input.subscriptionStatus === "trialing" &&
    input.periodEnd &&
    input.periodEnd.getTime() > input.now.getTime()
  ) {
    return berlinTodayIso(input.periodEnd);
  }
  return null;
}

export type PreparedCancellation = {
  kind: CancellationKind;
  reason: string | null;
  name: string;
  accountEmail: string;
  confirmationEmail: string;
  plan: CancellationPlan;
  timing: CancellationTiming;
  requestedEndOn: string | null;
  locale: CaptainLocale;
};

export function normalizeCancellationEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function prepareCancellationSubmit(
  input: CancellationSubmit,
  now: Date,
): PreparedCancellation {
  const requestedEndOn =
    input.timing === "date" ? (input.requestedEndOn ?? null) : null;
  if (input.timing === "date" && !requestedEndOn) {
    throw new Error("DATE_REQUIRED");
  }
  if (requestedEndOn && requestedEndOn < berlinTodayIso(now)) {
    throw new Error("DATE_PAST");
  }
  const reason =
    input.kind === "extraordinary" ? input.reason?.trim() || null : null;
  return {
    kind: input.kind,
    reason,
    name: input.name.trim(),
    accountEmail: normalizeCancellationEmail(input.accountEmail),
    confirmationEmail: normalizeCancellationEmail(input.confirmationEmail),
    plan: input.plan,
    timing: input.timing,
    requestedEndOn,
    locale: input.locale ?? "de",
  };
}

export type CancellationHouseholdMatch = {
  householdId: string;
  userId: string;
  /** Stored login email. Confirm links go here, never to the caller address. */
  accountEmail: string;
  paymentMethod: "stripe" | "btcpay" | null;
  stripeSubscriptionId: string | null;
  /** Sandbox subscription, when the household has one. Omitted by older fixtures. */
  stripeSubscriptionIdSandbox?: string | null;
  subscriptionStatus: string | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Stripe price interval. Missing means the first agreed term still applies. */
  billingInterval?: "month" | "year" | null;
  startedAt?: Date | null;
  periodStart?: Date | null;
  /** Already scheduled cancel_at, when Stripe has one. */
  cancelAt?: Date | null;
};

/** Each stored Stripe subscription, in the account that owns that id. */
export function stripeCancelTargets(match: {
  stripeSubscriptionId?: string | null;
  stripeSubscriptionIdSandbox?: string | null;
}): Array<{ mode: "live" | "sandbox"; subscriptionId: string }> {
  const targets: Array<{ mode: "live" | "sandbox"; subscriptionId: string }> =
    [];
  const live = match.stripeSubscriptionId?.trim() || "";
  const sandbox = match.stripeSubscriptionIdSandbox?.trim() || "";
  if (live) targets.push({ mode: "live", subscriptionId: live });
  if (sandbox && sandbox !== live) {
    targets.push({ mode: "sandbox", subscriptionId: sandbox });
  }
  return targets;
}

/** Live id when the household has one, otherwise the sandbox id. */
export function recordedCancellationSubscriptionId(
  match: {
    stripeSubscriptionId?: string | null;
    stripeSubscriptionIdSandbox?: string | null;
  } | null,
): string | null {
  if (!match) return null;
  return (
    match.stripeSubscriptionId?.trim() ||
    match.stripeSubscriptionIdSandbox?.trim() ||
    null
  );
}

export type StripeCancelPlan =
  | { action: "period_end"; subscriptionId: string }
  | {
      action: "at";
      subscriptionId: string;
      cancelAtUnix: number;
      /** Pro-rata refund of the prepaid year after the first agreed term. */
      refundPrepaid?: boolean;
    }
  | { action: "report"; endAt: Date }
  | { action: "none" };

const CANCELLABLE_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * A yearly card plan is in the indefinite phase once the first agreed year
 * has ended. An unknown start stays in that first term (no refund).
 */
export function yearlyRenewalIsIndefinite(input: {
  billingInterval: "month" | "year" | null | undefined;
  startedAt: Date | null | undefined;
  periodStart: Date | null | undefined;
  now: Date;
}): boolean {
  if (input.billingInterval !== "year" || input.startedAt == null) return false;
  const termEnd = new Date(input.startedAt.getTime());
  termEnd.setUTCFullYear(termEnd.getUTCFullYear() + 1);
  const termEndMs = termEnd.getTime();
  if (input.now.getTime() >= termEndMs) return true;
  return (input.periodStart?.getTime() ?? 0) >= termEndMs;
}

/**
 * True when a paid invoice's service period is the subscription period
 * being cut. An older paid year does not match.
 */
export function invoiceCoversSubscriptionPeriod(input: {
  periodStart: number | null | undefined;
  periodEnd: number | null | undefined;
  subscriptionPeriodStart: number;
  subscriptionPeriodEnd: number;
}): boolean {
  return (
    input.periodStart === input.subscriptionPeriodStart &&
    input.periodEnd === input.subscriptionPeriodEnd
  );
}

/** Minor units still prepaid after cancelAt, clamped to the amount paid. */
export function proRataRefundCents(input: {
  amountPaidCents: number;
  periodStartUnix: number;
  periodEndUnix: number;
  cancelAtUnix: number;
}): number {
  const span = input.periodEndUnix - input.periodStartUnix;
  const unused = input.periodEndUnix - input.cancelAtUnix;
  if (span <= 0 || unused <= 0 || input.amountPaidCents <= 0) return 0;
  const raw = Math.round((input.amountPaidCents * unused) / span);
  return Math.min(input.amountPaidCents, Math.max(0, raw));
}

/**
 * Ordinary + one matched Stripe subscription schedules cancel_at_period_end,
 * or cancel_at when the chosen day is on or after the paid period.
 * After the first yearly term the contract is indefinite: one month's notice,
 * and a pro-rata refund when that notice falls inside the prepaid period.
 * Extraordinary waits for review and does not call Stripe.
 */
export function planStripeCancel(input: {
  prepared: PreparedCancellation;
  matches: CancellationHouseholdMatch[];
  now: Date;
}): StripeCancelPlan {
  if (input.prepared.kind === "extraordinary") return { action: "none" };
  if (input.matches.length !== 1) return { action: "none" };
  const match = input.matches[0];
  if (!match) return { action: "none" };
  if (match.paymentMethod !== "stripe" || !match.stripeSubscriptionId) {
    return { action: "none" };
  }
  const subscriptionId = match.stripeSubscriptionId;
  const status = match.subscriptionStatus ?? "";
  if (status === "canceled" && match.periodEnd) {
    return { action: "report", endAt: match.periodEnd };
  }
  if (!CANCELLABLE_STATUSES.has(status)) return { action: "none" };

  if (
    yearlyRenewalIsIndefinite({
      billingInterval: match.billingInterval,
      startedAt: match.startedAt,
      periodStart: match.periodStart,
      now: input.now,
    }) &&
    match.periodEnd
  ) {
    return planYearlyIndefiniteCancel({
      prepared: input.prepared,
      match,
      now: input.now,
      subscriptionId,
    });
  }

  if (input.prepared.timing === "next_possible") {
    if (match.cancelAtPeriodEnd && match.periodEnd) {
      return { action: "report", endAt: match.periodEnd };
    }
    return { action: "period_end", subscriptionId };
  }

  const requested = berlinEndOfDay(input.prepared.requestedEndOn ?? "");
  const periodEndMs = match.periodEnd?.getTime() ?? null;
  // Unknown period, or a day inside the paid term: end at period end.
  if (periodEndMs == null || requested.getTime() < periodEndMs) {
    if (match.cancelAtPeriodEnd && match.periodEnd) {
      return { action: "report", endAt: match.periodEnd };
    }
    return { action: "period_end", subscriptionId };
  }
  return {
    action: "at",
    subscriptionId,
    cancelAtUnix: Math.floor(requested.getTime() / 1000),
  };
}

function planYearlyIndefiniteCancel(input: {
  prepared: PreparedCancellation;
  match: CancellationHouseholdMatch;
  now: Date;
  subscriptionId: string;
}): StripeCancelPlan {
  const periodEnd = input.match.periodEnd;
  if (!periodEnd)
    return { action: "period_end", subscriptionId: input.subscriptionId };
  const notice = addBerlinCalendarMonths(input.now, 1);
  let effective = notice;
  if (input.prepared.timing === "date" && input.prepared.requestedEndOn) {
    const requested = berlinEndOfDay(input.prepared.requestedEndOn);
    if (requested.getTime() > notice.getTime()) effective = requested;
  }
  const periodEndMs = periodEnd.getTime();
  // A date after the prepaid period would start another yearly charge.
  if (effective.getTime() >= periodEndMs) {
    if (input.match.cancelAtPeriodEnd) {
      return { action: "report", endAt: periodEnd };
    }
    return { action: "period_end", subscriptionId: input.subscriptionId };
  }
  const already = input.match.cancelAt;
  if (already && already.getTime() <= effective.getTime()) {
    return {
      action: "at",
      subscriptionId: input.subscriptionId,
      cancelAtUnix: Math.floor(already.getTime() / 1000),
      refundPrepaid: true,
    };
  }
  return {
    action: "at",
    subscriptionId: input.subscriptionId,
    cancelAtUnix: Math.floor(effective.getTime() / 1000),
    refundPrepaid: true,
  };
}

export type CancellationStatus =
  | "recorded"
  | "stripe_scheduled"
  | "pending_review";

export function cancellationStatusFor(input: {
  kind: CancellationKind;
  stripePlanned: boolean;
}): CancellationStatus {
  if (input.kind === "extraordinary") return "pending_review";
  if (input.stripePlanned) return "stripe_scheduled";
  return "recorded";
}

type MessageParts = {
  date: string;
  time: string;
  plan: string;
  kind: string;
  end: string;
};

type LocaleCopy = {
  subject: string;
  plan: Record<CancellationPlan, string>;
  kind: Record<CancellationKind, string>;
  dateLocale: string;
  timeSuffix: string;
  known: (parts: MessageParts) => string;
  unknown: (parts: Omit<MessageParts, "end">) => string;
};

const COPY: Record<CaptainLocale, LocaleCopy> = {
  de: {
    subject: "Deine Kündigung ist eingegangen",
    plan: { solo: "Solo", family: "Familie" },
    kind: { ordinary: "ordentlich", extraordinary: "außerordentlich" },
    dateLocale: "de-DE",
    timeSuffix: " Uhr",
    known: ({ date, time, plan, kind, end }) =>
      `Wir haben deine Kündigung am ${date} um ${time} erhalten. Vertrag: ${plan}. Art: ${kind}. Dein Vertrag endet am ${end}; bis dahin bleibt alles nutzbar. Danach geht es mit Kostenlos weiter.`,
    unknown: ({ date, time, plan, kind }) =>
      `Wir haben deine Kündigung am ${date} um ${time} erhalten. Vertrag: ${plan}. Art: ${kind}. Wir teilen dir das Vertragsende unverzüglich mit.`,
  },
  en: {
    subject: "We've received your cancellation",
    plan: { solo: "Solo", family: "Family" },
    kind: { ordinary: "ordinary", extraordinary: "extraordinary" },
    dateLocale: "en-GB",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `We received your cancellation on ${date} at ${time}. Contract: ${plan}. Type: ${kind}. Your contract ends on ${end}; everything stays available until then. After that you continue on Free.`,
    unknown: ({ date, time, plan, kind }) =>
      `We received your cancellation on ${date} at ${time}. Contract: ${plan}. Type: ${kind}. We will tell you the contract end date without delay.`,
  },
  es: {
    subject: "Hemos recibido su cancelación",
    plan: { solo: "Solo", family: "Familia" },
    kind: { ordinary: "ordinaria", extraordinary: "extraordinaria" },
    dateLocale: "es-ES",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Hemos recibido su cancelación el ${date} a las ${time}. Contrato: ${plan}. Tipo: ${kind}. Su contrato termina el ${end}; todo sigue disponible hasta entonces. Después continúa con Gratis.`,
    unknown: ({ date, time, plan, kind }) =>
      `Hemos recibido su cancelación el ${date} a las ${time}. Contrato: ${plan}. Tipo: ${kind}. Le comunicaremos la fecha de fin del contrato sin demora.`,
  },
  fr: {
    subject: "Nous avons reçu votre résiliation",
    plan: { solo: "Solo", family: "Famille" },
    kind: { ordinary: "ordinaire", extraordinary: "extraordinaire" },
    dateLocale: "fr-FR",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Nous avons reçu votre résiliation le ${date} à ${time}. Contrat : ${plan}. Type : ${kind}. Votre contrat prend fin le ${end} ; tout reste utilisable jusqu’à cette date. Ensuite, vous continuez avec Gratuit.`,
    unknown: ({ date, time, plan, kind }) =>
      `Nous avons reçu votre résiliation le ${date} à ${time}. Contrat : ${plan}. Type : ${kind}. Nous vous communiquerons la date de fin du contrat sans délai.`,
  },
  it: {
    subject: "Abbiamo ricevuto la Sua disdetta",
    plan: { solo: "Solo", family: "Famiglia" },
    kind: { ordinary: "ordinaria", extraordinary: "straordinaria" },
    dateLocale: "it-IT",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Abbiamo ricevuto la Sua disdetta il ${date} alle ${time}. Contratto: ${plan}. Tipo: ${kind}. Il Suo contratto termina il ${end}; tutto resta disponibile fino a quella data. Poi continua con Gratis.`,
    unknown: ({ date, time, plan, kind }) =>
      `Abbiamo ricevuto la Sua disdetta il ${date} alle ${time}. Contratto: ${plan}. Tipo: ${kind}. Le comunicheremo senza ritardo la data di fine del contratto.`,
  },
  pt: {
    subject: "Recebemos o seu cancelamento",
    plan: { solo: "Solo", family: "Família" },
    kind: { ordinary: "ordinário", extraordinary: "extraordinário" },
    dateLocale: "pt-PT",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Recebemos o seu cancelamento em ${date} às ${time}. Contrato: ${plan}. Tipo: ${kind}. O seu contrato termina em ${end}; tudo permanece disponível até lá. Depois continua no Grátis.`,
    unknown: ({ date, time, plan, kind }) =>
      `Recebemos o seu cancelamento em ${date} às ${time}. Contrato: ${plan}. Tipo: ${kind}. Informaremos a data de fim do contrato sem demora.`,
  },
  nl: {
    subject: "We hebben je opzegging ontvangen",
    plan: { solo: "Solo", family: "Familie" },
    kind: { ordinary: "regulier", extraordinary: "buitengewoon" },
    dateLocale: "nl-NL",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `We hebben je opzegging ontvangen op ${date} om ${time}. Contract: ${plan}. Type: ${kind}. Je contract eindigt op ${end}; alles blijft tot dan bruikbaar. Daarna ga je verder met Gratis.`,
    unknown: ({ date, time, plan, kind }) =>
      `We hebben je opzegging ontvangen op ${date} om ${time}. Contract: ${plan}. Type: ${kind}. We laten je de einddatum van het contract onverwijld weten.`,
  },
  da: {
    subject: "Vi har modtaget din opsigelse",
    plan: { solo: "Solo", family: "Familie" },
    kind: { ordinary: "ordinær", extraordinary: "ekstraordinær" },
    dateLocale: "da-DK",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Vi har modtaget din opsigelse den ${date} kl. ${time}. Aftale: ${plan}. Type: ${kind}. Din aftale slutter den ${end}; alt kan bruges indtil da. Derefter fortsætter du med Gratis.`,
    unknown: ({ date, time, plan, kind }) =>
      `Vi har modtaget din opsigelse den ${date} kl. ${time}. Aftale: ${plan}. Type: ${kind}. Vi meddeler dig aftalens slutdato uden ophold.`,
  },
  pl: {
    subject: "Otrzymaliśmy Twoje wypowiedzenie",
    plan: { solo: "Solo", family: "Rodzina" },
    kind: { ordinary: "zwykłe", extraordinary: "nadzwyczajne" },
    dateLocale: "pl-PL",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Otrzymaliśmy Twoje wypowiedzenie ${date} o ${time}. Umowa: ${plan}. Rodzaj: ${kind}. Umowa kończy się ${end}; do tego czasu wszystko pozostaje dostępne. Potem kontynuujesz w planie Bezpłatnym.`,
    unknown: ({ date, time, plan, kind }) =>
      `Otrzymaliśmy Twoje wypowiedzenie ${date} o ${time}. Umowa: ${plan}. Rodzaj: ${kind}. Niezwłocznie przekażemy datę końca umowy.`,
  },
  el: {
    subject: "Λάβαμε την καταγγελία σας",
    plan: { solo: "Solo", family: "Οικογένεια" },
    kind: { ordinary: "τακτική", extraordinary: "έκτακτη" },
    dateLocale: "el-GR",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Λάβαμε την καταγγελία σας στις ${date} στις ${time}. Σύμβαση: ${plan}. Είδος: ${kind}. Η σύμβασή σας λήγει στις ${end}· όλα παραμένουν διαθέσιμα μέχρι τότε. Μετά συνεχίζετε στο Δωρεάν.`,
    unknown: ({ date, time, plan, kind }) =>
      `Λάβαμε την καταγγελία σας στις ${date} στις ${time}. Σύμβαση: ${plan}. Είδος: ${kind}. Θα σας γνωστοποιήσουμε αμελλητί την ημερομηνία λήξης της σύμβασης.`,
  },
  ru: {
    subject: "Мы получили ваше расторжение",
    plan: { solo: "Solo", family: "Семья" },
    kind: { ordinary: "обычное", extraordinary: "внеочередное" },
    dateLocale: "ru-RU",
    timeSuffix: "",
    known: ({ date, time, plan, kind, end }) =>
      `Мы получили ваше расторжение ${date} в ${time}. Договор: ${plan}. Вид: ${kind}. Договор заканчивается ${end}; до этой даты всё остаётся доступным. Затем вы продолжаете на Бесплатном.`,
    unknown: ({ date, time, plan, kind }) =>
      `Мы получили ваше расторжение ${date} в ${time}. Договор: ${plan}. Вид: ${kind}. Мы незамедлительно сообщим дату окончания договора.`,
  },
};

export function cancellationCopy(locale: CaptainLocale): LocaleCopy {
  return COPY[locale];
}

const REFUND_SENTENCE: Record<CaptainLocale, (amount: string) => string> = {
  de: (amount) =>
    `Wir erstatten ${amount} für die im Voraus gezahlte Zeit nach dem Vertragsende.`,
  en: (amount) =>
    `We are refunding ${amount} for the prepaid time after the contract ends.`,
  es: (amount) =>
    `Reembolsamos ${amount} por el tiempo pagado por adelantado posterior al fin del contrato.`,
  fr: (amount) =>
    `Nous remboursons ${amount} pour le temps payé d’avance après la fin du contrat.`,
  it: (amount) =>
    `Rimborsiamo ${amount} per il tempo pagato in anticipo dopo la fine del contratto.`,
  pt: (amount) =>
    `Reembolsamos ${amount} pelo tempo pago antecipadamente após o fim do contrato.`,
  nl: (amount) =>
    `Wij betalen ${amount} terug voor de vooruitbetaalde tijd na het einde van het contract.`,
  da: (amount) =>
    `Vi tilbagebetaler ${amount} for den forudbetalte tid efter kontraktens ophør.`,
  pl: (amount) =>
    `Zwracamy ${amount} za czas opłacony z góry po zakończeniu umowy.`,
  el: (amount) =>
    `Επιστρέφουμε ${amount} για τον προπληρωμένο χρόνο μετά τη λήξη της σύμβασης.`,
  ru: (amount) =>
    `Мы возвращаем ${amount} за предоплаченное время после окончания договора.`,
};

const ZERO_DECIMAL_CURRENCIES = new Set([
  "bif",
  "clp",
  "djf",
  "gnf",
  "jpy",
  "kmf",
  "krw",
  "mga",
  "pyg",
  "rwf",
  "ugx",
  "vnd",
  "vuv",
  "xaf",
  "xof",
  "xpf",
]);

export function buildCancellationMessage(input: {
  locale: CaptainLocale;
  receivedAt: Date;
  plan: CancellationPlan;
  kind: CancellationKind;
  endAt: Date | null;
  refund?: { cents: number; currency: string } | null;
}): { subject: string; text: string } {
  const copy = COPY[input.locale];
  const date = formatBerlinDate(input.receivedAt, copy.dateLocale);
  const time = `${formatBerlinTime(input.receivedAt)}${copy.timeSuffix}`;
  const parts = {
    date,
    time,
    plan: copy.plan[input.plan],
    kind: copy.kind[input.kind],
  };
  let text =
    input.endAt == null
      ? copy.unknown(parts)
      : copy.known({
          ...parts,
          end: formatBerlinDate(input.endAt, copy.dateLocale),
        });
  const refund = input.refund;
  if (refund && refund.cents > 0) {
    text = `${text} ${REFUND_SENTENCE[input.locale](formatRefundAmount(refund.cents, refund.currency, copy.dateLocale))}`;
  }
  return { subject: copy.subject, text };
}

function formatRefundAmount(
  cents: number,
  currency: string,
  dateLocale: string,
): string {
  const code = currency.toLowerCase();
  const major = ZERO_DECIMAL_CURRENCIES.has(code) ? cents : cents / 100;
  return new Intl.NumberFormat(dateLocale, {
    style: "currency",
    currency: code.toUpperCase(),
  }).format(major);
}

export function berlinTodayIso(now: Date): string {
  const parts = berlinParts(now);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Same wall-clock time in Europe/Berlin, shifted by whole calendar months. */
export function addBerlinCalendarMonths(date: Date, months: number): Date {
  const parts = berlinParts(date);
  const index = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(parts.day, lastDay);
  return berlinWallTime(
    year,
    month,
    day,
    parts.hour,
    parts.minute,
    parts.second,
  );
}

function berlinWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date {
  let utc = Date.UTC(year, month - 1, day, hour - 2, minute, second);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = berlinParts(new Date(utc));
    const target = Date.UTC(year, month - 1, day, hour, minute, second);
    const actual = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    if (actual === target) return new Date(utc);
    utc += target - actual;
  }
  return new Date(utc);
}

/** 23:59:59 Europe/Berlin on the given civil date. */
export function berlinEndOfDay(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error("DATE");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  let utc = Date.UTC(year, month - 1, day, 21, 59, 59);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = berlinParts(new Date(utc));
    const target = Date.UTC(year, month - 1, day, 23, 59, 59);
    const actual = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    if (actual === target) return new Date(utc);
    utc += target - actual;
  }
  return new Date(utc);
}

function formatBerlinDate(date: Date, dateLocale: string): string {
  return new Intl.DateTimeFormat(dateLocale, {
    timeZone: CANCELLATION_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatBerlinTime(date: Date): string {
  const parts = berlinParts(date);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

function berlinParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: CANCELLATION_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const bag = Object.fromEntries(
    formatted.map((part) => [part.type, part.value]),
  );
  const hour = Number(bag.hour);
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: hour === 24 ? 0 : hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

"use client";

import { CONTRACT_ACTION_PATHS } from "@captain/marketing-shared";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthFieldError } from "@/components/auth/auth-field-error";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import {
  TurnstileField,
  useTurnstile,
} from "@/components/auth/turnstile-field";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import {
  type ContractRequestEmailCopy,
  contractReceiptRows,
} from "@/lib/billing/contract-request-email-shared";
import {
  type ContractPlanHint,
  type ContractRequestInput,
  type ContractRequestKind,
  type ContractRequestReceipt,
  type ContractRequestType,
  contractRequestInputSchema,
} from "@/lib/billing/contract-request-shared";
import {
  AUTH_SECONDARY_ACTION_ROW_CLASS,
  AUTH_TEXT_LINK_BUTTON_MUTED_CLASS,
  AUTH_TEXT_LINK_GOLD_CLASS,
} from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type Step = "form" | "review" | "done";

type FormState = {
  kind: ContractRequestKind;
  reason: string;
  name: string;
  email: string;
  plan: ContractPlanHint;
  contractRef: string;
  endMode: "next" | "date";
  requestedDate: string;
  orderDate: string;
  confirmationEmail: string;
  website: string;
};

const EMPTY: FormState = {
  kind: "ordinary",
  reason: "",
  name: "",
  email: "",
  plan: "unknown",
  contractRef: "",
  endMode: "next",
  requestedDate: "",
  orderDate: "",
  confirmationEmail: "",
  website: "",
};

function payload(type: ContractRequestType, s: FormState, locale: string) {
  return {
    type,
    kind: s.kind,
    reason: s.kind === "extraordinary" ? s.reason : "",
    name: s.name,
    email: s.email,
    plan: s.plan,
    contractRef: s.contractRef,
    requestedDate: s.endMode === "date" ? s.requestedDate : "",
    orderDate: s.orderDate,
    confirmationEmail: s.confirmationEmail,
    website: s.website,
    locale,
  };
}

/** Public § 312k / § 356a flow: form → review → receipt. No login. */
export function ContractRequestFlow({ type }: { type: ContractRequestType }) {
  const t = useTranslations("contractRequests");
  const locale = useLocale();
  const receiptCopy = useTranslations("contractRequests.receipt");
  const [step, setStep] = useState<Step>("form");
  const [state, setState] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ContractRequestReceipt | null>(null);
  const turnstile = useTurnstile(TURNSTILE_ACTIONS.contractRequest);
  const isCancel = type === "cancel";
  const section = isCancel ? "cancel" : "withdraw";

  const copy = {
    reference: receiptCopy("reference"),
    submittedAt: receiptCopy("submittedAt"),
    type: receiptCopy("type"),
    typeCancel: receiptCopy("typeCancel"),
    typeWithdraw: receiptCopy("typeWithdraw"),
    kind: receiptCopy("kind"),
    kindOrdinary: receiptCopy("kindOrdinary"),
    kindExtraordinary: receiptCopy("kindExtraordinary"),
    name: receiptCopy("name"),
    email: receiptCopy("email"),
    confirmationEmail: receiptCopy("confirmationEmail"),
    plan: receiptCopy("plan"),
    planSolo: receiptCopy("planSolo"),
    planFamily: receiptCopy("planFamily"),
    planUnknown: receiptCopy("planUnknown"),
    contractRef: receiptCopy("contractRef"),
    requestedDate: receiptCopy("requestedDate"),
    nextPossible: receiptCopy("nextPossible"),
    orderDate: receiptCopy("orderDate"),
    reason: receiptCopy("reason"),
    none: receiptCopy("none"),
    viaCancelButton: receiptCopy("viaCancelButton"),
    viaWithdrawButton: receiptCopy("viaWithdrawButton"),
    extraordinaryWithoutReason: receiptCopy("extraordinaryWithoutReason"),
  } satisfies ContractRequestEmailCopy["receipt"];

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));

  const parsed = contractRequestInputSchema.safeParse(
    payload(type, state, locale),
  );

  function onContinue(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key === "name") next.name = t("errors.name");
        else if (key === "email") next.email = t("errors.email");
        else if (key === "confirmationEmail") {
          next.confirmationEmail = t("errors.confirmationEmail");
        } else if (key === "requestedDate" || key === "orderDate") {
          next[key] = t("errors.date");
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setStep("review");
    window.scrollTo({ top: 0 });
  }

  async function onSubmit() {
    setFormError("");
    setSubmitting(true);
    try {
      const token = await turnstile.waitForToken().catch(() => "");
      if (turnstile.enabled && !token) {
        setFormError(t("errors.verification"));
        turnstile.reset();
        return;
      }
      const res = await fetch("/api/legal/contract-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload(type, state, locale),
          turnstileToken: token || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        receipt?: ContractRequestReceipt;
      } | null;
      if (res.status === 429) {
        setFormError(t("errors.rateLimited"));
      } else if (res.status === 403) {
        setFormError(t("errors.verification"));
        turnstile.reset();
      } else if (!res.ok || !data?.receipt) {
        setFormError(t("errors.generic"));
        turnstile.reset();
      } else {
        // Repeat submit: the server echoes nothing stored — show what this
        // visitor entered, with the server's timestamp (no reference).
        setReceipt(
          data.receipt.generic && parsed.success
            ? {
                ...receiptFromEntered(type, parsed.data),
                submittedAt: data.receipt.submittedAt,
                generic: true,
              }
            : data.receipt,
        );
        setStep("done");
        window.scrollTo({ top: 0 });
      }
    } catch {
      setFormError(t("errors.generic"));
    } finally {
      setSubmitting(false);
    }
  }

  const crossHref = isCancel
    ? CONTRACT_ACTION_PATHS.withdraw
    : CONTRACT_ACTION_PATHS.cancel;

  let body: React.ReactNode;
  if (step === "done" && receipt) {
    const rows = contractReceiptRows(receipt, copy, locale);
    body = (
      <>
        <AuthConversionFormHeader
          title={t(`${section}.receiptTitle`)}
          subtitle={t(`${section}.receiptLead`)}
        />
        <ReceiptTable rows={rows} />
        <p className="mt-4 text-sm text-muted-foreground">
          {isCancel ? copy.viaCancelButton : copy.viaWithdrawButton}
        </p>
        {receipt.extraordinaryWithoutReason ? (
          <p className="mt-2 text-sm">{copy.extraordinaryWithoutReason}</p>
        ) : null}
        <h2 className="mt-6 text-sm font-semibold">
          {t("receipt.endHeading")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isCancel
            ? t("receipt.cancelEndNote")
            : t("receipt.withdrawNextNote")}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">
          {t("receipt.emailSent", { email: receipt.confirmationEmail })}{" "}
          {t("receipt.keep")}
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-6 w-full print:hidden"
          onClick={() => window.print()}
        >
          {t("receipt.print")}
        </Button>
      </>
    );
  } else if (step === "review" && parsed.success) {
    const preview = receiptFromEntered(type, parsed.data);
    body = (
      <>
        <AuthConversionFormHeader
          title={t(`${section}.reviewTitle`)}
          subtitle={t(`${section}.reviewLead`)}
        />
        <ReceiptTable
          // Preview has no reference; drop the (not yet real) timestamp row.
          rows={contractReceiptRows(preview, copy, locale).slice(1)}
        />
        {preview.extraordinaryWithoutReason ? (
          <p className="mt-3 text-sm">{copy.extraordinaryWithoutReason}</p>
        ) : null}
        {turnstile.enabled ? (
          <TurnstileField
            key={`contract-${turnstile.fieldKey}`}
            action={TURNSTILE_ACTIONS.contractRequest}
            mode={turnstile.mode}
            onTokenChange={turnstile.setToken}
            onReady={turnstile.setExecute}
            className="mt-4"
          />
        ) : null}
        {formError ? (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button
          type="button"
          className={cn(MARKETING_PRIMARY_CTA_CLASS, "mt-6 w-full")}
          disabled={submitting}
          onClick={() => void onSubmit()}
        >
          {submitting ? t("form.submitting") : t(`${section}.finalCta`)}
        </Button>
        <p className={AUTH_SECONDARY_ACTION_ROW_CLASS}>
          <button
            type="button"
            className={cn(
              AUTH_TEXT_LINK_BUTTON_MUTED_CLASS,
              "inline-flex min-h-11 items-center disabled:opacity-50",
            )}
            disabled={submitting}
            onClick={() => setStep("form")}
          >
            {t("form.back")}
          </button>
        </p>
      </>
    );
  } else {
    body = (
      <>
        <AuthConversionFormHeader
          title={t(`${section}.title`)}
          subtitle={t(`${section}.lead`)}
        />
        {!isCancel ? (
          <p className="mt-4 text-sm leading-relaxed text-pretty text-muted-foreground">
            {t("withdraw.periodNote")}
          </p>
        ) : null}
        <form onSubmit={onContinue} className="mt-8 space-y-5" noValidate>
          {isCancel ? (
            <ChoiceRow<ContractRequestKind>
              legend={t("form.kind")}
              name="kind"
              value={state.kind}
              onChange={(kind) => set("kind", kind)}
              options={[
                { value: "ordinary", label: t("form.kindOrdinary") },
                {
                  value: "extraordinary",
                  label: t("form.kindExtraordinary"),
                },
              ]}
            >
              {state.kind === "extraordinary" ? (
                <div className="contract-request-choice__follow space-y-1.5">
                  <Label htmlFor="cr-reason">{t("form.reason")}</Label>
                  <Textarea
                    id="cr-reason"
                    value={state.reason}
                    maxLength={2000}
                    onChange={(e) => set("reason", e.target.value)}
                  />
                  <p className="text-sm leading-snug text-muted-foreground">
                    {t("form.reasonHint")}
                  </p>
                </div>
              ) : null}
            </ChoiceRow>
          ) : null}
          <Field id="cr-name" label={t("form.name")} error={errors.name}>
            <Input
              id="cr-name"
              autoComplete="name"
              className="auth-conversion-input"
              value={state.name}
              onChange={(e) => set("name", e.target.value)}
              aria-invalid={errors.name ? true : undefined}
            />
          </Field>
          <Field
            id="cr-email"
            label={t("form.email")}
            hint={t("form.emailHint")}
            error={errors.email}
          >
            <Input
              id="cr-email"
              type="email"
              autoComplete="email"
              className="auth-conversion-input"
              value={state.email}
              onChange={(e) => set("email", e.target.value)}
              aria-invalid={errors.email ? true : undefined}
            />
          </Field>
          <ChoiceRow<ContractPlanHint>
            legend={t("form.plan")}
            name="plan"
            value={state.plan}
            onChange={(plan) => set("plan", plan)}
            options={[
              { value: "solo", label: t("form.planSolo") },
              { value: "family", label: t("form.planFamily") },
              { value: "unknown", label: t("form.planUnknown") },
            ]}
          />
          <Field
            id="cr-ref"
            label={`${t("form.contractRef")} (${t("form.optional")})`}
            hint={t("form.contractRefHint")}
          >
            <Input
              id="cr-ref"
              className="auth-conversion-input"
              value={state.contractRef}
              maxLength={120}
              onChange={(e) => set("contractRef", e.target.value)}
            />
          </Field>
          {isCancel ? (
            <ChoiceRow<"next" | "date">
              legend={t("form.endDate")}
              name="endMode"
              value={state.endMode}
              onChange={(endMode) => set("endMode", endMode)}
              options={[
                { value: "next", label: t("form.endNextPossible") },
                { value: "date", label: t("form.endOnDate") },
              ]}
            >
              {state.endMode === "date" ? (
                <div className="contract-request-choice__follow">
                  <Field
                    id="cr-date"
                    label={t("form.dateLabel")}
                    error={errors.requestedDate}
                  >
                    <LocaleDateInput
                      id="cr-date"
                      className="auth-conversion-input"
                      value={state.requestedDate}
                      onChange={(v) => set("requestedDate", v)}
                    />
                  </Field>
                </div>
              ) : null}
            </ChoiceRow>
          ) : (
            <Field
              id="cr-order"
              label={`${t("form.orderDate")} (${t("form.optional")})`}
              hint={t("form.orderDateHint")}
              error={errors.orderDate}
            >
              <LocaleDateInput
                id="cr-order"
                className="auth-conversion-input"
                value={state.orderDate}
                onChange={(v) => set("orderDate", v)}
              />
            </Field>
          )}
          <Field
            id="cr-confirm"
            label={`${t("form.confirmationEmail")} (${t("form.optional")})`}
            hint={t("form.confirmationEmailHint")}
            error={errors.confirmationEmail}
          >
            <Input
              id="cr-confirm"
              type="email"
              autoComplete="email"
              className="auth-conversion-input"
              value={state.confirmationEmail}
              onChange={(e) => set("confirmationEmail", e.target.value)}
            />
          </Field>
          {/* Honeypot: hidden from people and assistive tech. */}
          <div
            aria-hidden
            className="absolute -left-[9999px] h-0 overflow-hidden"
          >
            <label htmlFor="cr-website">{t("form.honeypotLabel")}</label>
            <input
              id="cr-website"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={state.website}
              onChange={(e) => set("website", e.target.value)}
            />
          </div>
          <Button
            type="submit"
            className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
          >
            {t("form.continue")}
          </Button>
        </form>
        <p className={cn(AUTH_SECONDARY_ACTION_ROW_CLASS, "mt-6")}>
          <Link
            href={crossHref}
            className={cn(
              AUTH_TEXT_LINK_GOLD_CLASS,
              "inline-flex min-h-11 items-center",
            )}
          >
            {t(`${section}.crossLink`)}
          </Link>
        </p>
      </>
    );
  }

  return (
    <AuthMarketingPageShell
      activePage="contract"
      showSignUp={false}
      mutedBackground
    >
      <div className="auth-conversion auth-conversion--document marketing-hero-enter">
        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">{body}</div>
        </section>
      </div>
    </AuthMarketingPageShell>
  );
}

function ChoiceRow<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  children,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  children?: React.ReactNode;
}) {
  return (
    <fieldset className="contract-request-choice">
      <legend>{legend}</legend>
      <div className="contract-request-choice__row">
        {options.map((option) => (
          <label key={option.value} className="contract-request-choice__option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p className="text-sm leading-snug text-muted-foreground">{hint}</p>
      ) : null}
      <AuthFieldError id={errorId}>{error}</AuthFieldError>
    </div>
  );
}

/** Receipt built only from what the visitor entered (review + repeats). */
function receiptFromEntered(
  type: ContractRequestReceipt["type"],
  data: ContractRequestInput,
): ContractRequestReceipt {
  return {
    reference: "",
    type,
    kind: data.kind,
    extraordinaryWithoutReason: data.extraordinaryWithoutReason,
    submittedAt: new Date().toISOString(),
    name: data.name,
    email: data.email,
    confirmationEmail: data.confirmationEmail,
    plan: data.plan,
    contractRef: data.contractRef,
    requestedDate: data.requestedDate,
    orderDate: data.orderDate,
    reason: data.reason,
  };
}

function ReceiptTable({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="mt-6 divide-y divide-border rounded-lg border border-border text-sm">
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid grid-cols-[40%_1fr] gap-3 px-3 py-2"
        >
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 break-words">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

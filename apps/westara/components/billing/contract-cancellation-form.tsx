"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { CancellationLeaveLink } from "@/components/billing/contract-cancellation-leave-link";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { CancellationPrefill } from "@/lib/billing/contract-cancellation-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { isCaptainLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

const fieldClass = "captain-input captain-touch h-11 w-full";

export function ContractCancellationForm({
  prefill,
  signedIn,
}: {
  prefill: CancellationPrefill | null;
  signedIn: boolean;
}) {
  const t = useTranslations("kuendigen");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const baseId = useId();
  const [kind, setKind] = useState<"ordinary" | "extraordinary">("ordinary");
  const [reason, setReason] = useState("");
  const [name, setName] = useState(prefill?.name ?? "");
  const [accountEmail, setAccountEmail] = useState(prefill?.accountEmail ?? "");
  const [plan, setPlan] = useState<"solo" | "family" | "">(prefill?.plan ?? "");
  const [timing, setTiming] = useState<"next_possible" | "date">(
    "next_possible",
  );
  const [requestedEndOn, setRequestedEndOn] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState(
    prefill?.confirmationEmail ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (plan !== "solo" && plan !== "family")) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/cancellations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          ...(kind === "extraordinary" && reason.trim()
            ? { reason: reason.trim() }
            : {}),
          name,
          accountEmail,
          plan,
          timing,
          ...(timing === "date" ? { requestedEndOn } : {}),
          confirmationEmail,
          ...(isCaptainLocale(locale) ? { locale } : {}),
        }),
      });
      const body = (await response.json()) as {
        confirmationText?: string;
        code?: string;
      };
      if (!response.ok || !body.confirmationText) {
        setError(body.code === "RATE_LIMITED" ? t("rate") : t("error"));
        return;
      }
      setConfirmation(body.confirmationText);
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  if (confirmation) {
    return (
      <p className="mt-6 text-base text-foreground" role="status">
        {confirmation}
      </p>
    );
  }

  const trialEndsOn = prefill?.trialEndsOn;
  const trialLine = trialEndsOn
    ? t("trialLine", { date: formatDate(trialEndsOn, formatLocale) })
    : null;

  return (
    <form className="mt-6 space-y-5" onSubmit={(event) => void onSubmit(event)}>
      {trialLine ? (
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {trialLine}
        </p>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="captain-type-label text-foreground">
          {t("kindLabel")}
        </legend>
        <Choice
          name={`${baseId}-kind`}
          value="ordinary"
          checked={kind === "ordinary"}
          label={t("kindOrdinary")}
          hint={t("kindOrdinaryHint")}
          onChange={() => setKind("ordinary")}
        />
        <Choice
          name={`${baseId}-kind`}
          value="extraordinary"
          checked={kind === "extraordinary"}
          label={t("kindExtraordinary")}
          hint={t("kindExtraordinaryHint")}
          onChange={() => setKind("extraordinary")}
        />
      </fieldset>

      {kind === "extraordinary" ? (
        <label className="block space-y-1.5" htmlFor={`${baseId}-reason`}>
          <span className="captain-type-label text-foreground">
            {t("reasonLabel")}
            <span className="captain-type-meta ml-2 text-muted-foreground">
              {t("reasonHint")}
            </span>
          </span>
          <textarea
            id={`${baseId}-reason`}
            className={cn(fieldClass, "min-h-24 py-2")}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      ) : null}

      <Field
        id={`${baseId}-name`}
        label={t("nameLabel")}
        value={name}
        autoComplete="name"
        onChange={setName}
        required
      />
      <Field
        id={`${baseId}-account-email`}
        label={t("accountEmailLabel")}
        type="email"
        value={accountEmail}
        autoComplete="email"
        onChange={setAccountEmail}
        required
      />

      <fieldset className="space-y-2">
        <legend className="captain-type-label text-foreground">
          {t("planLabel")}
        </legend>
        <Choice
          name={`${baseId}-plan`}
          value="solo"
          checked={plan === "solo"}
          label={t("planSolo")}
          onChange={() => setPlan("solo")}
        />
        <Choice
          name={`${baseId}-plan`}
          value="family"
          checked={plan === "family"}
          label={t("planFamily")}
          onChange={() => setPlan("family")}
        />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="captain-type-label text-foreground">
          {t("timingLabel")}
        </legend>
        <Choice
          name={`${baseId}-timing`}
          value="next_possible"
          checked={timing === "next_possible"}
          label={t("timingNext")}
          onChange={() => setTiming("next_possible")}
        />
        <Choice
          name={`${baseId}-timing`}
          value="date"
          checked={timing === "date"}
          label={t("timingDate")}
          onChange={() => setTiming("date")}
        />
        {timing === "date" ? (
          <LocaleDateInput
            id={`${baseId}-end`}
            value={requestedEndOn}
            onChange={setRequestedEndOn}
            required
            aria-label={t("timingDate")}
            wrapperClassName="max-w-full"
          />
        ) : null}
      </fieldset>

      <Field
        id={`${baseId}-confirm-email`}
        label={t("confirmEmailLabel")}
        hint={t("confirmEmailHint")}
        type="email"
        value={confirmationEmail}
        autoComplete="email"
        onChange={setConfirmationEmail}
        required
      />

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="space-y-1">
        <button
          type="submit"
          className="captain-button captain-button-gold captain-touch h-11 w-full"
          disabled={busy || plan === ""}
          aria-busy={busy}
        >
          {busy ? t("submitting") : t("submit")}
        </button>
        <div className="text-center">
          <CancellationLeaveLink signedIn={signedIn} />
        </div>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  value,
  onChange,
  type = "text",
  autoComplete,
  required,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email";
  autoComplete?: string;
  required?: boolean;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <label className="block space-y-1.5" htmlFor={id}>
      <span className="captain-type-label text-foreground">{label}</span>
      <input
        id={id}
        className={fieldClass}
        type={type}
        value={value}
        autoComplete={autoComplete}
        required={required}
        aria-describedby={hintId}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint ? (
        <span
          id={hintId}
          className="captain-type-meta block text-pretty text-muted-foreground"
        >
          {hint}
        </span>
      ) : null}
    </label>
  );
}

function Choice({
  name,
  value,
  checked,
  label,
  hint,
  onChange,
}: {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  hint?: string;
  onChange: () => void;
}) {
  return (
    <div className="space-y-1">
      <label className="captain-touch flex min-h-11 items-center gap-3 text-base text-foreground">
        <input
          type="radio"
          name={name}
          value={value}
          checked={checked}
          required
          className="size-4 accent-[var(--captain-gold)]"
          onChange={onChange}
        />
        {label}
      </label>
      {hint ? (
        <p className="captain-type-meta pl-7 text-pretty text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

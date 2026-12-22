"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  HELP_CONTACT_CATEGORIES,
  HELP_CONTACT_MESSAGE_MAX,
  HELP_CONTACT_SUBJECT_MAX,
  type HelpContactCategory,
} from "@/lib/support/help-contact-shared";

type HelpContactFormProps = {
  name: string | null;
  email: string;
  planLabel: string | null;
};

type SubmitState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; ref: string }
  | { kind: "error"; rateLimited: boolean };

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** In-app "Hilfe & Kontakt": who you are and your tarif are already known. */
export function HelpContactForm({
  name,
  email,
  planLabel,
}: HelpContactFormProps) {
  const t = useTranslations("helpContact");
  const [category, setCategory] = useState<HelpContactCategory>("question");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<SubmitState>({ kind: "idle" });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, subject, message }),
      });
      const json = (await res.json().catch(() => null)) as {
        ref?: string;
      } | null;
      if (!res.ok || !json?.ref) {
        setState({ kind: "error", rateLimited: res.status === 429 });
        return;
      }
      setState({ kind: "sent", ref: json.ref });
    } catch {
      setState({ kind: "error", rateLimited: false });
    }
  }

  if (state.kind === "sent") {
    return (
      <div
        role="status"
        className="rounded-xl border border-border/70 p-4 sm:p-5"
        data-testid="help-contact-sent"
      >
        <h2 className="text-sm font-semibold">{t("sentTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("sentBody", { ref: state.ref, email })}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-xl border border-border/70 p-4 sm:p-5"
      data-testid="help-contact-form"
    >
      <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-muted-foreground">{t("from")}</dt>
        <dd>{name ? `${name} · ${email}` : email}</dd>
        <dt className="text-muted-foreground">{t("plan")}</dt>
        <dd>{planLabel ?? t("planUnknown")}</dd>
      </dl>

      <div className="space-y-1.5">
        <Label htmlFor="help-contact-category">{t("category")}</Label>
        <select
          id="help-contact-category"
          className={SELECT_CLASS}
          value={category}
          onChange={(e) => setCategory(e.target.value as HelpContactCategory)}
        >
          {HELP_CONTACT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`categories.${c}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="help-contact-subject">{t("subject")}</Label>
        <Input
          id="help-contact-subject"
          required
          minLength={3}
          maxLength={HELP_CONTACT_SUBJECT_MAX}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="help-contact-message">{t("message")}</Label>
        <Textarea
          id="help-contact-message"
          required
          minLength={10}
          maxLength={HELP_CONTACT_MESSAGE_MAX}
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">{t("privacyHint")}</p>
      </div>

      {state.kind === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {state.rateLimited ? t("errorRateLimited") : t("error")}
        </p>
      ) : null}

      <Button type="submit" disabled={state.kind === "sending"}>
        {state.kind === "sending" ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}

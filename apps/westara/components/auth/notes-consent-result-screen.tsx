"use client";

import Link from "next/link";

import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { Button } from "@/components/ui/button";
import { AUTH_TEXT_LINK_GOLD_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import type { EmailNotesResultCopy } from "@/lib/captain/comms/email-notes-copy-shared";
import { cn } from "@/lib/utils";

export type NotesConsentResultKind =
  | "prompt"
  | "unsubPrompt"
  | "confirmed"
  | "already"
  | "withdrawn"
  | "invalid";

type NotesConsentResultScreenProps = {
  kind: NotesConsentResultKind;
  copy: EmailNotesResultCopy;
  token?: string;
};

export function NotesConsentResultScreen({
  kind,
  copy,
  token,
}: NotesConsentResultScreenProps) {
  const title =
    kind === "prompt"
      ? copy.promptTitle
      : kind === "unsubPrompt"
        ? copy.unsubPromptTitle
        : kind === "confirmed"
          ? copy.confirmTitle
          : kind === "already"
            ? copy.alreadyTitle
            : kind === "withdrawn"
              ? copy.unsubTitle
              : copy.invalidTitle;
  const body =
    kind === "prompt"
      ? copy.promptBody
      : kind === "unsubPrompt"
        ? copy.unsubPromptBody
        : kind === "confirmed"
          ? copy.confirmBody
          : kind === "already"
            ? copy.alreadyBody
            : kind === "withdrawn"
              ? copy.unsubBody
              : copy.invalidBody;

  return (
    <AuthMarketingPageShell
      activePage="notes"
      showSignUp={false}
      mutedBackground
    >
      <div className="auth-conversion marketing-hero-enter">
        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">
            <AuthConversionFormHeader title={title} subtitle={body} />
            {kind === "prompt" && token ? (
              <form
                method="post"
                action="/api/comms/notes/confirm"
                className="mt-6"
              >
                <input type="hidden" name="token" value={token} />
                <Button
                  type="submit"
                  className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                >
                  {copy.promptCta}
                </Button>
              </form>
            ) : null}
            {kind === "unsubPrompt" && token ? (
              <form
                method="post"
                action="/api/comms/notes/unsubscribe"
                className="mt-6"
              >
                <input type="hidden" name="token" value={token} />
                <Button
                  type="submit"
                  className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                >
                  {copy.unsubPromptCta}
                </Button>
              </form>
            ) : null}
            <p className="mt-6 text-center">
              <Link href="/login" className={AUTH_TEXT_LINK_GOLD_CLASS}>
                {copy.signIn}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </AuthMarketingPageShell>
  );
}

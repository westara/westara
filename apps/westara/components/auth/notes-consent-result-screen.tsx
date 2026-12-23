"use client";

import Link from "next/link";

import { AuthStage, AuthStageHeader } from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import type { EmailNotesResultCopy } from "@/lib/captain/comms/email-notes-copy-shared";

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

  const action =
    kind === "prompt"
      ? { href: "/api/comms/notes/confirm", label: copy.promptCta }
      : kind === "unsubPrompt"
        ? { href: "/api/comms/notes/unsubscribe", label: copy.unsubPromptCta }
        : null;

  return (
    <AuthStage>
      <AuthStageHeader title={title} sub={body} />
      <div className="auth-stage__body">
        {action && token ? (
          <form method="post" action={action.href}>
            <input type="hidden" name="token" value={token} />
            <StageButton type="submit">{action.label}</StageButton>
          </form>
        ) : null}
        <p className="auth-stage__switch">
          <Link href="/login" className="auth-link">
            {copy.signIn}
          </Link>
        </p>
      </div>
    </AuthStage>
  );
}

import type { Metadata } from "next";

import { NotesConsentResultScreen } from "@/components/auth/notes-consent-result-screen";
import { peekNotesUnsubscribeToken } from "@/lib/captain/comms/email-notes-consent";
import { emailNotesResultCopy } from "@/lib/captain/comms/email-notes-copy-shared";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";

type PageProps = {
  searchParams: Promise<{
    token?: string | string[];
    result?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await resolveRequestAppLocale();
  const copy = emailNotesResultCopy(locale);
  return {
    title: copy.pageTitleUnsub,
    robots: { index: false, follow: false },
  };
}

export default async function NotesUnsubscribePage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  const token = firstParam(params.token).trim();
  const result = firstParam(params.result).trim();
  const peek = token ? await peekNotesUnsubscribeToken(token) : "invalid";
  const locale = await resolveRequestAppLocale();
  const copy = emailNotesResultCopy(locale);

  const kind =
    result === "invalid"
      ? ("invalid" as const)
      : result === "withdrawn" || result === "already" || peek === "already"
        ? ("withdrawn" as const)
        : peek === "active"
          ? ("unsubPrompt" as const)
          : ("invalid" as const);

  return (
    <NotesConsentResultScreen
      kind={kind}
      copy={copy}
      token={kind === "unsubPrompt" ? token : undefined}
    />
  );
}

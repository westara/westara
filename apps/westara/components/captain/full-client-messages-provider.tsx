import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";

import { omitHelpContentFromClientMessages } from "@/lib/i18n/client-messages-shared";

/**
 * The root layout ships only `ROOT_CLIENT_MESSAGE_PATHS` to the browser so
 * /login and /register stay light. Trees that read other namespaces
 * (Captain shell, ops, onboarding, setup) wrap themselves in this provider,
 * which carries the full catalog (Help articles stay out, as in the root).
 */
export async function FullClientMessagesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={omitHelpContentFromClientMessages(messages)}
    >
      {children}
    </NextIntlClientProvider>
  );
}

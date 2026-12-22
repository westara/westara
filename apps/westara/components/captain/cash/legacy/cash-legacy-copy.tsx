"use client";

import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import type { ReactNode } from "react";

/**
 * Flag off (PORTEMONNAIE_COMING_ENABLED unset): children read the `cash`
 * namespace exactly as it is on main (7de90601f), snapshotted in
 * messages.cashLegacy. The COPY.json sync for the flag-on Portemonnaie
 * therefore never changes what prod users see. Delete with the flag.
 */
export function CashLegacyCopy({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const messages = useMessages();
  const legacy = (messages as Record<string, unknown>).cashLegacy;
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...messages, cash: legacy as never }}
    >
      {children}
    </NextIntlClientProvider>
  );
}

"use client";

import { useMessages } from "next-intl";
import { useCallback, useMemo } from "react";

import { lookupNavHint } from "@/lib/captain/nav/nav-hints-shared";

type NavMessages = {
  nav?: {
    hints?: Record<string, string>;
  };
};

export function useNavHintForHref() {
  const messages = useMessages() as NavMessages;
  const hints = useMemo(() => messages.nav?.hints ?? {}, [messages.nav?.hints]);

  return useCallback(
    (href: string): string | undefined => lookupNavHint(hints, href),
    [hints],
  );
}

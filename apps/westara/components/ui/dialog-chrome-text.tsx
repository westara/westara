"use client";

import { useTranslations } from "next-intl";
import { Component, type ReactNode } from "react";

/**
 * English chrome used when a sheet or confirm dialog renders outside
 * `NextIntlClientProvider` (unit tests, and any tree that has no intl
 * context). The hook throws in that case; an error boundary is the
 * supported way to keep the dialog mounted.
 */
const FALLBACK = {
  "dialog.close": "Close",
  "dialog.cancel": "Cancel",
  "dialog.confirm": "Confirm",
} as const;

type DialogChromeKey = keyof typeof FALLBACK;

type BoundaryProps = {
  fallback: string;
  children: ReactNode;
};

type BoundaryState = {
  failed: boolean;
};

class DialogChromeBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function DialogChromeMessage({ messageKey }: { messageKey: DialogChromeKey }) {
  const t = useTranslations("common");
  switch (messageKey) {
    case "dialog.close":
      return t("dialog.close");
    case "dialog.cancel":
      return t("dialog.cancel");
    case "dialog.confirm":
      return t("dialog.confirm");
    default: {
      const unreachable: never = messageKey;
      return unreachable;
    }
  }
}

export function DialogChromeText({
  messageKey,
}: {
  messageKey: DialogChromeKey;
}) {
  return (
    <DialogChromeBoundary fallback={FALLBACK[messageKey]}>
      <DialogChromeMessage messageKey={messageKey} />
    </DialogChromeBoundary>
  );
}

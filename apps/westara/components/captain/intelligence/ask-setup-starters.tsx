"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

/** Each question opens the Help article that answers it. Nothing is sent. */
const SETUP_STARTERS = [
  { key: "account", href: "/help?item=accounts-registry" },
  { key: "import", href: "/help?item=household-bank-import" },
  { key: "order", href: "/help?item=start-setup-order" },
] as const;

/** First questions while there are no numbers to ask about yet. */
export function AskSetupStarters({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations("aiAssistant.setupStarters");
  return SETUP_STARTERS.map(({ key, href }) => (
    <Link
      key={key}
      href={href}
      className="ask-starter ask-starter--link captain-focus-ring"
      onClick={onNavigate}
    >
      <span className="ask-starter__q">{t(key)}</span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </Link>
  ));
}

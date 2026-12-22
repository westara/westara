"use client";

import {
  CONTRACT_ACTION_PATHS,
  contractActionLinkLabels,
} from "@captain/marketing-shared";
import { FileX2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useLocale } from "next-intl";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * § 312k / § 356a links for inline legal micro-lines (login, sign-up,
 * verify). Renders with a leading separator: " · Verträge hier kündigen · …".
 */
export function ContractActionInlineLinks({
  className,
}: {
  className?: string;
}) {
  const labels = contractActionLinkLabels(useLocale());
  return (
    <>
      {" · "}
      <Link href={CONTRACT_ACTION_PATHS.cancel} className={className}>
        {labels.cancel}
      </Link>
      {" · "}
      <Link href={CONTRACT_ACTION_PATHS.withdraw} className={className}>
        {labels.withdraw}
      </Link>
    </>
  );
}

/** Stacked variant for app menus / footers. */
export function ContractActionLinkList({
  linkClassName,
  className,
}: {
  linkClassName?: string;
  className?: string;
}) {
  const labels = contractActionLinkLabels(useLocale());
  return (
    <ul className={className}>
      <li>
        <Link href={CONTRACT_ACTION_PATHS.cancel} className={linkClassName}>
          {labels.cancel}
        </Link>
      </li>
      <li>
        <Link href={CONTRACT_ACTION_PATHS.withdraw} className={linkClassName}>
          {labels.withdraw}
        </Link>
      </li>
    </ul>
  );
}

/**
 * Collapsed sidebar: icon + tooltip, so § 312k / § 356a stay one click away
 * even when the rail is narrow (PR #21 review).
 */
export function ContractActionIconLinks({ className }: { className?: string }) {
  const labels = contractActionLinkLabels(useLocale());
  const items = [
    { href: CONTRACT_ACTION_PATHS.cancel, label: labels.cancel, Icon: FileX2 },
    {
      href: CONTRACT_ACTION_PATHS.withdraw,
      label: labels.withdraw,
      Icon: Undo2,
    },
  ];
  return (
    <ul className={className}>
      {items.map(({ href, label, Icon }) => (
        <li key={href}>
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href={href}
                  aria-label={label}
                  className="mx-auto flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                >
                  <Icon className="size-4" aria-hidden />
                </Link>
              }
            />
            <TooltipContent variant="panel" side="right" sideOffset={10}>
              <span className="text-sm font-medium">{label}</span>
            </TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}

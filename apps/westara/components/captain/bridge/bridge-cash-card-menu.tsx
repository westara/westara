"use client";

import { EyeOff, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";

import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { writeBridgeCashCardHidden } from "@/lib/captain/bridge/bridge-cash-card-hidden-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

/** ⋮ on the wallet card: use a cash account you already have, or hide it. */
export function BridgeCashCardMenu({
  existing = [],
  busy = false,
  onUseExisting,
}: {
  existing?: readonly { id: string; name: string }[];
  busy?: boolean;
  onUseExisting: (accountId: string) => void;
}) {
  const t = useTranslations("cash");
  const hide = () => {
    writeBridgeCashCardHidden(true);
    toast.message(t("card.hiddenToast"), {
      action: {
        label: t("toast.undo"),
        onClick: () => writeBridgeCashCardHidden(false),
      },
    });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <CaptainGhostOverflowButton
            className="captain-touch"
            aria-label={t("card.menuAria")}
            data-bridge-cash-menu=""
          />
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        {existing.map((account) => (
          <DropdownMenuItem
            key={account.id}
            disabled={busy}
            className="min-h-11 gap-2"
            onClick={() => onUseExisting(account.id)}
          >
            <Wallet className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">
              {t("empty.importExisting")} · {account.name}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          className="min-h-11 gap-2"
          data-bridge-cash-hide=""
          onClick={hide}
        >
          <EyeOff className="size-3.5 shrink-0" aria-hidden />
          {t("card.hide")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

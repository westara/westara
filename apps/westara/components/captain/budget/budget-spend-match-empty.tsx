"use client";

import { useTranslations } from "next-intl";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { CAPTAIN_EMPTY_BTN_OUTLINE } from "@/lib/captain/core/ui-classes-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Search or view filter missed every booking. A truly empty period stays on no-bookings. */
export function BudgetSpendMatchEmpty({
  query,
  onClear,
}: {
  query?: string;
  onClear: () => void;
}) {
  const t = useTranslations("budget");
  const trimmed = query?.trim() ?? "";
  return (
    <CaptainEmptyState
      variant="calm"
      picture={<Illustration name="search-no-results" />}
      title={t("spendPage.noMatchTitle")}
      description={
        trimmed
          ? formatMessage(t.raw("spendPage.noMatchSearch"), { query: trimmed })
          : t("spendPage.noMatchFilter")
      }
    >
      <Button
        type="button"
        variant="outline"
        className={CAPTAIN_EMPTY_BTN_OUTLINE}
        onClick={onClear}
      >
        {t("spendPage.noMatchClear")}
      </Button>
    </CaptainEmptyState>
  );
}

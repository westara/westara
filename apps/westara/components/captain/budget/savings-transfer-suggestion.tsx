"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { SavingsSuggestionGroup } from "@/lib/captain/budget/savings-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type InboxResponse = {
  savingsSuggestions?: SavingsSuggestionGroup[];
};

type AcceptResponse = {
  applied: number;
  remaining: number;
};

type SavingsTransferSuggestionProps = {
  onChanged: () => void;
};

function withPerson(path: string, person: string | null): string {
  if (!person) return path;
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}${HOUSEHOLD_PERSON_QUERY}=${encodeURIComponent(person)}`;
}

/**
 * One Sparen booking that looks like an own-account move.
 * Nothing changes until the captain confirms. Similar lines are that pair only.
 */
export function SavingsTransferSuggestion({
  onChanged,
}: SavingsTransferSuggestionProps) {
  const t = useTranslations("budget.autopilot.ownTransfers");
  const searchParams = useSearchParams();
  const person = searchParams.get(HOUSEHOLD_PERSON_QUERY);
  const [suggestion, setSuggestion] = useState<SavingsSuggestionGroup | null>(
    null,
  );
  const [showSimilar, setShowSimilar] = useState(false);
  const [pending, setPending] = useState<"one" | "similar" | "dismiss" | null>(
    null,
  );
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (showSimilar) return;
    const generation = reloadToken;
    let cancelled = false;
    void captainFetchJson<InboxResponse>(
      withPerson("/api/budget/own-transfers", person),
    )
      .then((data) => {
        if (cancelled || generation !== reloadToken) return;
        setSuggestion(data.savingsSuggestions?.[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setSuggestion(null);
      });
    return () => {
      cancelled = true;
    };
  }, [person, reloadToken, showSimilar]);

  if (!suggestion) return null;

  const similarCount = suggestion.similarExpenseIds.length;

  async function post(action: "accept-one" | "accept-similar" | "dismiss") {
    if (!suggestion || pending) return;
    const kind =
      action === "accept-one"
        ? "one"
        : action === "accept-similar"
          ? "similar"
          : "dismiss";
    setPending(kind);
    try {
      await captainFetchJson<AcceptResponse>(
        withPerson("/api/budget/own-transfers", person),
        {
          method: "POST",
          body: JSON.stringify({ pairKey: suggestion.pairKey, action }),
        },
      );
      if (action === "dismiss") {
        toast.success(t("dismissed"));
        setSuggestion(null);
        setShowSimilar(false);
        setReloadToken((token) => token + 1);
        return;
      }
      if (action === "accept-one" && similarCount > 0) {
        setShowSimilar(true);
        onChanged();
        return;
      }
      toast.success(t("savingsSimilarDone"));
      setSuggestion(null);
      setShowSimilar(false);
      setReloadToken((token) => token + 1);
      onChanged();
    } catch {
      toast.error(t("failed"));
    } finally {
      setPending(null);
    }
  }

  return (
    <section
      data-testid="savings-transfer-suggestion"
      className="rounded-xl border border-border/40 bg-card/60 px-4 py-3"
    >
      <p className="text-base leading-snug text-foreground md:text-sm">
        {formatMessage(t.raw("savingsInbox"), {
          account: suggestion.toAccountLabel,
        })}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {showSimilar ? (
          <Button
            type="button"
            variant="gold"
            className="captain-touch h-11 px-3 text-base sm:h-10 sm:text-sm"
            disabled={pending != null}
            data-testid="savings-similar"
            onClick={() => void post("accept-similar")}
          >
            {pending === "similar" ? t("working") : t("savingsSimilar")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="gold"
            className="captain-touch h-11 px-3 text-base sm:h-10 sm:text-sm"
            disabled={pending != null}
            data-testid="savings-accept-one"
            onClick={() => void post("accept-one")}
          >
            {pending === "one" ? t("working") : t("accept")}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          className="captain-touch h-11 px-3 text-base sm:h-10 sm:text-sm"
          disabled={pending != null}
          onClick={() => void post("dismiss")}
        >
          {t("leave")}
        </Button>
      </div>
    </section>
  );
}

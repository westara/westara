"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { CaptainStatusDot } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import {
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatDateTime, formatQty } from "@/lib/captain/core/formatters";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import type {
  TradingViewSignalDetail,
  TradingViewSignalListItem,
  TradingViewWebhookIssued,
  TradingViewWebhookStatus,
} from "@/lib/captain/tradingview/tradingview-types-shared";

const STATUS_KEY = ["tradingview", "webhook"] as const;
const SIGNALS_KEY = ["tradingview", "signals"] as const;
const HELP_HREF = "/help?item=prices-tradingview";

const GOLD_BTN =
  "h-11 min-h-11 w-full captain-touch px-4 sm:w-auto md:h-10 md:min-h-10";
const QUIET_BTN =
  "h-11 min-h-11 w-full captain-touch px-4 sm:w-auto md:h-10 md:min-h-10";
const TEXT_ACTION =
  "captain-focus-ring captain-touch inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50 md:min-h-10";

export function TradingViewSignalsPanel() {
  const t = useTranslations("tradingview");
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<"issue" | "revoke" | "archive" | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [symbolFilter, setSymbolFilter] = useState("");
  const [rawById, setRawById] = useState<Record<string, string>>({});

  const statusQuery = useQuery({
    queryKey: STATUS_KEY,
    queryFn: () =>
      captainFetchJson<TradingViewWebhookStatus>("/api/tradingview/webhook"),
  });
  const signalsQuery = useQuery({
    queryKey: SIGNALS_KEY,
    queryFn: async () => {
      const result = await captainFetchJson<{
        signals: TradingViewSignalListItem[];
      }>("/api/tradingview/signals");
      return result.signals;
    },
  });

  const status = statusQuery.data;
  const needle = symbolFilter.trim().toUpperCase();
  const signals = (signalsQuery.data ?? []).filter((signal) => {
    if (!needle) return true;
    return (signal.symbol ?? "").toUpperCase().includes(needle);
  });
  const ready = statusQuery.isSuccess && busy === null;

  async function issue() {
    setBusy("issue");
    try {
      const issued = await captainFetchJson<TradingViewWebhookIssued>(
        "/api/tradingview/webhook",
        { method: "POST" },
      );
      setFreshUrl(issued.url);
      setCopied(false);
      setRotateOpen(false);
      await statusQuery.refetch();
    } catch (error) {
      toastCaptainError(t("saveFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  async function revoke() {
    setBusy("revoke");
    try {
      await captainFetchJson("/api/tradingview/webhook", { method: "DELETE" });
      setFreshUrl(null);
      setCopied(false);
      setRevokeOpen(false);
      await statusQuery.refetch();
    } catch (error) {
      toastCaptainError(t("revokeFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  async function copyUrl() {
    if (!freshUrl) return;
    try {
      await navigator.clipboard.writeText(freshUrl);
      setCopied(true);
      captainToast.success(t("copied"));
    } catch (error) {
      toastCaptainError(t("saveFailed"), error);
    }
  }

  async function archive(id: string) {
    setBusy("archive");
    try {
      await captainFetchJson(`/api/tradingview/signals/${id}/archive`, {
        method: "POST",
      });
      await signalsQuery.refetch();
    } catch (error) {
      toastCaptainError(t("archiveFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  async function toggleRaw(id: string) {
    if (rawById[id]) {
      setRawById((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    try {
      const detail = await captainFetchJson<TradingViewSignalDetail>(
        `/api/tradingview/signals/${id}`,
      );
      setRawById((current) => ({ ...current, [id]: detail.rawPayload }));
    } catch (error) {
      toastCaptainError(t("loadFailed"), error);
    }
  }

  const filteredEmpty =
    needle.length > 0 && (signalsQuery.data?.length ?? 0) > 0;

  return (
    <section id="tradingview" className="scroll-mt-28 space-y-6">
      <ProfileSettingsGroup title={t("title")}>
        <ProfileSettingsRow
          label={t("statusLabel")}
          description={t("description")}
          align="start"
        >
          <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
            <CaptainStatusDot tone={status?.active ? "ok" : "idle"} />
            {status?.active ? t("active") : status ? t("inactive") : "—"}
          </span>
        </ProfileSettingsRow>

        <ProfileSettingsRow label={t("lastUsedLabel")} align="start">
          <p className="text-sm font-medium text-foreground">
            {status?.lastUsedAt ? (
              <FormattedDate
                text={formatDateTime(status.lastUsedAt, formatLocale)}
              />
            ) : statusQuery.isSuccess ? (
              t("neverUsed")
            ) : (
              "—"
            )}
          </p>
        </ProfileSettingsRow>

        {status?.active && status.hint ? (
          <ProfileSettingsRow label={t("hintLabel")}>
            <p className="font-mono text-sm tabular-nums text-foreground">
              {status.hint}
            </p>
          </ProfileSettingsRow>
        ) : null}

        <ProfileSettingsRow
          label={t("addressLabel")}
          description={freshUrl ? t("shownOnce") : t("howto")}
          layout="stack"
          align="start"
        >
          <div className="space-y-3">
            {freshUrl ? (
              <input
                readOnly
                value={freshUrl}
                aria-label={t("addressLabel")}
                className="captain-input captain-focus-ring h-11 w-full font-mono text-base md:h-10 md:text-sm"
                onFocus={(event) => event.currentTarget.select()}
              />
            ) : null}
            {statusQuery.isError ? (
              <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {freshUrl ? (
                <Button
                  type="button"
                  variant="gold"
                  className={GOLD_BTN}
                  onClick={() => void copyUrl()}
                >
                  {copied ? t("copied") : t("copy")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="gold"
                  className={GOLD_BTN}
                  disabled={!ready}
                  onClick={() => {
                    if (status?.active) {
                      setRotateOpen(true);
                      return;
                    }
                    void issue();
                  }}
                >
                  {status?.active ? t("regenerate") : t("generate")}
                </Button>
              )}
              {freshUrl && status?.active ? (
                <Button
                  type="button"
                  variant="outline"
                  className={QUIET_BTN}
                  disabled={busy !== null}
                  onClick={() => setRotateOpen(true)}
                >
                  {t("regenerate")}
                </Button>
              ) : null}
              {status?.active ? (
                <Button
                  type="button"
                  variant="outline"
                  className={QUIET_BTN}
                  disabled={busy !== null}
                  onClick={() => setRevokeOpen(true)}
                >
                  {t("revoke")}
                </Button>
              ) : null}
            </div>
          </div>
        </ProfileSettingsRow>

        <ProfileSettingsRow label={t("helpLabel")}>
          <Link
            href={HELP_HREF}
            className="captain-focus-ring captain-touch inline-flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline md:min-h-10"
          >
            {t("openHelp")}
          </Link>
        </ProfileSettingsRow>
      </ProfileSettingsGroup>

      <ProfileSettingsGroup title={t("signalsTitle")}>
        <div className="profile-settings-row">
          <input
            value={symbolFilter}
            onChange={(event) => setSymbolFilter(event.target.value)}
            placeholder={t("filter")}
            aria-label={t("filter")}
            className="captain-input captain-focus-ring h-11 w-full md:h-10 md:max-w-56"
          />
        </div>
        {signalsQuery.isPending ? null : signalsQuery.isError ? (
          <p className="profile-settings-row text-sm text-muted-foreground">
            {t("loadFailed")}
          </p>
        ) : signals.length === 0 ? (
          <p className="profile-settings-row text-sm text-muted-foreground">
            {filteredEmpty ? t("emptyFilter") : t("empty")}
          </p>
        ) : (
          <ul className="divide-y divide-border/45">
            {signals.map((signal) => (
              <li key={signal.id} className="profile-settings-row space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="text-base font-medium text-foreground">
                      {signal.symbol ?? t("unmatched")}
                      {signal.action ? ` · ${signal.action}` : ""}
                      {signal.price ? (
                        <>
                          {" · "}
                          <FormattedNumericText
                            text={formatQty(Number(signal.price), formatLocale)}
                          />
                        </>
                      ) : null}
                    </p>
                    <p className="captain-type-meta text-muted-foreground">
                      <FormattedDate
                        text={formatDateTime(signal.receivedAt, formatLocale)}
                      />
                      {" · "}
                      {signal.holdingId ? t("matched") : t("unmatched")}
                      {signal.parseError ? ` · ${t("parseError")}` : ""}
                    </p>
                    {signal.message ? (
                      <p className="line-clamp-3 text-sm text-muted-foreground">
                        {signal.message}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-4">
                    <button
                      type="button"
                      className={TEXT_ACTION}
                      onClick={() => void toggleRaw(signal.id)}
                    >
                      {rawById[signal.id] ? t("hideRaw") : t("raw")}
                    </button>
                    <button
                      type="button"
                      className={TEXT_ACTION}
                      disabled={busy !== null}
                      onClick={() => void archive(signal.id)}
                    >
                      {t("archive")}
                    </button>
                  </div>
                </div>
                {rawById[signal.id] ? (
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted/40 p-3 font-mono text-sm text-foreground">
                    {rawById[signal.id]}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </ProfileSettingsGroup>

      <CaptainConfirmDialog
        open={rotateOpen}
        onOpenChange={setRotateOpen}
        title={t("confirmRotateTitle")}
        description={t("confirmRotateBody")}
        confirmLabel={t("regenerate")}
        cancelLabel={t("cancel")}
        variant="destructive"
        loading={busy === "issue"}
        onConfirm={() => void issue()}
      />

      <CaptainConfirmDialog
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        title={t("confirmRevokeTitle")}
        description={t("confirmRevokeBody")}
        confirmLabel={t("revoke")}
        cancelLabel={t("cancel")}
        variant="destructive"
        loading={busy === "revoke"}
        onConfirm={() => void revoke()}
      />
    </section>
  );
}

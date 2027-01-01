"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { Info } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

export type NoBuiltInAiSource = "self_hosted" | "free" | "no_ai";

export type NoBuiltInAiHintSpot =
  | "import_rows"
  | "receipt_leftovers"
  | "account_mapping"
  | "new_for_you";

export const MCP_CONNECT_HELP_HREF = "/help?item=mcp-connect";
export const NO_AI_SETTINGS_HREF = "/settings/integrations#intelligence";

type NoBuiltInAiNoticeProps = {
  source: NoBuiltInAiSource;
  variant?: "settings" | "help";
  className?: string;
};

/**
 * Shared "no built-in AI" notice for self-hosted installs, the Free plan,
 * and members who turned automatic AI off (card 363901386).
 *
 * The MCP invitation (benefit line and "How to connect") only renders where
 * the MCP connector is on, and the self-hosted and Free bodies get the MCP
 * caveat sentence only then (L-362).
 */
export function NoBuiltInAiNotice({
  source,
  variant = "settings",
  className,
}: NoBuiltInAiNoticeProps) {
  const t = useTranslations("noBuiltInAi");
  // Outside the deployment provider (unit tests) treat MCP as off.
  const mcpEnabled =
    useOptionalDeploymentRuntime()?.mcpConnectorEnabled === true;
  const titleKey = "notice." + source + ".title";
  const bodyKey = "notice." + source + ".body";
  const showMcpCaveat =
    mcpEnabled && (source === "self_hosted" || source === "free");

  let body = t(bodyKey);
  if (showMcpCaveat) {
    const caveat = t("notice.mcpCaveat");
    const scope = source === "free" ? t("notice.free.scope") : "";
    if (scope && body.endsWith(scope)) {
      // Keep the Free scope sentence last: lead, caveat, scope.
      const lead = body.slice(0, body.length - scope.length).trim();
      body = lead + " " + caveat + " " + scope;
    } else {
      body = body + " " + caveat;
    }
  }

  const showFreeUpgrade = source === "free";

  return (
    <div
      role="status"
      data-slot="no-built-in-ai-notice"
      data-source={source}
      data-variant={variant}
      data-mcp={mcpEnabled ? "on" : "off"}
      className={
        className ??
        "rounded-xl border border-border/70 bg-card/70 px-4 py-3.5 text-sm leading-relaxed text-foreground"
      }
    >
      <p className="font-medium text-foreground">{t(titleKey)}</p>
      <p className="mt-1 text-muted-foreground">{body}</p>
      {mcpEnabled ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          {t("notice.benefit")}
        </p>
      ) : null}
      {mcpEnabled || showFreeUpgrade ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {mcpEnabled ? (
            <Link
              href={MCP_CONNECT_HELP_HREF}
              className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("notice.howToConnect")}
            </Link>
          ) : null}
          {showFreeUpgrade ? (
            <Link
              href={SETTINGS_BILLING_PATH + "?plan=solo&source=no_ai_notice"}
              className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("notice.freeUpgrade")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type NoBuiltInAiHintProps = {
  source: NoBuiltInAiSource;
  spot: NoBuiltInAiHintSpot;
  /** Shown only when a weaker result actually happened (e.g. leftovers > 0). */
  show: boolean;
  className?: string;
};

/**
 * Subtle inline hint shown only where a result came out weaker without AI.
 * No banner or modal; links to the Settings notice.
 */
export function NoBuiltInAiHint({
  source,
  spot,
  show,
  className,
}: NoBuiltInAiHintProps) {
  const t = useTranslations("noBuiltInAi");
  if (!show) return null;

  const spotKey = `hints.${source}.${spot}` as const;

  return (
    <p
      data-slot="no-built-in-ai-hint"
      data-source={source}
      data-spot={spot}
      className={
        className ??
        "mt-1.5 inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground"
      }
    >
      <Info className="size-3.5 shrink-0 opacity-75" aria-hidden />
      <span>{t(spotKey)}</span>
      <Link
        href={NO_AI_SETTINGS_HREF}
        className="underline underline-offset-2 hover:text-foreground"
      >
        {t("hints.learnMore")}
      </Link>
    </p>
  );
}

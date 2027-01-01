"use client";

import { FileSpreadsheet, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { BridgeActivationChecklistGate } from "@/components/captain/bridge/bridge-activation-checklist-gate";
import { useBridgeAddAccount } from "@/components/captain/bridge/bridge-add-account";
import { BridgePreviewFigure } from "@/components/captain/bridge/bridge-preview-figure";
import { BridgePreviewLinkCard } from "@/components/captain/bridge/bridge-preview-link-card";
import { Button } from "@/components/ui/button";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  ACTIVATION_FETCH_HAND_HREF,
  ACTIVATION_FETCH_IMPORT_HREF,
  type ActivationFeatureAccess,
  type ActivationStepId,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { bridgeHomeHref } from "@/lib/captain/bridge/bridge-home-shared";
import {
  type BridgePreviewCardId,
  type BridgePreviewRow,
  hasPreviewLead,
  previewRowsBesideSetup,
  type SetupCardStatus,
} from "@/lib/captain/bridge/bridge-preview-cards-shared";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  type FamilyWealthOnboardingSnapshot,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
} from "@/lib/captain/core/ui-classes-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

const BROKER_IMPORT_HREF = "/import";

type LeadAction = {
  href: string;
  label: string;
  icon?: "add" | "file";
  /** Opens on this page instead of following `href`. */
  open?: (() => void) | null;
};

type Lead = {
  title: string;
  text: string;
  primary: LeadAction;
  secondary: LeadAction;
};

type BridgePreviewCardsProps = {
  rows: readonly BridgePreviewRow[];
  snapshot: FamilyWealthOnboardingSnapshot;
  features?: ActivationFeatureAccess;
  /** The setup step that fills this dashboard; it opens first. */
  leadStep?: ActivationStepId;
  /** Another card on the page asks first. */
  quietCta?: boolean;
  /** The viewed `?person=`; every link keeps it. */
  person?: string | null;
  /** Cards the page can fill already; they stand in the place of the drawing. */
  real?: Partial<Record<BridgePreviewCardId, ReactNode>>;
};

function PreviewLead({ id, lead }: { id: BridgePreviewCardId; lead: Lead }) {
  const icon = (action: LeadAction) =>
    action.icon === "add" ? (
      <Plus className="size-3.5" aria-hidden />
    ) : action.icon === "file" ? (
      <FileSpreadsheet className="size-3.5" aria-hidden />
    ) : null;
  return (
    <div className="bridge-preview__card bridge-preview__card--lead">
      <div className="bridge-preview__copy">
        <h3 className="bridge-preview__lead-title">{lead.title}</h3>
        <p className="bridge-preview__lead-text">{lead.text}</p>
        <div className="bridge-preview__actions">
          <Button
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            {...(lead.primary.open
              ? { type: "button" as const, onClick: lead.primary.open }
              : { render: <Link href={lead.primary.href} /> })}
          >
            {icon(lead.primary)}
            {lead.primary.label}
          </Button>
          <Button
            variant="outline"
            className={CAPTAIN_EMPTY_BTN_OUTLINE}
            render={<Link href={lead.secondary.href} />}
          >
            {icon(lead.secondary)}
            {lead.secondary.label}
          </Button>
        </div>
      </div>
      <BridgePreviewFigure id={id} />
    </div>
  );
}

/**
 * An empty dashboard: the cards to come, drawn faintly where they will stand.
 * The first slot holds the one gold step, Einrichten while it is open and the
 * lead card after that. Every other card is a quiet link to what fills it.
 */
export function BridgePreviewCards({
  rows,
  snapshot,
  features,
  leadStep,
  quietCta,
  person = null,
  real = {},
}: BridgePreviewCardsProps) {
  // What was closed or put off is on this device. Until the setup card has
  // read it, nothing is drawn, so the first slot never changes hands on load.
  const [setup, setSetup] = useState<SetupCardStatus | null>(null);
  const { focus } = useCaptainFocus();
  const t = useTranslations("bridge.preview");
  const tCash = useTranslations("cash");
  const tGoals = useTranslations("pages.savingsGoals");
  const { charts, kpi } = useBridgeCopy();
  const family = useFamilyWealthCopy();
  const fleet = useFleetCopy();

  const addAccount = useBridgeAddAccount();

  const canLead = hasPreviewLead(rows);
  const setupLeads = canLead && setup === "live";
  const shownRows =
    setup === null ? [] : setupLeads ? previewRowsBesideSetup(rows) : rows;

  const link = (href: string) => withHouseholdPersonQuery(href, person);
  const accountsHref = link(FAMILY_WEALTH_ACCOUNTS_HREF);
  const captureHref = link(resolveInvestCaptureHref(snapshot));
  const brokerImport: LeadAction = {
    href: link(BROKER_IMPORT_HREF),
    label: fleet.emptyCtaImport,
    icon: "file",
  };
  const addAccounts: LeadAction = {
    href: accountsHref,
    label: family.activationStepAccountsCta,
    icon: "add",
    open: addAccount,
  };

  const wealthLead: Lead =
    focus === "portfolio"
      ? {
          title: family.bridgeEmptyTitle,
          text: family.bridgeEmptyDescription,
          primary: brokerImport,
          secondary: {
            href: captureHref,
            label: snapshot.hasPortfolioAccount
              ? fleet.emptyCtaLogbook
              : family.onboardingSetupPortfolioCta,
            icon: "add",
          },
        }
      : {
          title: family.bridgeEmptyTitleWealthHousehold,
          text: family.bridgeEmptyDescriptionWealthHousehold,
          primary: addAccounts,
          secondary:
            focus === "household"
              ? {
                  href: bridgeHomeHref("household", person ? { person } : {}),
                  label: family.bridgeEmptyWealthHouseholdLink,
                }
              : brokerImport,
        };
  const leads: Partial<Record<BridgePreviewCardId, Lead>> = {
    wealth: wealthLead,
    cashflow: {
      title: t("householdTitle"),
      text: t("householdText"),
      primary: {
        href: link(ACTIVATION_FETCH_IMPORT_HREF),
        label: family.activationEmptyTileBankTitle,
        icon: "file",
      },
      secondary: {
        href: link(ACTIVATION_FETCH_HAND_HREF),
        label: family.onboardingLogCta,
        icon: "add",
      },
    },
  };
  const quiet: Record<
    Exclude<BridgePreviewCardId, "wealth">,
    { title: string; text: string; href: string }
  > = {
    cashflow: {
      title: charts.cashflowPeriodThis,
      text: t("month"),
      href: link(ACTIVATION_FETCH_IMPORT_HREF),
    },
    accounts: {
      title: kpi.accountsTitle,
      text: t("accounts"),
      href: accountsHref,
    },
    allocation: {
      title: charts.allocation,
      text: t("allocation"),
      href: link(BROKER_IMPORT_HREF),
    },
    trades: {
      title: charts.recentTrades,
      text: t("trades"),
      href: captureHref,
    },
    categories: {
      title: charts.categoriesTitle,
      text: t("categories"),
      href: link(ACTIVATION_FETCH_IMPORT_HREF),
    },
    goals: {
      title: tGoals("title"),
      text: charts.goalsEmptyText,
      href: link("/budget/goals"),
    },
    bookings: {
      title: charts.recentBookings,
      text: t("bookings"),
      href: link(ACTIVATION_FETCH_HAND_HREF),
    },
    cash: { title: tCash("walletLabel"), text: t("cash"), href: link("/cash") },
  };

  return (
    <section
      className="bridge-preview-section"
      aria-labelledby="bridge-preview-heading"
      data-testid="bridge-preview-cards"
      hidden={setup === null}
    >
      <h2 id="bridge-preview-heading" className="sr-only">
        {t("heading")}
      </h2>
      <ul className="bridge-preview fleet-stagger">
        <li
          key="setup"
          data-span={setupLeads ? "wide" : "full"}
          data-preview-setup=""
          hidden={setup === null || setup === "none"}
        >
          <BridgeActivationChecklistGate
            snapshot={snapshot}
            features={features}
            emptyDashboard={canLead}
            leadStep={leadStep}
            quietCta={quietCta}
            onStatus={setSetup}
          />
        </li>
        {shownRows.flatMap((row, rowIndex) =>
          row.map((id, index) => {
            const lead = setupLeads ? undefined : leads[id];
            const span =
              setupLeads && rowIndex === 0
                ? "side"
                : row.length === 1
                  ? "full"
                  : index === 0
                    ? "wide"
                    : "side";
            if (lead) {
              return (
                <li key={id} data-span={span} data-preview={id}>
                  <PreviewLead id={id} lead={lead} />
                </li>
              );
            }
            if (real[id]) {
              return (
                <li key={id} data-span={span} data-real={id}>
                  {real[id]}
                </li>
              );
            }
            const card = quiet[id as keyof typeof quiet];
            return (
              <li key={id} data-span={span} data-preview={id}>
                <BridgePreviewLinkCard id={id} {...card} />
              </li>
            );
          }),
        )}
      </ul>
    </section>
  );
}

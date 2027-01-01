import {
  Archive,
  CalendarRange,
  ChartColumnIncreasing,
  ChartPie,
  FileText,
  Landmark,
  type LucideIcon,
  Percent,
  Sparkles,
  TrendingUp,
  UsersRound,
} from "lucide-react";

import {
  type CaptainFocus,
  shouldHideInvestmentNav,
} from "@/lib/captain/core/captain-focus-shared";

/** Which choice a report card offers beside its download. */
export type ReportCardScope = "none" | "statement" | "year" | "budget";

type ReportCardDef = {
  id: string;
  section: "household" | "portfolio";
  icon: LucideIcon;
  scope: ReportCardScope;
};

/**
 * Every PDF on the Berichte page, in reading order. A new report or a bundle
 * is one more entry here plus its copy under `reports.hub.cards`.
 */
export const REPORT_CARDS = [
  { id: "snapshot", section: "household", icon: UsersRound, scope: "none" },
  {
    id: "yearEnd",
    section: "household",
    icon: ChartColumnIncreasing,
    scope: "none",
  },
  { id: "accounts", section: "household", icon: Landmark, scope: "none" },
  {
    id: "statement",
    section: "household",
    icon: FileText,
    scope: "statement",
  },
  { id: "budget", section: "household", icon: CalendarRange, scope: "budget" },
  { id: "holdings", section: "portfolio", icon: ChartPie, scope: "none" },
  { id: "closed", section: "portfolio", icon: Archive, scope: "year" },
  { id: "dividends", section: "portfolio", icon: Percent, scope: "year" },
  { id: "realized", section: "portfolio", icon: TrendingUp, scope: "none" },
  { id: "ai", section: "portfolio", icon: Sparkles, scope: "none" },
] as const satisfies ReadonlyArray<ReportCardDef>;

export type ReportCard = (typeof REPORT_CARDS)[number];
export type ReportCardId = ReportCard["id"];
export type ReportSectionId = ReportCard["section"];

export const REPORT_SECTIONS = ["household", "portfolio"] as const;

/** Haushalt focus shows the household section only. Other focuses show both. */
export function reportSectionsForFocus(
  focus: CaptainFocus,
): { id: ReportSectionId; cards: ReportCard[] }[] {
  return REPORT_SECTIONS.filter(
    (id) => id === "household" || !shouldHideInvestmentNav(focus),
  ).map((id) => ({
    id,
    cards: REPORT_CARDS.filter((card) => card.section === id),
  }));
}

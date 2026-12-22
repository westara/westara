import type { HelpSectionId } from "@captain/marketing-shared/help-content-shared";
import type { LucideIcon } from "lucide-react";
import {
  Bitcoin,
  Bot,
  Building2,
  Calculator,
  CalendarRange,
  CandlestickChart,
  Coins,
  Import,
  Landmark,
  ListChecks,
  Package,
  Radar,
  Repeat,
  Server,
  Shield,
  Sparkles,
  TrendingUp,
  Wrench,
} from "lucide-react";

/**
 * Help & Learn topic glyphs — one unique icon per collection.
 * Match sidebar / Brand Lab chrome when a canonical mascot exists.
 * Never reuse the Help rail Home mark (`start` is ListChecks).
 */
export const HELP_COLLECTION_ICONS: Record<HelpSectionId, LucideIcon> = {
  start: ListChecks,
  privacy: Shield,
  household: CalendarRange,
  contracts: Repeat,
  ais: Building2,
  portfolio: CandlestickChart,
  accounts: Landmark,
  illiquid: Package,
  calculators: Calculator,
  import: Import,
  prices: TrendingUp,
  ai: Sparkles,
  mcp: Bot,
  radar: Radar,
  currency: Coins,
  bitcoin: Bitcoin,
  selfhost: Server,
  advanced: Wrench,
};

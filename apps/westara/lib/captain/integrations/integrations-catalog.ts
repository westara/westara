/** Integration registry — add new connectors here; UI reads from this catalog. */

export type IntegrationCategoryId =
  | "intelligence"
  | "market-data"
  | "brokers"
  | "roadmap";

export type IntegrationAccent =
  | "cyan"
  | "violet"
  | "sky"
  | "indigo"
  | "emerald"
  | "amber"
  | "gold";

export type IntegrationCategory = {
  id: IntegrationCategoryId;
  label: string;
  description: string;
  phase: string;
};

export type IntegrationSoonSlot = {
  id: string;
  name: string;
  description: string;
  accent: IntegrationAccent;
  via?: string;
  mode: string;
  category: IntegrationCategoryId;
};

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  {
    id: "intelligence",
    label: "Intelligence",
    description: "Grok chat, Market Intelligence Hub, and scoped insights.",
    phase: "Live",
  },
  {
    id: "market-data",
    label: "Market data",
    description:
      "Live EUR quotes for BTC, equities, and ETFs — platform-managed on SaaS.",
    phase: "Live",
  },
  {
    id: "brokers",
    label: "Brokers & banks",
    description: "Open Banking AIS pilot + broker OAuth roadmap.",
    phase: "Pilot",
  },
  {
    id: "roadmap",
    label: "Roadmap",
    description: "Launch checklist and next channels.",
    phase: "Planning",
  },
];

export const INTEGRATION_SOON_SLOTS: IntegrationSoonSlot[] = [
  {
    id: "retail-broker",
    name: "Retail Broker",
    description: "Auto-import equities and Bitcoin from a retail trading app.",
    accent: "indigo",
    mode: "OAuth + scheduled sync",
    category: "brokers",
  },
  {
    id: "multi-asset-broker",
    name: "Multi-Asset Broker",
    description: "Portfolio sync for multi-asset and copy-trading accounts.",
    accent: "emerald",
    mode: "OAuth + scheduled sync",
    category: "brokers",
  },
];

export function soonSlotsForCategory(
  category: IntegrationCategoryId,
): IntegrationSoonSlot[] {
  return INTEGRATION_SOON_SLOTS.filter((slot) => slot.category === category);
}

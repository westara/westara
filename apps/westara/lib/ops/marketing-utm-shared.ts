/**
 * Client-safe canonical UTM link builder for external marketing channels
 * (X, YouTube, LinkedIn, Instagram, Facebook, Notes) and Postiz / Canva links.
 * Matches `docs/marketing/weekly-runbook.md` and `bot-instructions.md`.
 */

export const MARKETING_UTM_DESTINATIONS = [
  {
    id: "www",
    label: "Homepage (westara.io)",
    baseUrl: "https://www.westara.io/",
  },
  {
    id: "plans",
    label: "Plans (westara.io/plans)",
    baseUrl: "https://www.westara.io/plans",
  },
  {
    id: "help",
    label: "Help article (westara.io/help/…)",
    baseUrl: "https://www.westara.io/help",
  },
  {
    id: "invite",
    label: "Invite page (westara.io/einladung)",
    baseUrl: "https://www.westara.io/einladung",
  },
  {
    id: "app",
    label: "App signup (app.westara.io/register)",
    baseUrl: "https://app.westara.io/register",
  },
] as const;

export type MarketingUtmDestinationId =
  (typeof MARKETING_UTM_DESTINATIONS)[number]["id"];

export const MARKETING_UTM_CHANNELS = [
  { id: "x", label: "X", medium: "social" },
  { id: "youtube", label: "YouTube", medium: "social" },
  { id: "linkedin", label: "LinkedIn", medium: "social" },
  { id: "instagram", label: "Instagram", medium: "social" },
  { id: "facebook", label: "Facebook", medium: "social" },
  { id: "notes", label: "Notizen (email)", medium: "email" },
] as const;

export type MarketingUtmChannelId =
  (typeof MARKETING_UTM_CHANNELS)[number]["id"];

export const MARKETING_UTM_PILLARS = [
  { id: "morning", label: "morning: overnight net worth" },
  { id: "import", label: "import: CSV / bank / broker" },
  { id: "family", label: "family: shared morning summary" },
  { id: "privacy", label: "privacy: privacy-first / self-host" },
  { id: "name", label: "name: disambiguation" },
  { id: "not_a_bank", label: "not_a_bank: software, not advice" },
  { id: "kakeibo", label: "kakeibo: Haushaltsbuch series" },
] as const;

export type MarketingUtmPillarId = (typeof MARKETING_UTM_PILLARS)[number]["id"];

export type MarketingUtmBuildInput = {
  destination: MarketingUtmDestinationId;
  helpSlug?: string | null;
  channel: MarketingUtmChannelId;
  pillar: MarketingUtmPillarId;
  content?: string | null;
  refCode?: string | null;
  promoCode?: string | null;
};

/** Normalize a single UTM/slug segment to lowercase ASCII safe characters. */
export function normalizeUtmSegment(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.includes("@")) return "";
  return trimmed
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** Build a canonical UTM-tagged marketing URL for Postiz, Canva, or social bios. */
export function buildMarketingUtmUrl(input: MarketingUtmBuildInput): string {
  const dest =
    MARKETING_UTM_DESTINATIONS.find((d) => d.id === input.destination) ??
    MARKETING_UTM_DESTINATIONS[0];
  const chan =
    MARKETING_UTM_CHANNELS.find((c) => c.id === input.channel) ??
    MARKETING_UTM_CHANNELS[0];
  const pillar =
    MARKETING_UTM_PILLARS.find((p) => p.id === input.pillar)?.id ?? "morning";

  let base: string = dest.baseUrl;
  if (dest.id === "help") {
    const slug = normalizeUtmSegment(input.helpSlug);
    if (slug) base = `${dest.baseUrl}/${slug}`;
  }

  const url = new URL(base);
  url.searchParams.set("utm_source", chan.id);
  url.searchParams.set("utm_medium", chan.medium);
  url.searchParams.set("utm_campaign", pillar);

  const content = normalizeUtmSegment(input.content);
  if (content) url.searchParams.set("utm_content", content);

  const ref = normalizeUtmSegment(input.refCode);
  if (ref) url.searchParams.set("ref", ref);

  const promo = input.promoCode
    ?.trim()
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 32);
  if (promo) url.searchParams.set("promo", promo);

  return url.toString();
}

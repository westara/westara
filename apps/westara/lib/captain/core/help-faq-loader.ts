/**
 * Build Help & Learn FAQ sections from locale help-content JSON.
 * Pure helpers live in @captain/marketing-shared; this module keeps product types.
 */

import {
  buildHelpResources as buildSharedResources,
  buildHelpFaqSections as buildSharedSections,
  type HelpDepth,
  type HelpSurface,
  type HelpContentPayload as SharedHelpContentPayload,
  type HelpContentResource as SharedHelpContentResource,
  isHelpResourceExternal as sharedIsExternal,
} from "@captain/marketing-shared/help-content-shared";
import type {
  HelpFaqItem,
  HelpFaqSection,
} from "@/lib/captain/core/help-shared";

export type HelpContentResource = SharedHelpContentResource;
export type HelpContentPayload = SharedHelpContentPayload;
export type HelpDepthFilter = HelpDepth | "all";
export type HelpProductModeFilter = "saas" | "sovereign" | "all";

/** Product in-app help always filters for captain surface. */
export const PRODUCT_HELP_SURFACE: HelpSurface = "product";

/** True when a help footer link should open in a new tab with an external icon. */
export function isHelpResourceExternal(
  resource: Pick<HelpContentResource, "href" | "external">,
): boolean {
  return sharedIsExternal(resource);
}

export type ProductHelpBuildOptions = {
  surface?: HelpSurface;
  depth?: HelpDepthFilter;
  /** Runtime deployment mode — SaaS hides sovereign-only guides. */
  productMode?: HelpProductModeFilter;
  /** Lab/easter-egg catalog — off for tenant Help. */
  includeLab?: boolean;
};

/** Help topic "AI clients" (MCP connector). */
const MCP_HELP_SECTION_ID = "mcp";

export function buildHelpFaqSections(
  payload: HelpContentPayload,
  surface: HelpSurface = PRODUCT_HELP_SURFACE,
  depth: HelpDepthFilter = "all",
  productMode: HelpProductModeFilter = "all",
  includeLab = false,
  /** Self-hosted with the MCP connector off: drop the "AI clients" topic and links to it. */
  hideMcpHelp = false,
): HelpFaqSection[] {
  const sections = buildSharedSections(payload, {
    surface,
    depth,
    productMode,
    includeLab,
  }).filter((section) => !(hideMcpHelp && section.id === MCP_HELP_SECTION_ID));
  const visibleItemIds = new Set(
    sections.flatMap((section) => section.items.map((item) => item.id)),
  );
  const visibleSectionIds = new Set(sections.map((section) => section.id));
  return sections.map((section) => ({
    id: section.id,
    title: section.title,
    description: section.description,
    items: section.items.map(
      (item): HelpFaqItem => ({
        id: item.id,
        question: item.question,
        answer: item.answer,
        keywords: item.keywords || undefined,
        depth: item.depth,
        links: item.links
          ?.filter((link) =>
            helpLinkTargetVisible(link, visibleItemIds, visibleSectionIds),
          )
          .map((link) => ({
            label: link.label,
            href: link.href,
            external: link.external,
          })),
      }),
    ),
  }));
}

/**
 * Drops in-app help links whose target article or topic was filtered out for
 * this surface or deployment mode (e.g. the "Ask Westara" topic on
 * self-hosted installs, card 364692625). External links always stay.
 */
function helpLinkTargetVisible(
  link: { href: string; external?: boolean },
  itemIds: Set<string>,
  sectionIds: Set<string>,
): boolean {
  if (link.external || !link.href.startsWith("/help?")) return true;
  const params = new URLSearchParams(link.href.slice("/help?".length));
  const item = params.get("item");
  if (item && !itemIds.has(item)) return false;
  const topic = params.get("topic");
  if (topic && !sectionIds.has(topic)) return false;
  return true;
}

export function buildHelpResources(
  payload: HelpContentPayload,
  surface: HelpSurface = PRODUCT_HELP_SURFACE,
  depth: HelpDepthFilter = "all",
  productMode: HelpProductModeFilter = "all",
  includeLab = false,
): HelpContentResource[] {
  return buildSharedResources(payload, {
    surface,
    depth,
    productMode,
    includeLab,
  });
}

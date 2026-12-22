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

export function buildHelpFaqSections(
  payload: HelpContentPayload,
  surface: HelpSurface = PRODUCT_HELP_SURFACE,
  depth: HelpDepthFilter = "all",
  productMode: HelpProductModeFilter = "all",
  includeLab = false,
): HelpFaqSection[] {
  return buildSharedSections(payload, {
    surface,
    depth,
    productMode,
    includeLab,
  }).map((section) => ({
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
        links: item.links?.map((link) => ({
          label: link.label,
          href: link.href,
          external: link.external,
        })),
      }),
    ),
  }));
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

/**
 * Client-safe Help & Learn FAQ types.
 * Body SSOT: packages/marketing-shared/content/help-{en,de}.json
 */

export type HelpFaqLink = {
  label: string;
  href: string;
  external?: boolean;
};

export type HelpFaqDepth = "everyday" | "advanced";

export type HelpFaqItem = {
  id: string;
  question: string;
  answer: string;
  keywords?: string;
  links?: HelpFaqLink[];
  depth?: HelpFaqDepth;
};

export type HelpFaqSection = {
  id: string;
  title: string;
  description: string;
  items: HelpFaqItem[];
};

export type HelpResource = {
  label: string;
  href: string;
  description: string;
  external?: boolean;
  depth?: HelpFaqDepth;
};

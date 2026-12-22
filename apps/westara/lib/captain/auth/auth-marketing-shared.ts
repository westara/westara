/** Shared auth-side marketing copy — login, sign-up, welcome, and panel defaults stay in sync. */

export const AUTH_SITE_BRAND_NAME = "Westara";

export const AUTH_SITE_FOOTER_TAGLINE =
  "Behind your sign-in · not financial advice";

export const AUTH_SITE_FOOTER_PRIVACY_LABEL = "Privacy";

export const AUTH_GROK_PRIVACY_HREF = "/help?q=grok-privacy";

/** Deep-link Help & Learn: how data is protected / who can see it. */
export const AUTH_PRIVACY_VAULT_HELP_HREF = "/help?item=security-encryption";

/** Deep-link Help & Learn: pricing / plans FAQ (canonical Q&A home). */
export const AUTH_PLANS_HELP_HREF = "/help?item=pricing-plans";

export const AUTH_GROK_PRIVACY_LINK_LABEL = "What Ask Westara sends";

export const AUTH_FREE_PLAN_LINE =
  "Free: morning summary, year plan, and spending & income tracking — no card required.";

export const AUTH_GROK_OPTIONAL_LINE =
  "AI optional — works great without Grok; connect when you want.";

export const AUTH_MARKETING_BRAND = {
  badge: "Your wealth, finally clear",
  title: "Westara",
  headline: "Investments, household, cash — one view.",
  subtitle:
    "Track equities, cash, income, and spending together — your full picture without spreadsheet chaos.",
  bullets: [
    "Morning briefing — net worth, equities, and cash at a glance",
    "Year plan and real spending — income, expenses, and month-to-date in plain language",
    "Private by design — books stored in the EU, only with your sign-in",
  ],
  trustStrip: "Behind your sign-in",
  trustFootnote: "Secure storage · not financial advice",
  trustFootnoteHref: AUTH_GROK_PRIVACY_HREF,
  trustFootnoteLinkLabel: AUTH_GROK_PRIVACY_LINK_LABEL,
  showGrokDisclosure: true,
} as const;

export const AUTH_MARKETING_SIGN_UP = {
  badge: "Welcome",
  title: AUTH_MARKETING_BRAND.title,
  headline: undefined,
  subtitle: "Create your account in minutes — private by design.",
  bullets: [
    AUTH_FREE_PLAN_LINE,
    "Books stored in the EU — only with your sign-in; household data stays yours",
    "Family plan when you want to share access with others",
  ],
  trustStrip: AUTH_MARKETING_BRAND.trustStrip,
  trustFootnote: AUTH_MARKETING_BRAND.trustFootnote,
  trustFootnoteHref: AUTH_MARKETING_BRAND.trustFootnoteHref,
  trustFootnoteLinkLabel: AUTH_MARKETING_BRAND.trustFootnoteLinkLabel,
  showGrokDisclosure: true,
} as const;

/** Illustrative Bridge preview — plain language; live KPIs may still show AUM labels. */
export const AUTH_BRIDGE_PREVIEW_EYEBROW = "Morning briefing";
export const AUTH_BRIDGE_PREVIEW_TITLE = "Wealth & investments";
export const AUTH_BRIDGE_PREVIEW_SUBTITLE =
  "Net worth, equities, cash, and momentum — alongside your spending picture.";
export const AUTH_BRIDGE_PREVIEW_CAPTION =
  "Illustrative briefing — same components as your live overview.";

/** Short form-card hints — no repeat of left-panel story. */
export const AUTH_LOGIN_CARD_SUBTITLES = {
  signin: null,
  magic: null,
  register:
    "A few details and you're in. Use a strong password (10+ characters).",
} as const satisfies Record<"signin" | "magic" | "register", string | null>;

export const AUTH_SIGN_UP_CARD_SUBTITLE =
  "One quick email verification — then you're in.";

/** Post-funnel reassurance on login — reduces verify/sign-up drop-off. */
export const AUTH_LOGIN_VERIFIED_BANNER =
  "Email verified — sign in to finish setup.";

export const AUTH_LOGIN_REGISTERED_BANNER =
  "Account created — sign in to continue.";

export const AUTH_SITE_HEADER_CTA = "Get started free";

export const AUTH_SITE_FOOTER_OVERVIEW_LABEL = "Overview";

export const AUTH_SITE_FOOTER_PLANS_LABEL = "Plans";

/** Deep-link target for pricing on welcome and sign-up. */
export const AUTH_PRICING_ANCHOR_ID = "pricing";

export const AUTH_PLANS_HREF = "/plans";

/** Legacy product welcome path — cutover maps it to marketing home. */
export const AUTH_PRICING_WELCOME_HREF = `/welcome#${AUTH_PRICING_ANCHOR_ID}`;

export const AUTH_PRICING_SIGN_UP_HREF = `/sign-up#${AUTH_PRICING_ANCHOR_ID}`;

export type AuthMarketingPageId =
  | "welcome"
  | "login"
  | "sign-up"
  | "help"
  | "verify"
  | "notes"
  | "contract"
  | "plans";

/** Footer and nav Plans link — canonical dedicated pricing page. */
export function authPricingHrefForPage(_page: AuthMarketingPageId): string {
  return AUTH_PLANS_HREF;
}

export const AUTH_INVITE_ONLY_LINE =
  "New accounts are invite-only on this instance. Already have access? Sign in below.";

export const AUTH_INVITE_ONLY_CTA = "Request access";

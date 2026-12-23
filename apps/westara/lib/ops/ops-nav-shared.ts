/** Client-safe Ops navigation catalog — shell + jump palette. */

import type { LucideIcon } from "lucide-react";

import {
  OPS_NAV_PRIVATE_ITEMS,
  type OpsNavPrivateItem,
} from "@/lib/ops/ops-nav-private-shared";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";

/**
 * Nav IA:
 * - Systems — stack health (cockpit, rails, data, AI). No separate Work group
 * - Support — households and the care queues
 * - Marketing — Live / Offers / Campaigns / Activation + Grants
 * - Admin — config, mail posture, staff, audit, legal identity
 * Private entries (`ops-nav-private-shared.ts`) close their group.
 */
export type OpsNavGroup = "monitor" | "support" | "marketing" | "admin";

export type OpsNavItemId =
  | "cockpit"
  | "auth"
  | "market-data"
  | "logos"
  | "neon"
  | "btc"
  | "connect"
  | "infra"
  | "sentry"
  | "tenants"
  | "demo"
  | "billing"
  | "ai"
  | "live"
  | "offers"
  | "campaigns"
  | "activation"
  | "notes"
  | "funnel"
  | "legal"
  | "feedback"
  | "support"
  | "contracts"
  | "mail"
  | "taxonomy"
  | "import-brands"
  | "audit"
  | "staff"
  | OpsNavPrivateItem["id"];

export type OpsNavItemDef = {
  id: OpsNavItemId;
  href: string;
  label: string;
  hint: string;
  permission: OpsPermission;
  exact?: boolean;
  group: OpsNavGroup;
  /**
   * Active only when path matches and `?tab=` is one of these
   * (default tab when absent depends on path — marketing defaults to live).
   */
  matchTabs?: readonly string[];
  matchHash?: string;
  /** Private entries bring their own icon; core ones use the shell's map. */
  icon?: LucideIcon;
};

export const OPS_NAV_GROUP_LABELS: Record<OpsNavGroup, string> = {
  monitor: "Systems",
  support: "Support",
  marketing: "Marketing",
  admin: "Admin",
};

const OPS_NAV_CORE_ITEMS: readonly OpsNavItemDef[] = [
  {
    id: "cockpit",
    href: "/ops",
    label: "Cockpit",
    hint: "Stack health, jobs, auth, queues",
    permission: "ops:access",
    exact: true,
    group: "monitor",
  },
  {
    id: "auth",
    href: "/ops/auth",
    label: "Auth",
    hint: "Registration, Turnstile, Google/Apple",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "market-data",
    href: "/ops/market-data",
    label: "Market data",
    hint: "Quote providers, probe, cache",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "neon",
    href: "/ops/neon",
    label: "Database",
    hint: "Postgres cost, cron policy, tips",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "btc",
    href: "/ops/btc",
    label: "BTC Indexer",
    hint: "Platform Esplora + watch-only radar",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "connect",
    href: "/ops/connect",
    label: "Banks & brokers",
    hint: "Open Banking, broker keys, AI clients",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "infra",
    href: "/ops/infra",
    label: "Payment infra",
    hint: "Stripe and Bitcoin rails — wiring + probes",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "sentry",
    href: "/ops/sentry",
    label: "Sentry",
    hint: "Errors posture, requestId deep links",
    permission: "platform:health",
    group: "monitor",
  },
  {
    id: "ai",
    href: "/ops/ai",
    label: "AI",
    hint: "xAI billing, wiring, usage",
    permission: "platform:ai_usage",
    group: "monitor",
  },
  {
    id: "tenants",
    href: "/ops/search",
    label: "Tenants",
    hint: "Search households and owners",
    permission: "tenant:search",
    group: "support",
  },
  {
    id: "support",
    href: "/ops/support",
    label: "Support",
    hint: "In-app Hilfe & Kontakt tickets",
    permission: "support:view",
    group: "support",
  },
  {
    id: "feedback",
    href: "/ops/feedback",
    label: "Feedback",
    hint: "Captain messages, website contact, and votes",
    permission: "feedback:view",
    group: "support",
  },
  {
    id: "contracts",
    href: "/ops/contracts",
    label: "Contracts",
    hint: "Cancellations and withdrawals (§ 312k / § 356a)",
    permission: "contracts:view",
    group: "support",
  },
  {
    id: "live",
    href: "/ops/marketing",
    label: "Live",
    hint: "What’s live on plans and product CTAs",
    permission: "billing:comped",
    group: "marketing",
    matchTabs: ["live"],
  },
  {
    id: "offers",
    href: "/ops/marketing?tab=offers",
    label: "Offers",
    hint: "Public plan presentation and Stripe SKUs",
    permission: "billing:comped",
    group: "marketing",
    matchTabs: ["offers", "catalog"],
  },
  {
    id: "campaigns",
    href: "/ops/marketing?tab=campaigns",
    label: "In-app promos",
    hint: "Time-boxed in-app offers and Stripe promos",
    permission: "billing:comped",
    group: "marketing",
    matchTabs: ["campaigns"],
  },
  {
    id: "activation",
    href: "/ops/marketing?tab=activation",
    label: "Activation",
    hint: "Getting started chrome, starter accounts, and funnel stats",
    permission: "billing:comped",
    group: "marketing",
    matchTabs: ["activation"],
  },
  {
    id: "notes",
    href: "/ops/marketing?tab=notes",
    label: "Notizen",
    hint: "Confirmed notes audience, consent ledger, and drafts",
    permission: "billing:comped",
    group: "marketing",
    matchTabs: ["notes"],
  },
  {
    id: "funnel",
    href: "/ops/funnel",
    label: "Funnel",
    hint: "Weekly cohorts and Umami events",
    permission: "platform:health",
    group: "marketing",
  },
  {
    id: "billing",
    href: "/ops/billing",
    label: "Grants",
    hint: "Comped Solo/Family and test tenants",
    permission: "billing:comped",
    group: "marketing",
  },
  {
    id: "mail",
    href: "/ops/mail",
    label: "Mail",
    hint: "Zoho humans · Resend app mail",
    permission: "platform:health",
    group: "admin",
  },
  {
    id: "taxonomy",
    href: "/ops/budget/categories",
    label: "Taxonomy",
    hint: "Budget category defaults",
    permission: "platform:health",
    group: "admin",
  },
  {
    id: "import-brands",
    href: "/ops/budget/brands",
    label: "Category locks",
    hint: "Whole shop names that set a category",
    permission: "platform:health",
    group: "admin",
  },
  {
    id: "logos",
    href: "/ops/logos",
    label: "Merchant marks",
    hint: "Logo.dev keys, cache, and the pin queue",
    permission: "platform:health",
    group: "admin",
  },
  {
    id: "audit",
    href: "/ops/audit",
    label: "Audit",
    hint: "Operator action log",
    permission: "audit:view",
    group: "admin",
  },
  {
    id: "staff",
    href: "/ops/staff",
    label: "Staff",
    hint: "Roles and MFA posture",
    permission: "staff:manage",
    group: "admin",
  },
  {
    id: "demo",
    href: "/ops/demo",
    label: "Demo tenants",
    hint: "Create and reset demo logins (local / e2e only)",
    permission: "staff:manage",
    group: "admin",
  },
  {
    id: "legal",
    href: "/ops/legal",
    label: "Legal",
    hint: "Public imprint, privacy, terms posture",
    permission: "platform:health",
    group: "admin",
  },
] as const;

export const OPS_NAV_ITEMS: readonly OpsNavItemDef[] = [
  ...OPS_NAV_CORE_ITEMS,
  ...OPS_NAV_PRIVATE_ITEMS,
];

export function filterOpsNavByPermissions(
  permissions: readonly OpsPermission[],
): OpsNavItemDef[] {
  const set = new Set(permissions);
  return OPS_NAV_ITEMS.filter((item) => set.has(item.permission));
}

/** Path only — strips query and hash for signal / prefetch keys. */
export function opsNavPathKey(href: string): string {
  return href.split("?")[0]?.split("#")[0] ?? href;
}

export type OpsNavSignalHint = {
  label?: string;
  count?: number;
  status?: "ok" | "warn" | "error";
};

export type OpsNavActiveContext = {
  pathname: string;
  tab?: string | null;
  hash?: string | null;
};

/** Accessible label for icon-only rail links (includes badge signal when present). */
export function buildOpsNavAriaLabel(
  item: Pick<OpsNavItemDef, "label">,
  signal?: OpsNavSignalHint | null,
): string {
  if (!signal?.label) return item.label;
  return `${item.label} — ${signal.label}`;
}

export function isOpsNavItemActive(
  item: Pick<OpsNavItemDef, "href" | "exact" | "matchTabs" | "matchHash">,
  pathnameOrCtx: string | OpsNavActiveContext,
  legacyTab?: string | null,
  legacyHash?: string | null,
): boolean {
  const ctx: OpsNavActiveContext =
    typeof pathnameOrCtx === "string"
      ? { pathname: pathnameOrCtx, tab: legacyTab, hash: legacyHash }
      : pathnameOrCtx;

  const { pathname } = ctx;
  const currentHash = (ctx.hash ?? "").replace(/^#/, "");
  const pathOnly = item.href.split("?")[0]?.split("#")[0] ?? item.href;

  if (item.exact) {
    if (pathname !== pathOnly) return false;
  } else if (pathname !== pathOnly && !pathname.startsWith(`${pathOnly}/`)) {
    return false;
  }

  if (item.matchHash) {
    return currentHash === item.matchHash;
  }

  // Marketing tabs: default tab when absent is "live"
  if (item.matchTabs && item.matchTabs.length > 0) {
    const defaultTab = pathOnly === "/ops/marketing" ? "live" : "overview";
    const currentTab = ctx.tab && ctx.tab.length > 0 ? ctx.tab : defaultTab;
    return item.matchTabs.includes(currentTab);
  }

  return true;
}

/** First active nav item for pathname/tab/hash (for mobile page chrome). */
export function resolveActiveOpsNavItem(
  items: readonly OpsNavItemDef[],
  ctx: OpsNavActiveContext,
): OpsNavItemDef | undefined {
  return items.find((item) => isOpsNavItemActive(item, ctx));
}

export const OPS_SIDEBAR_COLLAPSED_KEY = "captain.ops.sidebar.collapsed";

/** Same-tab notify for `useSyncExternalStore` subscribers. */
export const OPS_SIDEBAR_COLLAPSED_CHANGE_EVENT =
  "captain:ops-sidebar-collapsed-change";

export const OPS_SPIN_CLASS = "ops-spin";

export function readOpsSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(OPS_SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stable getServerSnapshot for useSyncExternalStore (must not allocate a new fn each render). */
export function getOpsSidebarCollapsedServerSnapshot(): boolean {
  return false;
}

export function writeOpsSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      OPS_SIDEBAR_COLLAPSED_KEY,
      collapsed ? "1" : "0",
    );
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(OPS_SIDEBAR_COLLAPSED_CHANGE_EVENT));
}

export function subscribeOpsSidebarCollapsed(
  onStoreChange: () => void,
): () => void {
  window.addEventListener(OPS_SIDEBAR_COLLAPSED_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(
      OPS_SIDEBAR_COLLAPSED_CHANGE_EVENT,
      onStoreChange,
    );
    window.removeEventListener("storage", onStoreChange);
  };
}

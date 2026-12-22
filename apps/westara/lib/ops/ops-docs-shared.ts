/**
 * Allowlisted operator docs for in-app reading on /ops (Brand Lab pattern).
 * Paths are repo-relative under docs/ — never accept user-controlled joins.
 */

import { opsNavPathKey } from "@/lib/ops/ops-nav-shared";

/** Public GitHub tree for this monorepo (docs open on `main`). */
const GITHUB_REPO = "https://github.com/westara/westara";

export const OPS_DOC_IDS = [
  "ops",
  "auth-ops",
  "setup",
  "env-inventory",
  "secrets-hygiene",
  "disaster-recovery",
  "support-runbook",
  "saas-readiness",
  "second-operator",
  "email",
  "integrations",
  "account-aggregation",
  "ais-compliance",
  "etoro-connect",
  "wealthapi-connect",
  "btc-watch",
  "btcpay-billing",
  "btcpay-payments",
  "marketing-web",
  "pricing",
  "deployment-modes",
  "ai",
  "onboarding",
  "data-retention",
  "import-guide",
] as const;

export type OpsDocId = (typeof OPS_DOC_IDS)[number];

export type OpsDocDef = {
  id: OpsDocId;
  /** Short name in the sheet title. */
  label: string;
  /** Path under `docs/` — basename, `adr/<file>.md`, or `marketing/<file>.md`. */
  file: string;
  /** Why this doc is on the page — tooltip. */
  note: string;
};

export type OpsDocRef = {
  docId: OpsDocId;
  /**
   * Exact markdown heading text (no `#` prefix) to scroll to after open.
   * Omit to start at the top of the file.
   */
  section?: string;
};

export const OPS_DOCS: Record<OpsDocId, OpsDocDef> = {
  ops: {
    id: "ops",
    label: "Ops console",
    file: "ops.md",
    note: "Living SSOT for /ops",
  },
  "auth-ops": {
    id: "auth-ops",
    label: "Auth enable",
    file: "auth-ops-runbook.md",
    note: "Production Google/Apple enable + kill switches",
  },
  setup: {
    id: "setup",
    label: "Setup",
    file: "setup-dev.md",
    note: "Local + Neon + deploy setup",
  },
  "env-inventory": {
    id: "env-inventory",
    label: "Env inventory",
    file: "env-inventory.md",
    note: "Vercel / runtime env map",
  },
  "secrets-hygiene": {
    id: "secrets-hygiene",
    label: "Secrets hygiene",
    file: "secrets-hygiene.md",
    note: "Inventory and rotation",
  },
  "disaster-recovery": {
    id: "disaster-recovery",
    label: "Disaster recovery",
    file: "disaster-recovery.md",
    note: "Backup and restore path",
  },
  "support-runbook": {
    id: "support-runbook",
    label: "Support runbook",
    file: "support-runbook.md",
    note: "Incident playbooks 1–11",
  },
  "saas-readiness": {
    id: "saas-readiness",
    label: "SaaS readiness",
    file: "saas-readiness-roadmap.md",
    note: "Sequence, scorecard, remaining work",
  },
  "second-operator": {
    id: "second-operator",
    label: "Second operator",
    file: "second-operator-guide.md",
    note: "Day-0 onboarding for a new operator",
  },
  email: {
    id: "email",
    label: "Email",
    file: "email.md",
    note: "Three-lane mail runbook",
  },
  integrations: {
    id: "integrations",
    label: "Integrations",
    file: "integrations.md",
    note: "Market data, Grok, mail, brokers",
  },
  "account-aggregation": {
    id: "account-aggregation",
    label: "Account aggregation",
    file: "account-aggregation-contract.md",
    note: "Open Banking AIS architecture",
  },
  "ais-compliance": {
    id: "ais-compliance",
    label: "AIS compliance",
    file: "ais-compliance-contract.md",
    note: "PSD2 / AISP obligations",
  },
  "etoro-connect": {
    id: "etoro-connect",
    label: "eToro connect",
    file: "etoro-connect-v1-contract.md",
    note: "Read-key connect (not AIS)",
  },
  "wealthapi-connect": {
    id: "wealthapi-connect",
    label: "WealthAPI connect",
    file: "wealthapi-connect-v1-contract.md",
    note: "Broker-rail Connect-Webview (not AIS)",
  },
  "btc-watch": {
    id: "btc-watch",
    label: "BTC watch-only",
    file: "adr/0004-btc-watch-only.md",
    note: "zpub / Esplora indexer ADR",
  },
  "btcpay-billing": {
    id: "btcpay-billing",
    label: "BTCPay billing",
    file: "btcpay-billing.md",
    note: "Bitcoin rail billing",
  },
  "btcpay-payments": {
    id: "btcpay-payments",
    label: "Bitcoin payments",
    file: "adr/0001-btcpay-bitcoin-payments.md",
    note: "BTCPay / Start9 payments",
  },
  "marketing-web": {
    id: "marketing-web",
    label: "Marketing site",
    file: "marketing-web.md",
    note: "www project, legal, cutover",
  },
  pricing: {
    id: "pricing",
    label: "Pricing",
    file: "marketing/pricing-strategy-contract.md",
    note: "Solo / Family commercial",
  },
  "deployment-modes": {
    id: "deployment-modes",
    label: "Deployment modes",
    file: "deployment-modes-contract.md",
    note: "SaaS vs sovereign · comped grants",
  },
  ai: {
    id: "ai",
    label: "AI",
    file: "ai-contract.md",
    note: "Grok surfaces and privacy",
  },
  onboarding: {
    id: "onboarding",
    label: "Onboarding",
    file: "onboarding-contract.md",
    note: "Captain wizard and reopen",
  },
  "data-retention": {
    id: "data-retention",
    label: "Data retention",
    file: "data-retention.md",
    note: "What Ops keeps and for how long",
  },
  "import-guide": {
    id: "import-guide",
    label: "Import guide",
    file: "import-guide.md",
    note: "Broker CSV and bank file import",
  },
};

const FALLBACK_DOCS: readonly OpsDocRef[] = [{ docId: "ops" }];

/**
 * Related docs per Ops page. Keep 0–4 links — the header line stays a whisper.
 * `section` is the exact heading in that file (scroll target after open).
 */
export const OPS_PAGE_DOCS: Record<string, readonly OpsDocRef[]> = {
  "/ops": [
    { docId: "ops", section: "Monday ops cockpit (Phase 2.1 — ~30 minutes)" },
    { docId: "support-runbook" },
    { docId: "saas-readiness" },
    { docId: "disaster-recovery" },
  ],
  "/ops/auth": [
    { docId: "auth-ops" },
    { docId: "ops", section: "Auth (`/ops/auth` · Cockpit **Auth**)" },
    { docId: "integrations", section: "Google and Apple sign-in (SaaS)" },
    { docId: "support-runbook", section: "1 — Can't sign in" },
  ],
  "/ops/neon": [
    { docId: "ops", section: "Database (`/ops/neon`)" },
    { docId: "setup", section: "Neon branches" },
    { docId: "env-inventory" },
    { docId: "disaster-recovery" },
  ],
  "/ops/market-data": [
    { docId: "ops", section: "Market data (`/ops/market-data`)" },
    { docId: "integrations", section: "Live market data" },
    { docId: "env-inventory" },
  ],
  "/ops/logos": [{ docId: "ops" }, { docId: "env-inventory" }],
  "/ops/btc": [
    {
      docId: "ops",
      section: "BTC Indexer (`/ops/btc` · Cockpit **BTC Indexer**)",
    },
    { docId: "btc-watch" },
    {
      docId: "integrations",
      section: "Bitcoin watch-only (zpub → btc_wallet)",
    },
  ],
  "/ops/connect": [
    {
      docId: "ops",
      section: "Banks & brokers (`/ops/connect` · Cockpit **Connectors**)",
    },
    { docId: "account-aggregation" },
    { docId: "etoro-connect" },
    { docId: "wealthapi-connect" },
  ],
  "/ops/etoro": [
    {
      docId: "ops",
      section: "Banks & brokers (`/ops/connect` · Cockpit **Connectors**)",
    },
    { docId: "etoro-connect" },
    { docId: "wealthapi-connect" },
  ],
  "/ops/banking": [
    {
      docId: "ops",
      section: "Banks & brokers (`/ops/connect` · Cockpit **Connectors**)",
    },
    { docId: "account-aggregation" },
    { docId: "ais-compliance" },
    { docId: "support-runbook", section: "11 — Open Banking error" },
  ],
  "/ops/infra": [
    { docId: "ops", section: "Payment / Start9 infrastructure" },
    { docId: "btcpay-billing" },
    { docId: "btcpay-payments" },
    { docId: "env-inventory" },
  ],
  "/ops/sentry": [
    { docId: "ops", section: "Sentry error monitoring" },
    { docId: "env-inventory" },
    {
      docId: "support-runbook",
      section: "10 — 5xx toast (`Reference {requestId}`)",
    },
  ],
  "/ops/legal": [
    { docId: "ops", section: "Public legal (`/ops/legal`)" },
    { docId: "marketing-web" },
  ],
  "/ops/mail": [
    { docId: "ops", section: "Mail (`/ops/mail`)" },
    { docId: "email" },
    { docId: "integrations", section: "Mail (Zoho + Resend)" },
  ],
  "/ops/search": [
    { docId: "ops", section: "Tenant support context" },
    { docId: "support-runbook" },
    { docId: "onboarding" },
    { docId: "second-operator" },
  ],
  "/ops/billing": [
    { docId: "ops", section: "Operator UI" },
    {
      docId: "deployment-modes",
      section: "SaaS complimentary plans (early access / beta)",
    },
    { docId: "pricing" },
  ],
  "/ops/marketing": [
    { docId: "ops", section: "GTM permissions" },
    { docId: "marketing-web" },
    { docId: "pricing" },
  ],
  "/ops/funnel": [{ docId: "ops" }],
  "/ops/ai": [
    { docId: "ops", section: "xAI platform billing & wiring (`/ops/ai`)" },
    { docId: "ai" },
    { docId: "integrations", section: "AI assistant (xAI Grok)" },
  ],
  "/ops/support": [{ docId: "support-runbook" }],
  "/ops/feedback": [
    { docId: "ops", section: "Feedback inbox" },
    { docId: "support-runbook" },
  ],
  "/ops/contracts": [{ docId: "support-runbook" }],
  "/ops/contact": [
    { docId: "ops", section: "Website contact" },
    { docId: "email", section: "How to send transactional mail" },
  ],
  "/ops/audit": [
    { docId: "ops", section: "Audit" },
    { docId: "data-retention" },
  ],
  "/ops/demo": [{ docId: "ops", section: "Demo tenants (/ops/demo)" }],
  "/ops/staff": [
    { docId: "ops", section: "Staff role management" },
    { docId: "second-operator" },
    { docId: "secrets-hygiene" },
  ],
  "/ops/budget/categories": [],
  "/ops/budget/brands": [],
  "/ops/mfa": [
    { docId: "ops", section: "Staff MFA (mandatory)" },
    { docId: "secrets-hygiene" },
  ],
};

/**
 * Tab overrides when `?tab=` changes the job (same path, different docs).
 * Default tab uses `OPS_PAGE_DOCS` when no override is listed.
 */
export const OPS_PAGE_TAB_DOCS: Record<
  string,
  Record<string, readonly OpsDocRef[]>
> = {
  "/ops/mail": {
    templates: [
      { docId: "ops", section: "Mail (`/ops/mail`)" },
      { docId: "email", section: "How to send transactional mail" },
    ],
  },
  "/ops/marketing": {
    offers: [
      { docId: "ops", section: "GTM permissions" },
      { docId: "pricing" },
      { docId: "marketing-web" },
    ],
    campaigns: [
      { docId: "ops", section: "GTM permissions" },
      { docId: "pricing" },
      { docId: "marketing-web" },
    ],
    notes: [
      { docId: "email", section: "Notes, the newsletter" },
      { docId: "ops", section: "Mail (`/ops/mail`)" },
    ],
    activation: [
      { docId: "ops", section: "GTM permissions" },
      { docId: "onboarding" },
      { docId: "marketing-web" },
    ],
  },
  "/ops/connect": {
    brokers: [
      {
        docId: "ops",
        section: "Banks & brokers (`/ops/connect` · Cockpit **Connectors**)",
      },
      { docId: "etoro-connect" },
      { docId: "wealthapi-connect" },
    ],
    ai: [
      {
        docId: "ops",
        section: "MCP connector (`/ops/connect?tab=ai`)",
      },
    ],
  },
  "/ops/infra": {
    bitcoin: [
      { docId: "ops", section: "Payment / Start9 infrastructure" },
      { docId: "btcpay-billing" },
      { docId: "btcpay-payments" },
    ],
  },
  "/ops/ai": {
    spend: [
      { docId: "ops", section: "xAI platform billing & wiring (`/ops/ai`)" },
      { docId: "ai" },
    ],
    usage: [
      { docId: "ops", section: "xAI platform billing & wiring (`/ops/ai`)" },
      { docId: "ai" },
    ],
    models: [
      { docId: "ops", section: "xAI platform billing & wiring (`/ops/ai`)" },
      { docId: "ai" },
    ],
  },
  "/ops/feedback": {
    votes: [
      { docId: "ops", section: "Feedback inbox" },
      { docId: "support-runbook" },
    ],
  },
  "/ops/legal": {
    operator: [
      { docId: "ops", section: "Public legal (`/ops/legal`)" },
      { docId: "marketing-web" },
    ],
  },
};

/**
 * Compact card links — runbook cards only. Page headers stay the default.
 * Vitest walks these so card `section:` strings cannot drift from the markdown.
 */
export const OPS_INLINE_DOC_REFS = {
  mailRunbook: [
    { docId: "email", section: "Deliverability triage" },
  ] as const satisfies readonly OpsDocRef[],
  openBankingRunbook: [
    { docId: "account-aggregation" },
    { docId: "support-runbook", section: "11 — Open Banking error" },
  ] as const satisfies readonly OpsDocRef[],
  staffMfa: [
    { docId: "ops", section: "Staff MFA (mandatory)" },
    { docId: "secrets-hygiene" },
  ] as const satisfies readonly OpsDocRef[],
} as const;

/** Docs readable on /ops/mfa before TOTP verify. All other ids require MFA. */
export const OPS_DOCS_MFA_EXEMPT_IDS: readonly OpsDocId[] = [
  "ops",
  "secrets-hygiene",
];

export function isOpsDocId(value: string): value is OpsDocId {
  return (OPS_DOC_IDS as readonly string[]).includes(value);
}

export function isOpsDocMfaExempt(docId: OpsDocId): boolean {
  return OPS_DOCS_MFA_EXEMPT_IDS.includes(docId);
}

/** Strip GFM noise so sheet headings match catalog `section` strings. */
export function normalizeOpsDocHeading(text: string): string {
  return text
    .replace(/\s+#+\s*$/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function opsDocHeadingMatches(
  renderedText: string,
  section: string,
): boolean {
  const want = normalizeOpsDocHeading(section);
  if (!want) return false;
  return normalizeOpsDocHeading(renderedText) === want;
}

export function opsDocMarkdownHasHeading(
  content: string,
  section: string,
): boolean {
  const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^#{1,4}\\s+${escaped}\\s*$`, "m").test(content);
}

export function opsDocBasename(docId: OpsDocId): string {
  const file = OPS_DOCS[docId].file;
  const slash = file.lastIndexOf("/");
  return slash === -1 ? file : file.slice(slash + 1);
}

export function opsDocOpenLabel(ref: OpsDocRef): string {
  const file = opsDocBasename(ref.docId);
  if (!ref.section) return `Open ${file}`;
  return `Open ${file} — ${normalizeOpsDocHeading(ref.section)}`;
}

export function isSafeOpsDocFile(file: string): boolean {
  if (!file || file.startsWith("/") || file.includes("\0")) return false;
  const parts = file.split(/[/\\]/);
  if (parts.some((part) => !part || part === "." || part === "..")) {
    return false;
  }
  if (parts.length === 1) return true;
  return parts.length === 2 && (parts[0] === "adr" || parts[0] === "marketing");
}

export function opsDocRepoPath(docId: OpsDocId): string {
  return `docs/${OPS_DOCS[docId].file}`;
}

export function opsDocFileName(docId: OpsDocId): string {
  return OPS_DOCS[docId].file;
}

export function opsDocRefKey(ref: OpsDocRef): string {
  return `${ref.docId}:${ref.section ?? ""}`;
}

export function opsDocGithubHref(repoPath: string): string {
  const encoded = repoPath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${GITHUB_REPO}/blob/main/${encoded}`;
}

export function normalizeOpsDocsPath(pathname: string): string {
  const pathOnly = opsNavPathKey(pathname);
  if (pathOnly.length > 1 && pathOnly.endsWith("/")) {
    return pathOnly.replace(/\/+$/, "");
  }
  return pathOnly;
}

export function resolveOpsPageDocs(
  pathname: string,
  tab?: string | null,
): readonly OpsDocRef[] {
  const key = normalizeOpsDocsPath(pathname);
  if (tab) {
    const byTab = OPS_PAGE_TAB_DOCS[key]?.[tab];
    if (byTab && byTab.length > 0) return byTab;
  }
  if (Object.hasOwn(OPS_PAGE_DOCS, key)) {
    return OPS_PAGE_DOCS[key];
  }
  if (key === "/ops" || key.startsWith("/ops/")) return FALLBACK_DOCS;
  return [];
}

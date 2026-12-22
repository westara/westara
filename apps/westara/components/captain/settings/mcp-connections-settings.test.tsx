/**
 * Connected apps empty state. Static markup (no jsdom).
 */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import mcpEn from "@/lib/i18n/namespace-snippets/mcp-en.json";

type Payload = {
  connections: Array<{
    clientId: string;
    scopes: string[];
    includeArt9: boolean;
    grantedAt: string;
    lastUsedAt: string | null;
  }>;
  recentCalls: Array<{
    id: number;
    clientId: string;
    tool: string;
    scopes: string[];
    result: string;
    rowCount: number;
    createdAt: string;
  }>;
};

const { payload } = vi.hoisted(() => ({
  payload: {
    connections: [],
    recentCalls: [],
  } as Payload,
}));

function message(
  key: string,
  values?: Record<string, string | number>,
): string {
  const parts = key.split(".");
  let node: unknown = mcpEn.mcp;
  for (const part of parts) {
    if (!node || typeof node !== "object") return key;
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") return key;
  const plural = node.match(
    /^\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}$/,
  );
  if (plural && values) {
    const count = Number(values[plural[1]]);
    const branch = count === 1 ? plural[2] : plural[3];
    return branch.replaceAll("#", String(values[plural[1]]));
  }
  if (!values) return node;
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    node,
  );
}

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => {
    const t = (key: string, values?: Record<string, string | number>) =>
      message(key, values);
    t.has = () => true;
    return t;
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: payload,
    refetch: async () => undefined,
  }),
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: () => undefined }),
}));

import { McpConnectionsSettings } from "./mcp-connections-settings";

const CONNECT_BUTTON = />(Connect|Reconnect|Verbinden)</;
const TEST_MCP_URL = "https://app.westara.io/api/mcp";

function decodeHtmlEntities(html: string): string {
  return html.replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
}

describe("McpConnectionsSettings empty state", () => {
  it("renders the 3-step setup guide, copyable MCP link, and help link, with no connect button", () => {
    payload.connections = [];
    payload.recentCalls = [];
    const html = renderToStaticMarkup(
      createElement(McpConnectionsSettings, { mcpServerUrl: TEST_MCP_URL }),
    );
    const decoded = decodeHtmlEntities(html);
    expect(decoded).toContain(mcpEn.mcp.empty.title);
    expect(decoded).toContain(mcpEn.mcp.setup.lead);
    expect(decoded).toContain(mcpEn.mcp.setup.step1Title);
    expect(decoded).toContain(mcpEn.mcp.setup.step2Title);
    expect(decoded).toContain(mcpEn.mcp.setup.step3Title);
    expect(decoded).toContain(mcpEn.mcp.setup.readOnlyNote);
    expect(decoded).toContain(TEST_MCP_URL);
    expect(decoded).toContain(mcpEn.mcp.setup.copyLink);
    expect(decoded).toContain(`aria-label="${mcpEn.mcp.setup.copyLinkAria}"`);
    expect(decoded).toContain(mcpEn.mcp.empty.help);
    expect(decoded).toContain(`href="${mcpEn.mcp.empty.helpHref}"`);
    expect(html).not.toMatch(CONNECT_BUTTON);
  });

  it("omits the copyable link box when mcpServerUrl is missing or blank", () => {
    payload.connections = [];
    payload.recentCalls = [];
    for (const url of [undefined, "   "]) {
      const html = renderToStaticMarkup(
        createElement(McpConnectionsSettings, { mcpServerUrl: url }),
      );
      expect(html).toContain(mcpEn.mcp.empty.title);
      expect(html).not.toContain(mcpEn.mcp.setup.copyLink);
    }
  });

  it("shows the connection card, scope labels, and a collapsible add-another guide", () => {
    payload.connections = [
      {
        clientId: "cursor",
        scopes: ["budget.summary.read", "cash.wallets.read"],
        includeArt9: false,
        grantedAt: "2026-10-01T10:00:00.000Z",
        lastUsedAt: null,
      },
    ];
    payload.recentCalls = [];
    const html = renderToStaticMarkup(
      createElement(McpConnectionsSettings, { mcpServerUrl: TEST_MCP_URL }),
    );
    expect(html).toContain(mcpEn.mcp.mcpArt9.statusOff);
    expect(html).toContain("cursor");
    expect(html).toContain(mcpEn.mcp.scopeSummary);
    expect(html).toContain(mcpEn.mcp.scopeCashWallets);
    expect(html).toContain(mcpEn.mcp.revoke);
    expect(html).toContain(mcpEn.mcp.setup.connectAnother);
    expect(html).toContain(TEST_MCP_URL);
    expect(html).not.toMatch(CONNECT_BUTTON);
    expect(html).not.toContain(mcpEn.mcp.empty.title);
  });

  it("names recent tools, counts rows, and marks a refused call", () => {
    payload.connections = [
      {
        clientId: "grok-bot",
        scopes: ["wealth.holdings.read"],
        includeArt9: true,
        grantedAt: "2026-10-24T08:38:00.000Z",
        lastUsedAt: "2026-10-30T02:07:00.000Z",
      },
    ];
    payload.recentCalls = [
      {
        id: 1,
        clientId: "grok-bot",
        tool: "list_holdings",
        scopes: ["wealth.holdings.read"],
        result: "ok",
        rowCount: 3,
        createdAt: "2026-10-30T02:07:00.000Z",
      },
      {
        id: 2,
        clientId: "grok-bot",
        tool: "list_transactions",
        scopes: ["budget.transactions.read"],
        result: "error",
        rowCount: 0,
        createdAt: "2026-10-26T06:04:00.000Z",
      },
    ];
    const html = renderToStaticMarkup(
      createElement(McpConnectionsSettings, {}),
    );
    expect(html).toContain(mcpEn.mcp.scopeHoldings);
    expect(html).toContain(mcpEn.mcp.scopeTransactions);
    expect(html).toContain("3 rows");
    expect(html).toContain("0 rows");
    expect(html).toContain(mcpEn.mcp.callError);
    expect(html).toContain("Sensitive bookings for grok-bot: granted.");
    expect(html).not.toContain("If you turn this on");
    expect(html).not.toContain("list_holdings");
    expect(html).not.toContain("list_transactions");
  });
});

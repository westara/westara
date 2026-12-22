/**
 * Ausgaben "Auffällig in 90 Tagen" rows.
 * Static markup only (no jsdom). Synthetic payees.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { Expense90dFact } from "@/lib/captain/ai/expense-90d-audit-shared";

const appRoot = path.resolve(__dirname, "../../..");
const de = JSON.parse(
  readFileSync(path.join(appRoot, "messages", "de.json"), "utf8"),
) as Record<string, unknown>;

function lookup(ns: string, key: string): string {
  let node: unknown = de[ns];
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return typeof node === "string" ? node : `${ns}.${key}`;
}

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => {
    const t = (key: string, values?: Record<string, unknown>) =>
      lookup(ns, key).replace(/\{(\w+)\}/g, (_match, name: string) =>
        values && name in values ? String(values[name]) : `{${name}}`,
      );
    t.has = () => true;
    return t;
  },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { id: "user-1" } } }),
}));

vi.mock("@/hooks/use-notice-hides", () => ({
  useNoticeHides: () => ({ entries: {}, snooze: () => undefined }),
}));

vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({
    money: (value: number) =>
      `${value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`,
    signed: (value: number) => {
      const body = `${Math.abs(value).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
      if (value > 0) return `+${body}`;
      if (value < 0) return `−${body}`;
      return body;
    },
  }),
}));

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

import { Expense90dAuditBlock } from "@/components/captain/budget/expense-90d-audit-block";

const AMAZON = "AMAZON EU S.A R.L., NIEDERLASSUNG DEUTSCHLAND";

function spike(): Expense90dFact {
  return {
    id: "e90-spike",
    kind: "spike",
    scopeKey: "me",
    values: { amount: 200, median: 40 },
    labels: {
      payee: AMAZON,
      categoryKey: "groceries",
      iconCategory: "Groceries",
    },
    href: "/budget/spend?tx=spike-1",
  };
}

function recurring(): Expense90dFact {
  return {
    id: "e90-recurring",
    kind: "new_recurring",
    scopeKey: "me",
    values: { amount: 59.98, count: 2 },
    labels: {
      payee: "NETFLIX",
      categoryKey: "subscriptions",
      iconCategory: "Subscriptions",
    },
    href: "/budget/contracts",
  };
}

function render(facts: readonly Expense90dFact[]): string {
  return renderToStaticMarkup(createElement(Expense90dAuditBlock, { facts }));
}

describe("Expense90dAuditBlock rows", () => {
  it("renders a management-summary spike row", () => {
    const html = render([spike()]);
    expect(html).toContain('data-testid="expense-90d-audit"');
    expect(html).toContain("Auffällig in 90 Tagen");
    expect(html).toContain("Amazon");
    expect(html).not.toContain(AMAZON);
    expect(html).toContain("200,00 €");
    expect(html).toContain("+160,00 €");
    expect(html).toContain("über dem üblichen Betrag");
    expect(html).toContain(">Buchung öffnen<");
    expect(html).not.toContain(">Verträge<");
    expect(html).toContain('href="/budget/spend?tx=spike-1"');
    expect(html).toContain('aria-label="Warum?"');
    expect(html).toContain('aria-label="Hinweis ausblenden"');
    expect(html).toContain('data-testid="expense-90d-audit-chrome"');
    expect(html).toContain("gap-3");
    expect(html).toContain("size-11");
    expect(html).toContain("captain-touch");
    expect(html).not.toContain("overview-insight-line__x");
    expect(html).not.toContain("size-[1.0875rem]");
    expect(html).toContain("<svg");
    expect(html).not.toContain("Median");
    expect(html).not.toContain("—");
    expect(html.match(/data-testid="expense-90d-audit-action"/g)).toHaveLength(
      1,
    );
  });

  it("renders a regular subscription with one contracts action", () => {
    const html = render([recurring()]);
    expect(html).toContain("Netflix");
    expect(html).not.toContain("NETFLIX");
    expect(html).toContain("59,98 €");
    expect(html).toContain("2×");
    expect(html).toContain("ähnlicher Abstand und Betrag");
    expect(html).toContain(">Verträge<");
    expect(html).toContain('href="/budget/contracts"');
    expect(html.match(/data-testid="expense-90d-audit-action"/g)).toHaveLength(
      1,
    );
    expect(html).not.toContain("Wiederholungsmuster");
  });

  it("is a quiet line per fact on the card surface (2026-12-21)", () => {
    const html = render([spike(), recurring()]);
    expect(html).toContain("captain-hint-card");
    expect(html).not.toContain("bg-muted/40");
    expect(html.match(/data-hint-row/g)).toHaveLength(2);
    expect(html.match(/class="captain-hint-row__text"/g)).toHaveLength(2);
    // Name, amount, change and reason share one paragraph.
    const first = html.slice(
      html.indexOf('class="captain-hint-row__text"'),
      html.indexOf("</p>"),
    );
    expect(first).toContain("Amazon");
    expect(first).toContain("200,00 €");
    expect(first).toContain("+160,00 €");
    expect(first).toContain("über dem üblichen Betrag");
    // Phones move ⓘ to the link line; both keep a hook for it.
    expect(html).toContain("expense-90d-audit__why");
    expect(html).toContain("expense-90d-audit__dismiss");
  });

  it("keeps one action per row when several facts are open", () => {
    const html = render([spike(), recurring()]);
    expect(html.match(/data-testid="expense-90d-audit-row"/g)).toHaveLength(2);
    expect(html.match(/data-testid="expense-90d-audit-action"/g)).toHaveLength(
      2,
    );
    expect(html.match(/<a /g)).toHaveLength(2);
  });
});

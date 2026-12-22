/**
 * Role labels for Logbook impact money (Clear control P0).
 * Phone decision ≥16px (lg / text-base). Meaningful companions ≥14px.
 * telemetry/FX native cash may stay 12px and must not be the decision.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/logbook/logbook-transaction-impact-preview.tsx",
  ),
  "utf8",
);

const strip = source.slice(
  source.indexOf("export function LogbookTransactionMobileImpactStrip"),
);

function metaElements(src: string): string[] {
  const out: string[] = [];
  const re =
    /<(?:p|span)\b[^>]*className="[^"]*captain-type-meta[^"]*"[^>]*>[\s\S]*?<\/(?:p|span)>/g;
  for (const match of src.matchAll(re)) {
    out.push(match[0] ?? "");
  }
  return out;
}

describe("logbook impact preview money roles", () => {
  it("does not use AmountDisplay size sm for decision or companion cash", () => {
    expect(source).not.toMatch(/<AmountDisplay\b[^>]*\bsize="sm"/);
    expect(strip).not.toContain("sm:text-sm");
  });

  it("paints phone decision cash at lg and keeps the FX native line at 12px", () => {
    expect(strip).toContain('size="lg"');
    expect(strip).toContain("telemetry/FX");
    expect(strip).toContain("text-xs");
    expect(strip).toContain("text-base");
    expect(strip).not.toMatch(/font-mono text-sm text-muted-foreground/);
  });

  it("keeps meaningful amounts out of captain-type-meta", () => {
    for (const block of metaElements(source)) {
      expect(block).not.toContain("AmountDisplay");
      expect(block).not.toContain("opticalMoney");
      expect(block).not.toContain("FormattedAmount");
    }
    expect(source).toContain("Meaningful companion — price per BTC");
    expect(source).toContain("Meaningful companion — net cash");
  });

  it("leaves empty and error impact copy renderable", () => {
    expect(source).toContain("positionEventsLoading");
    expect(source).toContain("positionEventsError");
    expect(source).toContain("realizedUnavailable");
    expect(source).toContain("text-base tabular-nums text-muted-foreground");
    expect(strip.match(/—/g)?.length ?? 0).toBeGreaterThan(0);
  });

  it("keeps the stacked realized percent at the 14px companion floor", () => {
    const realized = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/logbook/logbook-realized-pnl.tsx",
      ),
      "utf8",
    );
    expect(realized).toContain(
      'stack && size === "md" && "text-sm font-normal"',
    );
    expect(realized).not.toContain(
      'stack && size === "md" && "text-xs font-normal"',
    );
  });
});

describe("fleet weight percent role", () => {
  it("keeps the table weight at the 14px floor, not text-[12px]", () => {
    const columns = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/fleet/fleet-table-columns.tsx",
      ),
      "utf8",
    );
    const weight = columns.slice(columns.indexOf('id: "weightPct"'));
    const cell = weight.slice(0, weight.indexOf('id: "sector"'));
    expect(cell).not.toContain("text-[12px]");
    expect(cell).toContain("text-sm");
    expect(cell).toContain("Meaningful column answer");
  });

  it("does not nest Bitcoin mobile weight inside captain-type-meta", () => {
    const btc = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/fleet/fleet-btc-mobile-cards.tsx",
      ),
      "utf8",
    );
    for (const block of metaElements(btc)) {
      expect(block).not.toContain("FormattedAmount");
    }
    expect(btc).toContain("Meaningful companion — sleeve weight");
  });
});

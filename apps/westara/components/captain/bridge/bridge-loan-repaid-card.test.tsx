import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BridgeLoanRepaidCard } from "@/components/captain/bridge/bridge-loan-repaid-card";
import type { BridgeLoanRepaid } from "@/lib/captain/bridge/bridge-loan-repaid-shared";

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, "../../.."), "messages", "de.json"),
    "utf8",
  ),
);

const LOAN: BridgeLoanRepaid = {
  repaidPct: 40.4,
  remaining: 214_600,
  original: 360_000,
  loanCount: 1,
  propertyEquity: null,
};

function render(loan: BridgeLoanRepaid): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages} timeZone="UTC">
      <BridgeLoanRepaidCard loan={loan} />
    </NextIntlClientProvider>,
  );
}

describe("Vermögen Finanzierung card", () => {
  it("names the financed home less what is still owed", () => {
    const html = render({
      ...LOAN,
      propertyEquity: { value: 237_890, propertyCount: 1 },
    });
    expect(html).toContain("Immobilie abzüglich Restschuld");
    expect(html).toMatch(/237\.890,00\s€/);
  });

  it("two homes read in the plural; none, no line", () => {
    expect(
      render({ ...LOAN, propertyEquity: { value: 1, propertyCount: 2 } }),
    ).toContain("Immobilien abzüglich Restschuld");
    expect(render(LOAN)).not.toContain("abzüglich Restschuld");
  });
});

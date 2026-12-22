import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BridgeDashboardSwitch } from "@/components/captain/bridge/bridge-dashboard-switch";

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, "../../.."), "messages", "de.json"),
    "utf8",
  ),
);

function render(node: React.ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
}

describe("phone dashboard switch", () => {
  it("two links, the open one marked, the person filter kept", () => {
    const html = render(
      <BridgeDashboardSwitch
        current="household"
        labels={{ wealth: "Vermögen", household: "Haushalt" }}
        ariaLabel="Übersicht"
        person="me"
      />,
    );
    expect(html).toContain('aria-label="Übersicht"');
    expect(html).toContain('href="/bridge/wealth?person=me"');
    expect(html).toMatch(
      /aria-current="page"[^>]*href="\/bridge\/household\?person=me"|href="\/bridge\/household\?person=me"[^>]*aria-current="page"/,
    );
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });
});

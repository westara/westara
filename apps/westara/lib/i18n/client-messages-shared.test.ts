import { readFileSync } from "node:fs";
import path from "node:path";

import type { AbstractIntlMessages } from "next-intl";
import { describe, expect, it } from "vitest";

import { omitHelpContentFromClientMessages } from "@/lib/i18n/client-messages-shared";
import { loadHelpContentForLocale } from "@/lib/i18n/help-content-client";

function readUnder(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("omitHelpContentFromClientMessages", () => {
  it("drops helpContent and keeps the other namespaces", () => {
    const messages = {
      helpContent: { sections: [] },
      nav: { items: { bridge: "Übersicht" } },
    } as unknown as AbstractIntlMessages;
    const client = omitHelpContentFromClientMessages(messages);
    expect(client).not.toHaveProperty("helpContent");
    expect(client).toMatchObject({
      nav: { items: { bridge: "Übersicht" } },
    });
  });

  it("leaves a catalog that has no helpContent unchanged", () => {
    const messages = { nav: { home: "Home" } } as AbstractIntlMessages;
    expect(omitHelpContentFromClientMessages(messages)).toBe(messages);
  });
});

describe("help catalog is not on every captain response", () => {
  it("root layout strips helpContent before the client provider", () => {
    const layout = readUnder("app/layout.tsx");
    expect(layout).toContain("rootClientMessages(messages)");
    // rootClientMessages() drops helpContent, then picks the root namespaces.
    expect(readUnder("lib/i18n/client-messages-shared.ts")).toContain(
      "omitHelpContentFromClientMessages(messages)",
    );
    expect(layout).toContain("messages={clientMessages}");
    expect(layout).not.toContain("messages={messages}");
  });

  it("loads the locale JSON only when search or Help asks for it", () => {
    const hook = readUnder("hooks/use-help-faq.ts");
    const palette = readUnder("components/captain/command-palette.tsx");
    const help = readUnder("components/captain/help/help-faq-panel.tsx");
    expect(hook).toContain("loadHelpContentForLocale");
    expect(hook).not.toContain("useMessages");
    expect(hook).toContain("if (!enabled) return");
    expect(palette).toContain("useHelpFaq({ enabled: open })");
    expect(help).toContain("useHelpFaq({");
    expect(help).toContain("enabled: true");
  });

  it("resolves the English catalog from the shared JSON", async () => {
    const payload = await loadHelpContentForLocale("en");
    expect(payload.sections[0]?.id).toBe("start");
    const again = await loadHelpContentForLocale("en");
    expect(again).toBe(payload);
  });
});

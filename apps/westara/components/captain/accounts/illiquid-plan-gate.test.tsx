/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  IlliquidPlanGate,
  illiquidPlanGateBodyKey,
} from "@/components/captain/accounts/illiquid-plan-gate";
import de from "@/messages/de.json";

let currentMode: "saas" | "sovereign" = "saas";

vi.mock("@/hooks/use-deployment", () => ({
  useDeployment: () => ({ mode: currentMode }),
}));

let root: Root;
let host: HTMLDivElement;

function renderGate(variant: "empty" | "inline") {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="de" messages={de}>
        <IlliquidPlanGate variant={variant} />
      </NextIntlClientProvider>,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  currentMode = "saas";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("IlliquidPlanGate", () => {
  it("selects selfHostBody on self-host and body on SaaS Free", () => {
    expect(illiquidPlanGateBodyKey(true)).toBe("selfHostBody");
    expect(illiquidPlanGateBodyKey(false)).toBe("body");
  });

  it.each(["empty", "inline"] as const)(
    "renders Free downgrade copy and upgrade CTA on SaaS (%s)",
    (variant) => {
      currentMode = "saas";
      renderGate(variant);
      expect(host.textContent).toContain(
        "Sachwerte gibt es in Solo und Familie",
      );
      expect(host.textContent).toContain("Bei Wechsel auf Kostenlos");
      expect(host.textContent).toContain("Tarife ansehen");
      expect(host.textContent).not.toContain(
        de.accounts.illiquid.planGate.selfHostBody,
      );
    },
  );

  it.each(["empty", "inline"] as const)(
    "renders self-host copy without Kostenlos, Upgrade or CTA on self-host (%s)",
    (variant) => {
      currentMode = "sovereign";
      renderGate(variant);
      expect(host.textContent).toContain(
        "Sachwerte gibt es in Solo und Familie",
      );
      expect(host.textContent).toContain(
        de.accounts.illiquid.planGate.selfHostBody,
      );
      expect(host.textContent).not.toContain("Kostenlos");
      expect(host.textContent).not.toContain("Upgrade");
      expect(host.textContent).not.toContain("Tarife ansehen");
    },
  );

  it("ships non-empty selfHostBody distinct from body across all 11 locales", () => {
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ];
    for (const loc of locales) {
      const msg = JSON.parse(
        readFileSync(
          path.join(process.cwd(), "messages", `${loc}.json`),
          "utf8",
        ),
      ) as {
        accounts: {
          illiquid: { planGate: { body: string; selfHostBody: string } };
        };
      };
      const pg = msg.accounts.illiquid.planGate;
      expect(pg.selfHostBody.trim().length, loc).toBeGreaterThan(20);
      expect(pg.selfHostBody, loc).not.toBe(pg.body);
      expect(pg.selfHostBody, loc).not.toContain("—");
    }
  });
});

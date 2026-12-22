/** @vitest-environment happy-dom */
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { CashLegacyCopy } from "@/components/captain/cash/legacy/cash-legacy-copy";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const t = useTranslations("cash");
  return <span>{t("page.addCash")}</span>;
}

describe("CashLegacyCopy", () => {
  it("children read main's cash copy from messages.cashLegacy", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <NextIntlClientProvider
          locale="de"
          messages={{
            cash: { page: { addCash: "NEW" } },
            cashLegacy: { page: { addCash: "Bargeld hinzufügen" } },
          }}
        >
          <CashLegacyCopy>
            <Probe />
          </CashLegacyCopy>
        </NextIntlClientProvider>,
      );
    });
    expect(host.textContent).toBe("Bargeld hinzufügen");
    root.unmount();
  });
});

/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) =>
    key === "undo.dismissAria" ? "Schließen" : key,
}));

import { CaptainResultToast } from "@/lib/captain/toast/captain-result-toast";

describe("CaptainResultToast", () => {
  it("stacks the action under the facts and keeps a status role", () => {
    const html = renderToStaticMarkup(
      createElement(CaptainResultToast, {
        onDismiss: () => undefined,
        onAction: () => undefined,
        model: {
          tone: "success",
          title: "Import fertig",
          hero: { figure: "10", label: "neue Buchungen" },
          support: { figure: "56", label: "schon vorhanden, übersprungen" },
          facts: [
            { label: "Ausgaben", value: "21" },
            { label: "Auszug-Prüfung", value: "Stimmt", tone: "ok" },
          ],
          actionLabel: "Buchungen ansehen",
        },
      }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Import fertig");
    expect(html).toContain("10");
    expect(html).toContain("neue Buchungen");
    expect(html).toContain("Buchungen ansehen");
    expect(html).toContain("Schließen");
    const actionAt = html.indexOf("Buchungen ansehen");
    const titleAt = html.indexOf("Import fertig");
    const factsAt = html.indexOf("Ausgaben");
    expect(titleAt).toBeLessThan(factsAt);
    expect(factsAt).toBeLessThan(actionAt);
    expect(html).not.toContain("data-button");
  });

  it("uses an alert role when the tone is error", () => {
    const html = renderToStaticMarkup(
      createElement(CaptainResultToast, {
        onDismiss: () => undefined,
        model: {
          tone: "error",
          title: "Nothing imported",
          facts: [{ label: "rows not imported", value: "3", tone: "warn" }],
        },
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('role="status"');
    expect(html).toContain('data-tone="error"');
  });

  it("uses the warning mark and omits the success check", () => {
    const html = renderToStaticMarkup(
      createElement(CaptainResultToast, {
        onDismiss: () => undefined,
        model: {
          tone: "warning",
          title: "Import fertig",
          hero: { figure: "10", label: "neue Buchungen" },
          notes: ["Auszug-Prüfung Differenz 12,00 €"],
        },
      }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('data-tone="warning"');
    expect(html).toContain("Auszug-Prüfung Differenz 12,00 €");
    expect(html).not.toContain("Stimmt");
  });
});

describe("CaptainResultToast close while the toast animates in", () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;

  function mount(onDismiss: () => void, onSonnerPointerDown: () => void) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    // Stand-in for Sonner's toast <li>: still mid-animation, owns pointerdown.
    act(() => {
      root.render(
        createElement(
          "div",
          {
            "data-sonner-toast": "",
            "data-mounted": "false",
            "data-front": "true",
            onPointerDown: onSonnerPointerDown,
          },
          createElement(CaptainResultToast, {
            onDismiss,
            model: { tone: "success", title: "Import fertig" },
          }),
        ),
      );
    });
    const cleanup = () => {
      act(() => root.unmount());
      host.remove();
    };
    return { host, cleanup };
  }

  it("closes on click without Sonner's pointerdown capture taking over", () => {
    const onDismiss = vi.fn();
    const onSonnerPointerDown = vi.fn();
    const { host, cleanup } = mount(onDismiss, onSonnerPointerDown);
    const button = host.querySelector<HTMLButtonElement>(
      ".captain-result-card__close",
    );
    expect(button).not.toBeNull();
    act(() => {
      button?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      button?.click();
    });
    expect(onSonnerPointerDown).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("is a native button (Enter/Space) and closes on Escape", () => {
    const onDismiss = vi.fn();
    const { host, cleanup } = mount(onDismiss, vi.fn());
    const button = host.querySelector<HTMLButtonElement>(
      ".captain-result-card__close",
    );
    expect(button?.tagName).toBe("BUTTON");
    expect(button?.getAttribute("type")).toBe("button");
    expect(button?.getAttribute("aria-label")).toBe("Schließen");
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    cleanup();
  });
});

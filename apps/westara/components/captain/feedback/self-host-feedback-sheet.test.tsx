import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import { DeploymentProvider } from "@/providers/deployment-provider";

const messages = JSON.parse(
  readFileSync(path.join(process.cwd(), "messages", "en.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({ usePathname: () => "/bridge" }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => "en",
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: "en", messages, namespace } as never),
  };
});
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: () => undefined }),
}));
vi.mock("@/hooks/use-app-legal-hrefs", () => ({
  useAppLegalPageHrefs: () => ({
    privacyHref: "https://example.test/privacy",
    imprintHref: "https://example.test/impressum",
    termsHref: "https://example.test/terms",
  }),
}));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
  SheetContent: ({
    children,
    ...props
  }: {
    children: ReactNode;
    [key: string]: unknown;
  }) => createElement("div", props, children),
  SheetHeader: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
  SheetTitle: ({ children }: { children: ReactNode }) =>
    createElement("h2", null, children),
  SheetDescription: ({ children }: { children: ReactNode }) =>
    createElement("p", null, children),
  SheetFooter: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("@/components/captain/captain-confirm-dialog", () => ({
  CaptainConfirmDialog: () => null,
}));

import { FeedbackSheet } from "@/components/captain/feedback/feedback-sheet-switch";

function runtime(
  mode: "saas" | "sovereign",
  selfHostTips?: DeploymentRuntime["selfHostTips"],
): DeploymentRuntime {
  return {
    mode,
    label: mode,
    registrationEnabled: false,
    googleLoginEnabled: false,
    appleLoginEnabled: false,
    passkeysEnabled: true,
    turnstileEnforced: false,
    donationsEnabled: false,
    subscriptionsEnabled: false,
    aiEnabledByDefault: false,
    showSovereignBanner: mode === "sovereign",
    showUpgradePrompts: mode === "saas",
    mcpConnectorEnabled: false,
    dataExportRestoreEnabled: false,
    saasPriceLabels: { pro: null, family: null },
    selfHostTips,
  };
}

function render(rt: DeploymentRuntime, draft?: { body: string }): string {
  return renderToStaticMarkup(
    <DeploymentProvider runtime={rt}>
      <FeedbackSheet open onOpenChange={() => undefined} draft={draft} />
    </DeploymentProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FeedbackSheet on a self-hosted install", () => {
  it("renders the mail flow and never calls fetch", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const html = render(runtime("sovereign"));

    expect(html).toContain('data-testid="self-host-feedback"');
    expect(html).toContain("Send feedback to Westara");
    expect(html).toContain('data-testid="self-host-feedback-warning"');
    expect(html).toContain("feedback@westara.io");
    expect(html).toContain("Westara feedback (self-hosted): General");
    expect(html).toContain("Open mail app");
    expect(html).toContain("Copy text");
    expect(html).toContain("Show QR code");
    expect(html).toContain('href="https://example.test/privacy"');
    expect(html).toContain('href="https://example.test/impressum"');
    expect(html).toContain('target="_blank"');
    // saas-only controls are absent
    expect(html).not.toContain('data-testid="feedback-submit"');
    expect(html).not.toContain('data-testid="feedback-reply-requested"');
    expect(html).not.toContain('data-testid="feedback-screenshot-input"');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("orders warning before the preview and buttons after it", () => {
    const html = render(runtime("sovereign"));
    const at = (needle: string) => html.indexOf(needle);
    expect(at("self-host-feedback-body")).toBeLessThan(
      at("self-host-feedback-warning"),
    );
    expect(at("self-host-feedback-warning")).toBeLessThan(
      at("self-host-feedback-preview"),
    );
    expect(at("self-host-feedback-preview")).toBeLessThan(
      at("self-host-open-mail"),
    );
  });

  it("links open-mail to a mailto once a message exists", () => {
    const html = render(runtime("sovereign"), { body: "Hello" });
    expect(html).toContain('href="mailto:feedback@westara.io?subject=');
    expect(html).not.toMatch(
      /<button[^>]*disabled=""[^>]*data-testid="self-host-copy-text"/,
    );
  });

  it("disables open-mail and copy while the message is empty", () => {
    const html = render(runtime("sovereign"));
    expect(html).not.toContain('href="mailto:');
    expect(html).toMatch(/<button[^>]*data-testid="self-host-open-mail"/);
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*data-testid="self-host-copy-text"|<button[^>]*data-testid="self-host-copy-text"[^>]*disabled=""/,
    );
  });

  it("shows the plain-text detail lines in the preview", () => {
    const html = render(runtime("sovereign"));
    expect(html).toContain("Topic: General");
    expect(html).toContain("Westara version: ");
    expect(html).toContain("Instance ID: ");
    expect(html).toContain("Language: en");
  });

  it("hides the tip block while addresses are empty or REPLACE_ME", () => {
    expect(render(runtime("sovereign"))).not.toContain("self-host-tip");
    expect(render(runtime("sovereign", null))).not.toContain("self-host-tip");
    expect(
      render(runtime("sovereign", { btc: "REPLACE_ME_BTC", lightning: "" })),
    ).not.toContain("self-host-tip");
  });

  it("shows the tip block with configured values and both methods", () => {
    const html = render(
      runtime("sovereign", { btc: "cfg-btc-1", lightning: "cfg-ln-1" }),
    );
    expect(html).toContain('data-testid="self-host-tip"');
    expect(html).toContain("Leave a tip for Westara");
    expect(html).toContain("Voluntary tip to Westara GbR");
    expect(html).toContain("Recipient: Westara GbR");
    expect(html).toContain('data-testid="self-host-tip-method-lightning"');
    expect(html).toContain('data-testid="self-host-tip-method-onchain"');
    // Lightning is the default method; visible text is the plain value.
    expect(html).toContain(">cfg-ln-1</code>");
    expect(html).toContain("<svg");
    expect(html).not.toContain("Donat");
  });

  it("shows a single method without a switch", () => {
    const html = render(
      runtime("sovereign", { btc: "cfg-btc-1", lightning: null }),
    );
    expect(html).toContain(">cfg-btc-1</code>");
    expect(html).not.toContain("self-host-tip-method-");
  });
});

describe("FeedbackSheet on the hosted app", () => {
  it("keeps the existing sheet, with no mail flow and no tips", () => {
    const html = render(
      runtime("saas", { btc: "cfg-btc-1", lightning: "cfg-ln-1" }),
    );
    expect(html).toContain('data-testid="feedback-submit"');
    expect(html).toContain('data-testid="feedback-reply-requested"');
    expect(html).not.toContain("self-host-feedback");
    expect(html).not.toContain("self-host-tip");
    expect(html).not.toContain("mailto:");
  });
});

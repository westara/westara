import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge",
}));

vi.mock("next/image", () => ({
  default: () => null,
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => (key: string) => {
    if (ns !== "feedback") return key;
    if (key === "replyRequested") return "Ich möchte eine Antwort";
    if (key === "noSecretsHint") {
      return "Bitte keine Kontonummern oder Passwörter eingeben.";
    }
    return key;
  },
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: () => undefined }),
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

import { FeedbackSheet } from "@/components/captain/feedback/feedback-sheet";

describe("feedback sheet reply switch", () => {
  it("renders the switch default off", () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackSheet, {
        open: true,
        onOpenChange: () => undefined,
      }),
    );
    expect(html).toContain('data-testid="feedback-reply-requested"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Ich möchte eine Antwort");
    expect(html).toContain(
      "Bitte keine Kontonummern oder Passwörter eingeben.",
    );
    expect(html).toContain('data-testid="feedback-no-secrets-hint"');
    expect(html).not.toContain('aria-checked="true"');

    const source = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/feedback/feedback-sheet.tsx",
      ),
      "utf8",
    );
    expect(source).toContain(
      "const [replyRequested, setReplyRequested] = useState(false);",
    );
    expect(source).toContain("ProfileToggleSwitch");
    expect(source).toContain("LEGAL-REVIEW-PENDING");
    expect(source).toContain("feedback-sheet");
    expect(source).not.toContain("bg-muted/10");
    expect(html).toContain("profile-toggle-switch__thumb");
  });
});

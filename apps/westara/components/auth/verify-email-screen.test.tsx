/**
 * @vitest-environment happy-dom
 *
 * Reload after confirming: the answer is in this tab's sessionStorage, which
 * the server cannot see. A different first render makes React throw the page
 * away and build it anew.
 */
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

const EMAIL = "someone@example.com";

vi.mock("next/navigation", () => ({
  usePathname: () => "/verify-email",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ email: EMAIL }),
}));
vi.mock("@/components/auth/auth-stage", () => ({
  AuthStage: ({ children }: { children: React.ReactNode }) => children,
  AuthStageHeader: ({ title }: { title: React.ReactNode }) => <h1>{title}</h1>,
  AuthStageNote: () => null,
  stageEmphasis: { em: (chunks: React.ReactNode) => <em>{chunks}</em> },
}));
vi.mock("@/lib/analytics/auth-conversion-funnel-client", () => ({
  trackAuthConversionEvent: () => undefined,
}));

import { VerifyEmailScreen } from "@/components/auth/verify-email-screen";
import {
  clearEmailVerifiedAck,
  writeEmailVerifiedAck,
} from "@/lib/auth/email-verification-shared";
import en from "@/messages/en.json";

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  clearEmailVerifiedAck();
});

it("adopts the server's page and then shows the confirmed state", async () => {
  const ui = (
    <NextIntlClientProvider locale="en" messages={en} timeZone="Europe/Berlin">
      <VerifyEmailScreen initialEmail={EMAIL} />
    </NextIntlClientProvider>
  );
  clearEmailVerifiedAck();
  const host = document.createElement("div");
  host.innerHTML = renderToString(ui);
  writeEmailVerifiedAck(EMAIL);

  const onRecoverableError = vi.fn();
  root = hydrateRoot(host, ui, { onRecoverableError });
  await vi.waitFor(() =>
    expect(host.querySelector("h1")?.textContent).toBe(
      en.auth.verifyEmail.titleVerified,
    ),
  );
  expect(onRecoverableError).not.toHaveBeenCalled();
});

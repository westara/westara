/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SavingsGoalsError from "@/app/(captain)/budget/goals/error";
import { SavingsGoalsClient } from "@/components/captain/budget/savings-goals-client";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import itMessages from "@/messages/it.json";

const spies = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  report: vi.fn(),
}));
const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
];
vi.mock("next/navigation", () => ({
  usePathname: () => "/budget/goals",
  useRouter: () => ({ replace: spies.replace, refresh: spies.refresh }),
  useSearchParams: () =>
    new URLSearchParams(
      "person=33333333-3333-4333-8333-333333333333&period=2026",
    ),
}));
vi.mock("@/components/captain/splash-b", () => ({
  useSplashAbort: () => undefined,
}));
vi.mock("@/lib/observability/report-exception", () => ({
  reportException: spies.report,
}));
vi.mock("@/components/captain/budget/savings-goal-sheet", () => ({
  SavingsGoalSheet: ({ open }: { open: boolean }) => (
    <div data-sheet-open={String(open)} />
  ),
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
let solo = false;

async function mount(
  content: React.ReactNode,
  locale: "de" | "en" | "it" = "de",
) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  // A fresh cache per mount: the household filter reads its members once.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider
          locale={locale}
          messages={{ de, en, it: itMessages }[locale]}
          timeZone="Europe/Berlin"
        >
          {content}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  // The member read resolves after mount; let it land before asserting.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return host;
}
function goals(canWrite = true, atLimit = false) {
  return (
    <SavingsGoalsClient
      goals={[]}
      pots={[]}
      currency="EUR"
      canWrite={canWrite}
      limit={1}
      count={atLimit ? 1 : 0}
      limitReason="upgrade"
    />
  );
}
beforeEach(() => {
  solo = false;
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (input: string) =>
        new Response(
          JSON.stringify(
            input.endsWith("/members")
              ? {
                  members: (solo
                    ? ["Jan"]
                    : ["Jan", "Lena", "Mia", "Paul"]
                  ).map((displayName, index) => ({
                    userId: ids[index],
                    displayName,
                  })),
                }
              : { overview: { actorUserId: ids[0] } },
          ),
          { status: 200 },
        ),
    ),
  );
});
afterEach(() => {
  for (const root of roots) act(() => root.unmount());
  roots.length = 0;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("Sparziele phone adopt", () => {
  it("keeps the exact subline and real family member controls; changing member preserves other query parameters", async () => {
    const host = await mount(goals());
    expect(host.querySelector(".savings-goals-page-shell")).not.toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("Sparziele");
    expect(
      host.querySelector(".captain-page-header__subline")?.textContent,
    ).toBe("Saldo gegen einen Betrag. Westara bewegt kein Geld.");
    const buttons = [
      ...host.querySelectorAll<HTMLButtonElement>(
        ".household-person-filter button",
      ),
    ];
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Alle",
      "Ich",
      "Lena",
      "Mia",
      "Paul",
    ]);
    expect(buttons[3].getAttribute("aria-pressed")).toBe("true");
    act(() => buttons[2].click());
    expect(spies.replace).toHaveBeenCalledOnce();
    const href = spies.replace.mock.calls[0][0] as string;
    expect(href).toContain(`person=${ids[1]}`);
    expect(href).toContain("period=2026");
  });
  it("shows one working create button on the empty page", async () => {
    const host = await mount(goals());
    expect(host.textContent).toContain("Noch kein Sparziel");
    expect(host.textContent).toContain("Der Ring zeigt");
    expect(
      host.querySelectorAll(
        '[data-testid="savings-goal-add"], [data-testid="savings-goal-empty-add"]',
      ),
    ).toHaveLength(1);
    act(() =>
      host
        .querySelector<HTMLButtonElement>(
          '[data-testid="savings-goal-empty-add"]',
        )
        ?.click(),
    );
    expect(host.querySelector('[data-sheet-open="true"]')).not.toBeNull();
  });
  it("keeps read-only and limit controls unchanged", async () => {
    const readonly = await mount(goals(false));
    expect(
      readonly.querySelector('[data-testid="savings-goal-add"]'),
    ).toBeNull();
    const limited = await mount(goals(true, true));
    expect(
      limited.querySelector<HTMLButtonElement>(
        '[data-testid="savings-goal-add"]',
      )?.disabled,
    ).toBe(true);
    expect(
      limited.querySelector('[data-testid="savings-goal-empty-add"]'),
    ).toBeNull();
    expect(
      limited
        .querySelector(".captain-page-header__sync a")
        ?.getAttribute("href"),
    ).toContain("/settings/billing");
  });
  it("does not leave a dead member rail on solo", async () => {
    solo = true;
    const host = await mount(goals(false));
    expect(host.querySelector(".household-person-filter")).toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("Sparziele");
  });
});

describe("local recoverable load boundary and copy parity", () => {
  it.each([
    [
      "de",
      "Das hat nicht geklappt",
      "Die Daten konnten nicht geladen werden. Versuch es noch einmal.",
      "Erneut versuchen",
    ],
    [
      "en",
      "That didn\u2019t work",
      "The data couldn\u2019t be loaded. Try again.",
      "Try again",
    ],
    [
      "it",
      "Qualcosa è andato storto",
      "Si è verificato un errore imprevisto. Riprovi o torni alla Panoramica.",
      "Riprovi",
    ],
  ] as const)(
    "uses exact locked %s copy and a working retry, not raw server text",
    async (locale, title, body, cta) => {
      const reset = vi.fn();
      const error = Object.assign(new Error("private fixture diagnostic"), {
        digest: "fixture-reference",
        requestId: " fixture-request ",
      });
      const host = await mount(
        <SavingsGoalsError error={error} reset={reset} />,
        locale,
      );
      expect(
        host.querySelector('[role="alert"]')?.getAttribute("aria-labelledby"),
      ).toBe("savings-goals-load-error");
      expect(host.querySelector("h1")?.textContent).toBe(title);
      expect(host.querySelector("p")?.textContent).toBe(body);
      const retry = host.querySelector<HTMLButtonElement>("button");
      expect(retry?.textContent).toBe(cta);
      expect(retry?.type).toBe("button");
      act(() => retry?.click());
      expect(reset).toHaveBeenCalledOnce();
      expect(host.textContent).not.toContain("private fixture diagnostic");
      expect(host.textContent).not.toContain("fixture-reference");
      expect(host.textContent).not.toContain("fixture-request");
      expect(spies.report).toHaveBeenCalledWith(error, {
        route: "savings-goals-error",
        requestId: "fixture-request",
        tags: { digest: "fixture-reference" },
        extras: { digest: "fixture-reference" },
      });
      const snippet = JSON.parse(
        readFileSync(
          path.join(
            process.cwd(),
            "lib/i18n/namespace-snippets",
            `pages-common-${locale}.json`,
          ),
          "utf8",
        ),
      );
      expect(snippet.error).toEqual({ recoverable: { title, body, cta } });
    },
  );
  it("uses reviewed formal Italian recovery CTA without rewriting the generic retry label", () => {
    expect(itMessages.error.recoverable.cta).toBe("Riprovi");
    expect(itMessages.common.error.tryAgain).toBe("Riprova");
    expect(itMessages.error.recoverable.body).toBe(
      itMessages.common.error.fallback,
    );
  });
  it.each(["da", "el", "es", "fr", "nl", "pl", "pt", "ru"])(
    "keeps existing %s sibling-locale error strings verbatim",
    (locale) => {
      const catalog = JSON.parse(
        readFileSync(
          path.join(process.cwd(), "messages", `${locale}.json`),
          "utf8",
        ),
      );
      expect(catalog.error).toEqual({
        recoverable: {
          title: catalog.common.error.title,
          body: catalog.common.error.fallback,
          cta: catalog.common.error.tryAgain,
        },
      });
      const snippet = JSON.parse(
        readFileSync(
          path.join(
            process.cwd(),
            "lib/i18n/namespace-snippets",
            `pages-common-${locale}.json`,
          ),
          "utf8",
        ),
      );
      expect(snippet.error).toEqual(catalog.error);
    },
  );
});

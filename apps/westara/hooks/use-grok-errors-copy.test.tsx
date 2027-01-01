/**
 * #361805978: self-hosted installs never see the Cloud upsell or billing link
 * on the no-key Grok error card; SaaS Free and included plans are unchanged.
 */

import { createTranslator } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  XaiErrorContext,
  XaiErrorGuidance,
  XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import en from "@/messages/en.json";

const runtime = vi.hoisted(() => ({ mode: null as string | null }));

vi.mock("next-intl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl")>()),
  useTranslations: (namespace: string) =>
    createTranslator({ locale: "en", messages: en, namespace } as never),
}));
vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-GB",
}));
vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () =>
    runtime.mode ? { mode: runtime.mode } : null,
}));

import { useGrokErrorsCopy } from "@/hooks/use-grok-errors-copy";

const ALL_KINDS: XaiErrorKind[] = [
  "no_key",
  "invalid_key",
  "no_credits",
  "forbidden",
  "rate_limit",
  "daily_cap",
  "monthly_cap",
  "monthly_limit",
  "monthly_limit_household",
  "plan_locked",
  "household_required",
  "byok_household_scope",
  "deprecated",
  "unknown",
];

function guidanceFor(
  kind: XaiErrorKind,
  context: XaiErrorContext,
): XaiErrorGuidance {
  let out: XaiErrorGuidance | null = null;
  function Probe() {
    out = useGrokErrorsCopy().getGrokErrorGuidance(kind, "Ada", context);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  if (!out) throw new Error("hook did not run");
  return out;
}

function noKey(context: XaiErrorContext): XaiErrorGuidance {
  return guidanceFor("no_key", context);
}

const UPSELL = /solo|family|pro\b|upgrade|billing|plans/i;

function expectSelfHosted(g: XaiErrorGuidance) {
  expect(g.title).toBe(en.grokErrors.noKey.selfHosted.title);
  expect(g.primaryHref).toBe("/settings/integrations#intelligence");
  expect(g.secondaryHref).toBeUndefined();
  const all = [g.title, g.message, g.primaryLabel, ...g.steps].join(" ");
  expect(all).not.toMatch(UPSELL);
  expect(JSON.stringify(g)).not.toContain("/settings/billing");
  // no stale own-key instruction on self-host.
  expect(g.message).toBe(
    en.grokErrors.noKey.selfHosted.message.replace("{captainName}", "Ada"),
  );
  expect(g.message).toContain("no built-in AI");
  expect(all).not.toContain("XAI_API_KEY");
  expect(all).not.toContain(".env");
  expect(g.steps).toEqual([]);
  expect(all).not.toMatch(/paste/i);
}

describe("no_key guidance", () => {
  beforeEach(() => {
    runtime.mode = null;
  });

  it("sovereign deployment mode without a planId (radar callers)", () => {
    runtime.mode = "sovereign";
    expectSelfHosted(noKey({}));
  });

  it.each(["sovereign_full", "sovereign_supporter"] as const)(
    "plan %s without a deployment provider",
    (planId) => {
      expectSelfHosted(noKey({ planId }));
    },
  );

  it("SaaS free keeps the upgrade card with the billing link", () => {
    runtime.mode = "saas";
    const g = noKey({ planId: "saas_free" });
    expect(g.title).toBe(en.grokErrors.noKey.free.title);
    expect(g.primaryHref).toBe("/settings/billing");
    expect(g.secondaryHref).toBe("/settings/integrations#intelligence");
  });

  it.each([
    { planId: "saas_pro" as const },
    { planId: "saas_free" as const, billingMode: "trial" },
  ])("SaaS included %j keeps the included card", (ctx) => {
    runtime.mode = "saas";
    const g = noKey({ ...ctx, platformGrokEnabled: true });
    expect(g.title).toBe(en.grokErrors.noKey.included.title);
    expect(g.primaryHref).toBe("/settings/integrations#intelligence");
    expect(g.secondaryHref).toBe("/help?q=ai-enable");
  });
});

describe("self-hosted guidance never links to billing", () => {
  beforeEach(() => {
    runtime.mode = null;
  });

  const cases: { name: string; mode: string | null; ctx: XaiErrorContext }[] = [
    { name: "sovereign mode", mode: "sovereign", ctx: {} },
    { name: "sovereign_full", mode: null, ctx: { planId: "sovereign_full" } },
    {
      name: "sovereign_supporter",
      mode: null,
      ctx: { planId: "sovereign_supporter" },
    },
  ];

  it.each(cases)("$name: every kind", ({ mode, ctx }) => {
    runtime.mode = mode;
    for (const kind of ALL_KINDS) {
      const g = guidanceFor(kind, ctx);
      expect(g.primaryHref, kind).not.toBe("/settings/billing");
      expect(g.secondaryHref, kind).not.toBe("/settings/billing");
    }
  });

  it("monthly_cap falls back to the AI status link without a duplicate", () => {
    runtime.mode = "sovereign";
    const g = guidanceFor("monthly_cap", {});
    expect(g.primaryHref).toBe("/settings/integrations#intelligence");
    expect(g.primaryLabel).toBe(en.grokErrors.monthlyCap.secondaryLabel);
    expect(g.secondaryHref).toBeUndefined();
  });

  it("a repointed primary always carries a status label, never billing copy", () => {
    runtime.mode = "sovereign";
    const statusLabels = [
      en.grokErrors.noKey.selfHosted.primaryLabel,
      en.grokErrors.planLocked.secondaryLabel,
      en.grokErrors.noKey.free.secondaryLabel,
      en.grokErrors.monthlyCap.secondaryLabel,
    ];
    for (const [kind, ctx] of [
      ["plan_locked", {}],
      ["plan_locked", { planId: "sovereign_full" }],
      ["no_key", {}],
      ["monthly_cap", {}],
    ] as const) {
      const g = guidanceFor(kind, ctx);
      expect(g.primaryHref, kind).toBe("/settings/integrations#intelligence");
      expect(statusLabels, kind).toContain(g.primaryLabel);
      expect(g.primaryLabel, kind).not.toBe(
        en.grokErrors.planLocked.primaryLabel,
      );
      expect(g.primaryLabel, kind).not.toBe(
        en.grokErrors.noKey.free.primaryLabel,
      );
    }
  });

  it("SaaS keeps billing links on monthly_cap and plan_locked", () => {
    runtime.mode = "saas";
    expect(guidanceFor("monthly_cap", { planId: "saas_pro" }).primaryHref).toBe(
      "/settings/billing",
    );
    expect(
      guidanceFor("plan_locked", { planId: "saas_free" }).primaryHref,
    ).toBe("/settings/billing");
  });
});

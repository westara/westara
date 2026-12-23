import { describe, expect, it } from "vitest";

import { OPS_NAV_PRIVATE_ITEMS } from "@/lib/ops/ops-nav-private-shared";
import {
  buildOpsNavAriaLabel,
  filterOpsNavByPermissions,
  isOpsNavItemActive,
  OPS_NAV_GROUP_LABELS,
  OPS_NAV_ITEMS,
  opsNavPathKey,
  resolveActiveOpsNavItem,
} from "@/lib/ops/ops-nav-shared";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";

/** Empty in the public build; its entries are checked in oss-overlay-seams.test.ts. */
const privateItems: readonly { id: string }[] = OPS_NAV_PRIVATE_ITEMS;
const PRIVATE_IDS = privateItems.map((item) => item.id);

describe("ops-nav-shared", () => {
  it("filters nav by permission", () => {
    const perms: OpsPermission[] = ["ops:access", "feedback:view"];
    const items = filterOpsNavByPermissions(perms);
    // Support tickets show the requester's name and e-mail, so they need the
    // support permission rather than the wider feedback one.
    expect(items.map((i) => i.id)).toEqual([
      "cockpit",
      "feedback",
      ...PRIVATE_IDS,
    ]);
  });

  it("shows the support queue to a role with support:view", () => {
    const perms: OpsPermission[] = ["ops:access", "support:view"];
    const items = filterOpsNavByPermissions(perms);
    expect(items.map((i) => i.id)).toContain("support");
  });

  it("marks cockpit exact (not nested routes)", () => {
    const cockpit = OPS_NAV_ITEMS.find((i) => i.id === "cockpit");
    const marketData = OPS_NAV_ITEMS.find((i) => i.id === "market-data");
    expect(cockpit).toBeDefined();
    expect(marketData).toBeDefined();
    if (!cockpit || !marketData) return;
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops" })).toBe(true);
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/market-data" })).toBe(
      false,
    );
    expect(
      isOpsNavItemActive(marketData, { pathname: "/ops/market-data" }),
    ).toBe(true);
  });

  it("separates grants (/ops/billing) from marketing GTM tabs", () => {
    const grants = OPS_NAV_ITEMS.find((i) => i.id === "billing");
    const live = OPS_NAV_ITEMS.find((i) => i.id === "live");
    const offers = OPS_NAV_ITEMS.find((i) => i.id === "offers");
    const campaigns = OPS_NAV_ITEMS.find((i) => i.id === "campaigns");
    const activation = OPS_NAV_ITEMS.find((i) => i.id === "activation");
    expect(grants && live && offers && campaigns && activation).toBeTruthy();
    if (!grants || !live || !offers || !campaigns || !activation) return;

    expect(grants.label).toBe("Grants");
    expect(
      isOpsNavItemActive(grants, { pathname: "/ops/billing", tab: null }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(grants, {
        pathname: "/ops/marketing",
        tab: "offers",
      }),
    ).toBe(false);

    expect(
      isOpsNavItemActive(live, {
        pathname: "/ops/marketing",
        tab: null,
      }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(live, {
        pathname: "/ops/marketing",
        tab: "live",
      }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(live, {
        pathname: "/ops/marketing",
        tab: "offers",
      }),
    ).toBe(false);

    expect(
      isOpsNavItemActive(offers, {
        pathname: "/ops/marketing",
        tab: "offers",
      }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(offers, {
        pathname: "/ops/marketing",
        tab: "catalog",
      }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(campaigns, {
        pathname: "/ops/marketing",
        tab: "campaigns",
      }),
    ).toBe(true);
    expect(
      isOpsNavItemActive(activation, {
        pathname: "/ops/marketing",
        tab: "activation",
      }),
    ).toBe(true);
  });

  it("activates Legal on /ops/legal", () => {
    const legal = OPS_NAV_ITEMS.find((i) => i.id === "legal");
    const cockpit = OPS_NAV_ITEMS.find((i) => i.id === "cockpit");
    expect(legal && cockpit).toBeTruthy();
    if (!legal || !cockpit) return;

    expect(isOpsNavItemActive(legal, { pathname: "/ops/legal" })).toBe(true);
    expect(isOpsNavItemActive(legal, { pathname: "/ops" })).toBe(false);
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/legal" })).toBe(false);
  });

  it("activates Market data, BTC, and Connect dedicated pages", () => {
    const marketData = OPS_NAV_ITEMS.find((i) => i.id === "market-data");
    const btc = OPS_NAV_ITEMS.find((i) => i.id === "btc");
    const connect = OPS_NAV_ITEMS.find((i) => i.id === "connect");
    const cockpit = OPS_NAV_ITEMS.find((i) => i.id === "cockpit");
    expect(marketData && btc && connect && cockpit).toBeTruthy();
    if (!marketData || !btc || !connect || !cockpit) return;

    expect(
      isOpsNavItemActive(marketData, { pathname: "/ops/market-data" }),
    ).toBe(true);
    expect(isOpsNavItemActive(btc, { pathname: "/ops/btc" })).toBe(true);
    expect(isOpsNavItemActive(connect, { pathname: "/ops/connect" })).toBe(
      true,
    );
    expect(isOpsNavItemActive(marketData, { pathname: "/ops" })).toBe(false);
    expect(isOpsNavItemActive(btc, { pathname: "/ops" })).toBe(false);
    expect(isOpsNavItemActive(connect, { pathname: "/ops" })).toBe(false);
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/market-data" })).toBe(
      false,
    );
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/btc" })).toBe(false);
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/connect" })).toBe(
      false,
    );
  });

  it("includes Marketing group items in job order", () => {
    const marketing = OPS_NAV_ITEMS.filter((i) => i.group === "marketing");
    expect(marketing.map((i) => i.id)).toEqual([
      "live",
      "offers",
      "campaigns",
      "activation",
      "notes",
      "funnel",
      "billing",
    ]);
    expect(marketing.find((i) => i.id === "live")?.href).toBe("/ops/marketing");
    expect(marketing.find((i) => i.id === "offers")?.href).toBe(
      "/ops/marketing?tab=offers",
    );
    expect(marketing.find((i) => i.id === "funnel")?.permission).toBe(
      "platform:health",
    );
    expect(
      filterOpsNavByPermissions(["ops:access", "platform:health"]).some(
        (item) => item.id === "funnel",
      ),
    ).toBe(true);
    expect(
      filterOpsNavByPermissions(["ops:access", "billing:comped"]).some(
        (item) => item.id === "funnel",
      ),
    ).toBe(false);
    expect(marketing.find((i) => i.id === "billing")?.label).toBe("Grants");
    expect(marketing.find((i) => i.id === "billing")?.href).toBe(
      "/ops/billing",
    );
  });

  it("Systems is the stack, Support is the care queues", () => {
    const monitor = OPS_NAV_ITEMS.filter((i) => i.group === "monitor");
    expect(monitor.map((i) => i.id)).toEqual([
      "cockpit",
      "auth",
      "market-data",
      "neon",
      "btc",
      "connect",
      "infra",
      "sentry",
      "ai",
    ]);
    expect(OPS_NAV_GROUP_LABELS.monitor).toBe("Systems");
    const support = OPS_NAV_ITEMS.filter((i) => i.group === "support");
    expect(support.map((i) => i.id)).toEqual([
      "tenants",
      "support",
      "feedback",
      "contracts",
    ]);
    expect(OPS_NAV_GROUP_LABELS.support).toBe("Support");
    expect(OPS_NAV_ITEMS.some((i) => (i.group as string) === "work")).toBe(
      false,
    );
    expect(OPS_NAV_ITEMS.find((i) => i.id === "billing")?.group).toBe(
      "marketing",
    );
  });

  it("activates Mail on /ops/mail", () => {
    const mail = OPS_NAV_ITEMS.find((i) => i.id === "mail");
    const cockpit = OPS_NAV_ITEMS.find((i) => i.id === "cockpit");
    expect(mail && cockpit).toBeTruthy();
    if (!mail || !cockpit) return;

    expect(isOpsNavItemActive(mail, { pathname: "/ops/mail" })).toBe(true);
    expect(isOpsNavItemActive(mail, { pathname: "/ops" })).toBe(false);
    expect(isOpsNavItemActive(cockpit, { pathname: "/ops/mail" })).toBe(false);
  });

  it("Admin is config + access only", () => {
    const admin = OPS_NAV_ITEMS.filter((i) => i.group === "admin");
    expect(admin.map((i) => i.id)).toEqual([
      "mail",
      "taxonomy",
      "import-brands",
      "logos",
      "audit",
      "staff",
      "demo",
      "legal",
      ...PRIVATE_IDS,
    ]);
    expect(admin.find((i) => i.id === "mail")?.href).toBe("/ops/mail");
    expect(admin.find((i) => i.id === "legal")?.href).toBe("/ops/legal");
  });

  it("opsNavPathKey strips query and hash", () => {
    expect(opsNavPathKey("/ops/marketing?tab=campaigns")).toBe(
      "/ops/marketing",
    );
    expect(opsNavPathKey("/ops#jobs")).toBe("/ops");
  });

  it("buildOpsNavAriaLabel includes signal when present", () => {
    expect(buildOpsNavAriaLabel({ label: "Feedback" })).toBe("Feedback");
    expect(
      buildOpsNavAriaLabel({ label: "Feedback" }, { label: "3 open" }),
    ).toBe("Feedback — 3 open");
  });

  it("resolveActiveOpsNavItem returns current section", () => {
    const items = filterOpsNavByPermissions([
      "ops:access",
      "tenant:search",
      "feedback:view",
    ]);
    expect(
      resolveActiveOpsNavItem(items, { pathname: "/ops/search" })?.id,
    ).toBe("tenants");
    expect(resolveActiveOpsNavItem(items, { pathname: "/ops" })?.id).toBe(
      "cockpit",
    );
  });
});

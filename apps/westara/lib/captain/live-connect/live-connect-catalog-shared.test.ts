import { describe, expect, it } from "vitest";

import { AGGREGATION_PROVIDER_IDS } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  emptyLiveConnectConnectorsPolicy,
  isLiveConnectProviderId,
  LIVE_CONNECT_CATALOG,
  LIVE_CONNECT_PROVIDER_IDS,
  labelLiveConnectOpsState,
  liveConnectCatalogForFamily,
  liveConnectOpsState,
  resolveLiveConnectKnob,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";

describe("live-connect catalog", () => {
  it("keeps eToro and WealthAPI off the AIS adapter id list", () => {
    expect(LIVE_CONNECT_PROVIDER_IDS).toContain("etoro");
    expect(LIVE_CONNECT_PROVIDER_IDS).toContain("wealthapi");
    expect(LIVE_CONNECT_PROVIDER_IDS).toContain("ibkr");
    expect(LIVE_CONNECT_PROVIDER_IDS).toContain("finapi");
    expect(LIVE_CONNECT_PROVIDER_IDS).toContain("banksapi");
    expect(
      (AGGREGATION_PROVIDER_IDS as readonly string[]).includes("etoro"),
    ).toBe(false);
    expect(
      (AGGREGATION_PROVIDER_IDS as readonly string[]).includes("wealthapi"),
    ).toBe(false);
    expect(
      (AGGREGATION_PROVIDER_IDS as readonly string[]).includes("ibkr"),
    ).toBe(false);
    expect(isLiveConnectProviderId("etoro")).toBe(true);
    expect(isLiveConnectProviderId("wealthapi")).toBe(true);
    expect(isLiveConnectProviderId("tink")).toBe(false);
  });

  it("keeps BANKSapi opt-in (Ops or BANKSAPI_ENABLED)", () => {
    const banksapi = LIVE_CONNECT_CATALOG.find((row) => row.id === "banksapi");
    expect(banksapi?.family).toBe("ais");
    expect(banksapi?.clientRegistered).toBe(true);
    expect(banksapi?.envOptIn).toBe(true);
    expect(banksapi?.defaultOnWhenReady).toBe(false);
    expect(liveConnectCatalogForFamily("ais").map((row) => row.id)).toEqual([
      "finapi",
      "banksapi",
    ]);
    expect(liveConnectCatalogForFamily("broker").map((row) => row.id)).toEqual([
      "etoro",
      "wealthapi",
      "ibkr",
    ]);
  });

  it("keeps WealthAPI opt-in (Ops or WEALTHAPI_ENABLED)", () => {
    const wealthapi = LIVE_CONNECT_CATALOG.find(
      (row) => row.id === "wealthapi",
    );
    expect(wealthapi?.family).toBe("broker");
    expect(wealthapi?.clientRegistered).toBe(true);
    expect(wealthapi?.envOptIn).toBe(true);
    expect(wealthapi?.defaultOnWhenReady).toBe(false);
    expect(wealthapi?.envEnabledKey).toBe("WEALTHAPI_ENABLED");
  });

  it("fills empty Ops knobs for every catalog id", () => {
    const empty = emptyLiveConnectConnectorsPolicy();
    expect(empty.finapi).toEqual({ newConnects: null, sync: null });
    expect(empty.banksapi).toEqual({ newConnects: null, sync: null });
    expect(empty.etoro).toEqual({ newConnects: null, sync: null });
    expect(empty.wealthapi).toEqual({ newConnects: null, sync: null });
    expect(empty.ibkr).toEqual({ newConnects: null, sync: null });
  });
});

describe("liveConnectOpsState", () => {
  it("labels the operator states", () => {
    expect(
      liveConnectOpsState({
        clientRegistered: false,
        ready: false,
        newConnects: true,
        sync: true,
      }),
    ).toBe("not_registered");
    expect(
      liveConnectOpsState({
        clientRegistered: true,
        ready: false,
        newConnects: true,
        sync: true,
      }),
    ).toBe("secrets_missing");
    expect(
      liveConnectOpsState({
        clientRegistered: true,
        ready: true,
        newConnects: false,
        sync: false,
      }),
    ).toBe("off");
    expect(
      liveConnectOpsState({
        clientRegistered: true,
        ready: true,
        newConnects: false,
        sync: true,
      }),
    ).toBe("connects_off_sync_on");
    expect(
      liveConnectOpsState({
        clientRegistered: true,
        ready: true,
        newConnects: true,
        sync: false,
      }),
    ).toBe("connects_on_sync_off");
    expect(
      liveConnectOpsState({
        clientRegistered: true,
        ready: true,
        newConnects: true,
        sync: true,
      }),
    ).toBe("live");
    expect(labelLiveConnectOpsState("not_registered")).toBe("Not registered");
    expect(labelLiveConnectOpsState("connects_off_sync_on")).toBe(
      "Connects off · sync on",
    );
  });
});

describe("resolveLiveConnectKnob", () => {
  const ais = {
    ready: true,
    defaultOnWhenReady: true,
    envOptIn: false,
  };
  const etoro = {
    ready: true,
    defaultOnWhenReady: false,
    envOptIn: true,
  };

  it("env false hard-kills AIS even when Ops is on", () => {
    expect(
      resolveLiveConnectKnob({
        ...ais,
        envRaw: "false",
        dbValue: true,
      }),
    ).toBe(false);
  });

  it("defaults AIS on when secrets are ready and Ops is unset", () => {
    expect(
      resolveLiveConnectKnob({
        ...ais,
        envRaw: undefined,
        dbValue: null,
      }),
    ).toBe(true);
  });

  it("lets Ops pause AIS without removing secrets", () => {
    expect(
      resolveLiveConnectKnob({
        ...ais,
        envRaw: undefined,
        dbValue: false,
      }),
    ).toBe(false);
  });

  it("stays off when the adapter is not ready", () => {
    expect(
      resolveLiveConnectKnob({
        ...ais,
        ready: false,
        envRaw: "true",
        dbValue: true,
      }),
    ).toBe(false);
  });

  it("keeps WealthAPI opt-in unless Ops or env true", () => {
    const wealthapi = {
      ready: true,
      defaultOnWhenReady: false,
      envOptIn: true,
    };
    expect(
      resolveLiveConnectKnob({
        ...wealthapi,
        envRaw: undefined,
        dbValue: null,
      }),
    ).toBe(false);
    expect(
      resolveLiveConnectKnob({
        ...wealthapi,
        envRaw: "true",
        dbValue: null,
      }),
    ).toBe(true);
    expect(
      resolveLiveConnectKnob({
        ...wealthapi,
        envRaw: undefined,
        dbValue: true,
      }),
    ).toBe(true);
    expect(
      resolveLiveConnectKnob({
        ...wealthapi,
        envRaw: "false",
        dbValue: true,
      }),
    ).toBe(false);
  });

  it("keeps eToro opt-in unless Ops or env true", () => {
    expect(
      resolveLiveConnectKnob({
        ...etoro,
        envRaw: undefined,
        dbValue: null,
      }),
    ).toBe(false);
    expect(
      resolveLiveConnectKnob({
        ...etoro,
        envRaw: "true",
        dbValue: null,
      }),
    ).toBe(true);
    expect(
      resolveLiveConnectKnob({
        ...etoro,
        envRaw: undefined,
        dbValue: true,
      }),
    ).toBe(true);
    expect(
      resolveLiveConnectKnob({
        ...etoro,
        envRaw: "false",
        dbValue: true,
      }),
    ).toBe(false);
  });
});

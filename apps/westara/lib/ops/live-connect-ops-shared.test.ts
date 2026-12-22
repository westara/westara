import { describe, expect, it } from "vitest";

import {
  buildOpsLiveConnectEffectiveRow,
  formatOpsLiveConnectChip,
  opsLiveConnectChipWarn,
  opsLiveConnectHref,
} from "@/lib/ops/live-connect-ops-shared";

describe("buildOpsLiveConnectEffectiveRow", () => {
  it("keeps BANKSapi opt-in until knobs are on", () => {
    const off = buildOpsLiveConnectEffectiveRow({
      id: "banksapi",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: null, sync: null },
      newConnects: false,
      sync: false,
    });
    expect(off.clientRegistered).toBe(true);
    expect(off.state).toBe("off");
    expect(off.family).toBe("ais");
    const live = buildOpsLiveConnectEffectiveRow({
      id: "banksapi",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: true, sync: true },
      newConnects: true,
      sync: true,
    });
    expect(live.state).toBe("live");
  });

  it("labels finAPI live", () => {
    const row = buildOpsLiveConnectEffectiveRow({
      id: "finapi",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: null, sync: null },
      newConnects: true,
      sync: true,
    });
    expect(row.state).toBe("live");
    expect(row.label).toBe("finAPI");
  });

  it("does not treat eToro as AIS", () => {
    const row = buildOpsLiveConnectEffectiveRow({
      id: "etoro",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: true, sync: false },
      newConnects: true,
      sync: false,
    });
    expect(row.family).toBe("broker");
    expect(row.state).toBe("connects_on_sync_off");
  });
});

describe("Cockpit connector chips", () => {
  it("keeps brokers off the Banks tab", () => {
    expect(opsLiveConnectHref("ais")).toBe("/ops/connect");
    expect(opsLiveConnectHref("broker")).toBe("/ops/connect?tab=brokers");
  });

  it("uses short chips and only warns on missing secrets", () => {
    const live = buildOpsLiveConnectEffectiveRow({
      id: "finapi",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: null, sync: null },
      newConnects: true,
      sync: true,
    });
    const paused = buildOpsLiveConnectEffectiveRow({
      id: "finapi",
      secretsPresent: true,
      envHardOff: false,
      db: { newConnects: false, sync: true },
      newConnects: false,
      sync: true,
    });
    const dark = buildOpsLiveConnectEffectiveRow({
      id: "banksapi",
      secretsPresent: false,
      envHardOff: false,
      db: { newConnects: null, sync: null },
      newConnects: false,
      sync: false,
    });
    const missing = buildOpsLiveConnectEffectiveRow({
      id: "etoro",
      secretsPresent: false,
      envHardOff: false,
      db: { newConnects: true, sync: true },
      newConnects: false,
      sync: false,
    });
    const finapiMissing = buildOpsLiveConnectEffectiveRow({
      id: "finapi",
      secretsPresent: false,
      envHardOff: false,
      db: { newConnects: null, sync: null },
      newConnects: false,
      sync: false,
    });
    expect(formatOpsLiveConnectChip(live)).toBe("finAPI · Live");
    expect(formatOpsLiveConnectChip(paused)).toBe("finAPI · Sync only");
    expect(formatOpsLiveConnectChip(dark)).toBe("BANKSapi · Secrets missing");
    expect(formatOpsLiveConnectChip(missing)).toBe("eToro · Secrets missing");
    expect(opsLiveConnectChipWarn(live)).toBe(false);
    expect(opsLiveConnectChipWarn(paused)).toBe(false);
    expect(opsLiveConnectChipWarn(dark)).toBe(false);
    expect(opsLiveConnectChipWarn(missing)).toBe(false);
    expect(opsLiveConnectChipWarn(finapiMissing)).toBe(true);
  });
});

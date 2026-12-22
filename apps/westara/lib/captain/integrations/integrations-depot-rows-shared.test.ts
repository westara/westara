import { describe, expect, it } from "vitest";

import {
  buildIntegrationsDepotRows,
  integrationsDepotRowKey,
} from "@/lib/captain/integrations/integrations-depot-rows-shared";

const labels = {
  etoroTitle: "eToro",
  etoroStatus: "Connected",
  wealthapiFallback: "Broker",
  wealthapiStatus: "Connected",
  ibkrTitle: "Interactive Brokers",
  ibkrStatus: "Connected",
};

describe("buildIntegrationsDepotRows", () => {
  it("emits one row per live connection, not one per rail", () => {
    const rows = buildIntegrationsDepotRows({
      etoro: {
        liveCount: 2,
        connections: [
          { accountId: "e1", status: "active" },
          { accountId: "e2", status: "error" },
          { accountId: "e3", status: "disconnected" },
        ],
      },
      wealthapi: {
        liveCount: 2,
        connections: [
          { accountId: "w1", status: "active", brandLabel: "Trade Republic" },
          { accountId: "w2", status: "active", brandLabel: "Scalable" },
        ],
      },
      ibkr: {
        liveCount: 1,
        connections: [{ accountId: "i1", status: "active" }],
      },
      labels,
    });
    expect(rows.map(integrationsDepotRowKey)).toEqual([
      "etoro:e1",
      "etoro:e2",
      "wealthapi:w1",
      "wealthapi:w2",
      "ibkr:i1",
    ]);
    expect(rows.map((row) => row.title)).toEqual([
      "eToro",
      "eToro",
      "Trade Republic",
      "Scalable",
      "Interactive Brokers",
    ]);
  });

  it("omits idle rails and connections without an account id", () => {
    expect(
      buildIntegrationsDepotRows({
        etoro: { liveCount: 0, connections: [] },
        wealthapi: {
          liveCount: 1,
          connections: [{ status: "active", brandLabel: "Trade Republic" }],
        },
        ibkr: {
          liveCount: 1,
          connections: [{ accountId: "  ", status: "active" }],
        },
        labels,
      }),
    ).toEqual([]);
  });
});

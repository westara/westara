import { describe, expect, it } from "vitest";

import {
  parseXbtIndexerProbe,
  xbtIndexerHopLine,
  xbtIndexerProbeSummary,
} from "@/lib/ops/ops-xbt-indexer-probe-shared";

describe("parseXbtIndexerProbe", () => {
  it("keeps a host that answered an address lookup", () => {
    const probe = parseXbtIndexerProbe({
      ok: true,
      answeringHost: "mempool.guide",
      hops: [
        {
          host: "xbt.westara.io",
          outcome: "tip_only",
          latencyMs: null,
          tipHeight: 983757,
          httpStatus: null,
        },
        {
          host: "mempool.guide",
          outcome: "answered",
          latencyMs: 126,
          tipHeight: 983757,
          httpStatus: 200,
        },
      ],
      generatedAt: "2026-11-27T06:00:00.000Z",
    });
    expect(probe?.ok).toBe(true);
    expect(probe?.answeringHost).toBe("mempool.guide");
    const first = probe?.hops[0];
    expect(first).toBeDefined();
    if (!probe || !first) return;
    expect(xbtIndexerHopLine(first, "en")).toMatch(/skipped/);
    expect(xbtIndexerProbeSummary(probe, "en")).toMatch(/mempool\.guide/);
    expect(xbtIndexerProbeSummary(probe, "de")).toMatch(/Adressabfrage/);
  });

  it("does not call a tip-only walk a success", () => {
    const probe = parseXbtIndexerProbe({
      ok: true,
      answeringHost: null,
      hops: [
        {
          host: "xbt.westara.io",
          outcome: "tip_only",
          latencyMs: null,
          tipHeight: 1,
          httpStatus: null,
        },
      ],
      generatedAt: "2026-11-27T06:00:00.000Z",
    });
    expect(probe?.ok).toBe(false);
    if (!probe) return;
    expect(xbtIndexerProbeSummary(probe, "en")).toMatch(/block height alone/);
  });

  it("drops a hop that names a path or a balance", () => {
    expect(
      parseXbtIndexerProbe({
        ok: true,
        answeringHost: "mempool.guide",
        hops: [
          {
            host: "https://evil.example/address/bc1qsecret",
            outcome: "answered",
            latencyMs: 1,
            tipHeight: 1,
            httpStatus: 200,
          },
        ],
        generatedAt: "2026-11-27T06:00:00.000Z",
      }),
    ).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { LIVE_CONNECT_PROVIDER_IDS } from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { platformRuntimeConnectorsPatchSchema } from "@/lib/ops/platform-runtime-settings-patch-schema";

describe("platformRuntimeConnectorsPatchSchema", () => {
  it("keeps an Ops off for every live-connect provider", () => {
    const connectors = Object.fromEntries(
      LIVE_CONNECT_PROVIDER_IDS.map((id) => [
        id,
        { newConnects: false, sync: false },
      ]),
    );
    const parsed = platformRuntimeConnectorsPatchSchema.parse(connectors);
    for (const id of LIVE_CONNECT_PROVIDER_IDS) {
      expect(parsed[id]).toEqual({ newConnects: false, sync: false });
    }
  });
});

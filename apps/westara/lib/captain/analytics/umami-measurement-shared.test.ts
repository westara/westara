import { describe, expect, it } from "vitest";

import { umamiMeasurementAllowed } from "@/lib/captain/analytics/umami-measurement-shared";

describe("umamiMeasurementAllowed", () => {
  it("allows measurement when no privacy signal is set", () => {
    expect(
      umamiMeasurementAllowed({
        globalPrivacyControl: false,
        doNotTrack: null,
        optOutMarker: null,
      }),
    ).toBe(true);
  });

  it("stays off for GPC, Do Not Track, and the opt-out marker", () => {
    expect(
      umamiMeasurementAllowed({
        globalPrivacyControl: true,
        doNotTrack: null,
        optOutMarker: null,
      }),
    ).toBe(false);
    expect(
      umamiMeasurementAllowed({
        globalPrivacyControl: false,
        doNotTrack: "1",
        optOutMarker: null,
      }),
    ).toBe(false);
    expect(
      umamiMeasurementAllowed({
        globalPrivacyControl: false,
        doNotTrack: null,
        optOutMarker: "1",
      }),
    ).toBe(false);
  });
});

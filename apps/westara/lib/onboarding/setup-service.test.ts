import { describe, expect, it } from "vitest";

import { DEPLOYMENT_MODES } from "@/lib/deployment/mode-shared";
import { getSetupStatus } from "@/lib/onboarding/setup-service";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("getSetupStatus", () => {
  it("reports deployment mode and setup flags", async () => {
    const status = await getSetupStatus();

    expect(DEPLOYMENT_MODES).toContain(status.mode);
    expect(typeof status.needsSetup).toBe("boolean");
    expect(typeof status.registrationEnabled).toBe("boolean");
  });
});

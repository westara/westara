import "server-only";

import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { isCalmOnboardingEnabled } from "@/lib/onboarding/calm-onboarding-switch";

/** The dashboard may offer the assistant picked on the first screens. */
export async function offersCalmAssistantCard(): Promise<boolean> {
  if (!(await isCalmOnboardingEnabled())) return false;
  // One card less is fine; a dashboard that fails for it is not.
  return isMcpConnectorEnabled().catch(() => false);
}

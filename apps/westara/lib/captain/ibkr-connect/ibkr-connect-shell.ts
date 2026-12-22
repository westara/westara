import "server-only";

import { isIbkrConnectNewConnectsEnabled } from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * Shell chrome flag: IBKR Flex new connects effectively on (Ops switch,
 * IBKR_CONNECT_ENABLED, secrets ready). Fail closed so copy never
 * overpromises IBKR on a policy read error.
 */
export async function resolveIbkrConnectOfferedForShell(): Promise<boolean> {
  try {
    return await withPlatformPolicy(() => isIbkrConnectNewConnectsEnabled());
  } catch (error) {
    console.error("[captain-layout] ibkr connect policy", error);
    return false;
  }
}

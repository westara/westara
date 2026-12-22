import "server-only";

import {
  emptyLiveConnectConnectorsPolicy,
  LIVE_CONNECT_CATALOG,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { liveConnectSecretsPresent } from "@/lib/captain/live-connect/live-connect-ready";
import {
  buildOpsLiveConnectEffectiveRow,
  type OpsLiveConnectEffective,
} from "@/lib/ops/live-connect-ops-shared";
import {
  policyLiveConnectEnvHardOff,
  policyLiveConnectNewConnects,
  policyLiveConnectSync,
} from "@/lib/ops/platform-policy";
import { peekPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings";

export function effectiveLiveConnectSnapshot(): OpsLiveConnectEffective[] {
  const db =
    peekPlatformRuntimeSettings()?.connectors ??
    emptyLiveConnectConnectorsPolicy();
  return LIVE_CONNECT_CATALOG.map((entry) =>
    buildOpsLiveConnectEffectiveRow({
      id: entry.id,
      secretsPresent: liveConnectSecretsPresent(entry.id),
      envHardOff: policyLiveConnectEnvHardOff(entry.id),
      db: db[entry.id],
      newConnects: policyLiveConnectNewConnects(entry.id),
      sync: policyLiveConnectSync(entry.id),
    }),
  );
}

import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";

import { finapiAccessHostIsSandbox } from "@/lib/captain/account-aggregation/finapi-env-shared";
import { liveConnectSecretsPresent } from "@/lib/captain/live-connect/live-connect-ready";
import {
  COPY_LINT_SURFACES,
  lintMarketingCopy,
} from "@/lib/ops/marketing-copy-lint-shared";
import {
  policyBtcpayEnabled,
  policyLiveConnectNewConnects,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const surfaceIds = COPY_LINT_SURFACES.map((s) => s.id) as [
  (typeof COPY_LINT_SURFACES)[number]["id"],
  ...(typeof COPY_LINT_SURFACES)[number]["id"][],
];

const copyLintBodySchema = z.object({
  text: z.string().max(10_000),
  surface: z.enum(surfaceIds).default("social_post"),
});

/**
 * Read-only canonical copy kill-test against live launch gates.
 * Draft text is evaluated in memory only — never stored or logged.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("billing:comped", { requestId });
  if (userId instanceof Response) return userId;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = copyLintBodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid copy lint payload" },
      { status: 400 },
    );
  }

  await ensurePlatformRuntimeSettingsLoaded().catch(() => null);
  const liveBankSyncPublic =
    liveConnectSecretsPresent("finapi") &&
    policyLiveConnectNewConnects("finapi") &&
    !finapiAccessHostIsSandbox();
  const btcPayPublic = policyBtcpayEnabled();

  const result = lintMarketingCopy(parsed.data.text, {
    surface: parsed.data.surface,
    liveBankSyncPublic,
    btcPayPublic,
  });

  return Response.json({
    result,
    gates: { liveBankSyncPublic, btcPayPublic },
  });
}

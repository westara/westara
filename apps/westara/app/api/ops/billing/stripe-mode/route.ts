import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  getStripeMode,
  readStripeAccountMode,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode";
import { STRIPE_MODE_ENV } from "@/lib/billing/stripe-mode-shared";
import {
  ensurePlatformRuntimeSettingsLoaded,
  setStripeAccountMode,
} from "@/lib/ops/platform-runtime-settings";
import {
  requireOpsApiAccess,
  requireSuperAdminApiAccess,
} from "@/lib/ops/saas-ops-guard";

const bodySchema = z.object({
  mode: z.enum(["live", "sandbox"]),
  confirm: z.enum(["LIVE", "SANDBOX"]),
});

function confirmFor(mode: "live" | "sandbox"): "LIVE" | "SANDBOX" {
  return mode === "live" ? "LIVE" : "SANDBOX";
}

function stripeModeStatus(input: {
  mode: "live" | "sandbox" | null;
  secretReady: boolean;
  publishableReady: boolean;
  webhookReady: boolean;
}) {
  const names = input.mode ? STRIPE_MODE_ENV[input.mode] : null;
  return {
    mode: input.mode,
    configured: input.mode != null,
    secretReady: input.secretReady,
    publishableReady: input.publishableReady,
    webhookReady: input.webhookReady,
    secretEnv: names?.secretKey ?? null,
    publishableEnv: names?.publishableKey ?? null,
    webhookEnv: names?.webhookSecret ?? null,
  };
}

/** Mode badge for every ops page. No key material. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("ops:access", { requestId });
  if (userId instanceof Response) return userId;

  await ensurePlatformRuntimeSettingsLoaded();
  let mode: "live" | "sandbox";
  try {
    mode = readStripeAccountMode();
  } catch (error) {
    if (!(error instanceof StripeModeNotConfiguredError)) throw error;
    return Response.json(
      stripeModeStatus({
        mode: null,
        secretReady: false,
        publishableReady: false,
        webhookReady: false,
      }),
    );
  }
  let secretReady = false;
  let publishableReady = false;
  let webhookReady = false;
  try {
    const config = getStripeMode(mode);
    secretReady = true;
    publishableReady = Boolean(config.publishableKey);
    webhookReady = Boolean(config.webhookSecret);
  } catch (error) {
    if (
      !(error instanceof StripeModeConfigError) &&
      !(error instanceof StripeModeNotConfiguredError)
    ) {
      throw error;
    }
  }

  return Response.json(
    stripeModeStatus({
      mode,
      secretReady,
      publishableReady,
      webhookReady,
    }),
  );
}

/** Super-admin flip. Typed confirmation must match the target mode. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireSuperAdminApiAccess({ requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return Response.json(
      { error: "Choose live or sandbox and type LIVE or SANDBOX to confirm." },
      { status: 400 },
    );
  }

  if (body.confirm !== confirmFor(body.mode)) {
    return Response.json(
      { error: `Type ${confirmFor(body.mode)} to switch.` },
      { status: 400 },
    );
  }

  await ensurePlatformRuntimeSettingsLoaded();
  const result = await setStripeAccountMode(body.mode, userId);
  if (result.from === result.to) {
    return Response.json({ mode: result.to, unchanged: true });
  }

  return Response.json({ mode: result.to, unchanged: false });
}

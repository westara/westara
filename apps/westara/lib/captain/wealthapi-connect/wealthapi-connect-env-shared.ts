/** Pure WealthAPI env parse — never logs secrets. */

import { z } from "zod";

export const WEALTHAPI_DEFAULT_API_BASE = "https://sandbox.wealthapi.eu/api";
export const WEALTHAPI_PROD_API_BASE = "https://wealthapi.eu/api";
export const WEALTHAPI_MULTIBANKING_PROVIDER = "WEALTH_API" as const;
export const WEALTHAPI_AIS_PROVIDER = "FIN_API" as const;

const wealthapiEnvSchema = z.object({
  clientId: z.string().trim().min(1),
  clientSecret: z.string().trim().min(1),
  apiBase: z.string().url(),
  mandatorPublicId: z.string().trim().min(1).optional(),
});

export type WealthapiEnv = z.infer<typeof wealthapiEnvSchema>;

export function joinWealthapiUrl(apiBase: string, path: string): URL {
  const root = `${apiBase.replace(/\/$/, "")}/`;
  return new URL(path.replace(/^\//, ""), root);
}

export function parseWealthapiEnv(input: {
  clientId?: string | null;
  clientSecret?: string | null;
  apiBase?: string | null;
  mandatorPublicId?: string | null;
}): WealthapiEnv | null {
  const clientId = input.clientId?.trim() ?? "";
  const clientSecret = input.clientSecret?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  const apiBase = (input.apiBase?.trim() || WEALTHAPI_DEFAULT_API_BASE).replace(
    /\/$/,
    "",
  );
  const mandatorPublicId = input.mandatorPublicId?.trim() || undefined;
  const parsed = wealthapiEnvSchema.safeParse({
    clientId,
    clientSecret,
    apiBase,
    mandatorPublicId,
  });
  return parsed.success ? parsed.data : null;
}

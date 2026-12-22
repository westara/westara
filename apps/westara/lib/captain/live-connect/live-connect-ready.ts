import "server-only";

import { parseBanksapiEnv } from "@/lib/captain/account-aggregation/banksapi-env-shared";
import { parseFinapiEnv } from "@/lib/captain/account-aggregation/finapi-env-shared";
import {
  type LiveConnectProviderId,
  liveConnectCatalogEntry,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { parseWealthapiEnv } from "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared";
import { integrationSecretsEncryptionEnabled } from "@/lib/crypto/integration-secrets";

/** Platform secrets / encrypt root — never the captain's eToro keys. */
export function liveConnectSecretsPresent(id: LiveConnectProviderId): boolean {
  if (id === "finapi") {
    return Boolean(
      parseFinapiEnv({
        clientId: process.env.FINAPI_CLIENT_ID,
        clientSecret: process.env.FINAPI_CLIENT_SECRET,
        baseUrl: process.env.FINAPI_BASE_URL,
        webformBaseUrl: process.env.FINAPI_WEBFORM_BASE_URL,
      }),
    );
  }
  if (id === "banksapi") {
    return Boolean(
      parseBanksapiEnv({
        clientId: process.env.BANKSAPI_CLIENT_ID,
        clientSecret: process.env.BANKSAPI_CLIENT_SECRET,
        tenant: process.env.BANKSAPI_TENANT,
        baseUrl: process.env.BANKSAPI_BASE_URL,
        apiKey: process.env.BANKSAPI_API_KEY,
      }),
    );
  }
  if (id === "etoro") {
    return integrationSecretsEncryptionEnabled();
  }
  if (id === "ibkr") {
    return integrationSecretsEncryptionEnabled();
  }
  if (id === "wealthapi") {
    return (
      Boolean(
        parseWealthapiEnv({
          clientId: process.env.WEALTHAPI_CLIENT_ID,
          clientSecret: process.env.WEALTHAPI_CLIENT_SECRET,
          apiBase: process.env.WEALTHAPI_API_BASE,
        }),
      ) && integrationSecretsEncryptionEnabled()
    );
  }
  return false;
}

export function liveConnectReady(id: LiveConnectProviderId): boolean {
  const entry = liveConnectCatalogEntry(id);
  return entry.clientRegistered && liveConnectSecretsPresent(id);
}

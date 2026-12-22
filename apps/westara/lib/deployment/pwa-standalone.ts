/**
 * Server read of installed-PWA context for cutover + signed-out routing.
 */
import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  buildCaptainPwaLoginHref,
  CAPTAIN_PWA_SOURCE_QUERY_PARAM,
  CAPTAIN_PWA_SOURCE_REQUEST_HEADER,
  isCaptainStandaloneRequest,
  signedOutPathForStandalonePwa,
} from "@/lib/captain/core/pwa-display-shared";

export async function isStandalonePwaRequest(options?: {
  sourceQuery?: string | null;
  callbackUrl?: string | null;
}): Promise<boolean> {
  let sourceFromRequest: string | undefined;
  let displayModeHeader: string | undefined;
  try {
    const headerStore = await headers();
    sourceFromRequest =
      headerStore.get(CAPTAIN_PWA_SOURCE_REQUEST_HEADER) ?? undefined;
    displayModeHeader =
      headerStore.get("sec-ch-display-mode") ??
      headerStore.get("display-mode") ??
      undefined;
  } catch {
    /* headers() unavailable outside a request */
  }

  return isCaptainStandaloneRequest({
    sourceQuery: options?.sourceQuery ?? sourceFromRequest,
    callbackUrl: options?.callbackUrl,
    displayModeHeader,
  });
}

/**
 * Installed PWA + signed-out public marketing path → product login.
 * No-op in a regular browser tab so www cutover can still run.
 */
export async function redirectStandalonePwaSignedOutToLogin(
  path: string,
  options?: { sourceQuery?: string | null; callbackUrl?: string | null },
): Promise<void> {
  if (!(await isStandalonePwaRequest(options))) return;

  if (path === "/help") {
    redirect(buildCaptainPwaLoginHref(options?.callbackUrl ?? "/help"));
  }

  const login = signedOutPathForStandalonePwa(path);
  if (login) redirect(login);
}

export function standaloneSignalFromSearch(
  search: string | null | undefined,
): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(
      search.startsWith("?") ? search.slice(1) : search,
    );
    return params.get(CAPTAIN_PWA_SOURCE_QUERY_PARAM);
  } catch {
    return null;
  }
}

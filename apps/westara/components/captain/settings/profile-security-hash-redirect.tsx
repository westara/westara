"use client";

import { useEffect } from "react";

/** Old Profile anchors that now live on Security. */
const SECURITY_HASHES = new Set([
  "active-sessions",
  "profile-two-factor",
  "profile-password",
  "security-sign-in",
]);

/**
 * Bookmarks and mail still use /settings/profile#active-sessions.
 * The hash never reaches the server, so the profile page sends it on.
 */
export function ProfileSecurityHashRedirect() {
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!SECURITY_HASHES.has(hash)) return;
    const params = new URLSearchParams(window.location.search);
    const next = new URLSearchParams();
    if (params.get("password") === "1") next.set("password", "1");
    const query = next.toString();
    window.location.replace(
      `/settings/security${query ? `?${query}` : ""}#${hash}`,
    );
  }, []);

  return null;
}

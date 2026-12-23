/** Public AGPL-3.0 Corresponding Source repository (AGPL-3.0 § 13). */
export const WESTARA_SOURCE_CODE_URL = "https://github.com/westara/westara";

/** Parse boolean-ish env flag for NEXT_PUBLIC_OSS_SOURCE_LINK (default OFF). */
export function parseOssSourceLinkEnabled(
  raw: string | null | undefined,
): boolean {
  if (raw == null) return false;
  const value = raw.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

/**
 * Pre-link gate (L-314 / L-314a): keeps the AGPL-3.0 § 13 source link dark
 * until westara/westara is cleanly re-exported. Default OFF; set
 * NEXT_PUBLIC_OSS_SOURCE_LINK=true to enable across app.westara.io and
 * westara.io.
 */
export function isOssSourceLinkEnabled(): boolean {
  return parseOssSourceLinkEnabled(process.env.NEXT_PUBLIC_OSS_SOURCE_LINK);
}

/**
 * Public source repository URL when NEXT_PUBLIC_OSS_SOURCE_LINK is enabled,
 * or empty string when unset or falsy.
 */
export function getOssSourceCodeUrl(): string {
  return isOssSourceLinkEnabled() ? WESTARA_SOURCE_CODE_URL : "";
}

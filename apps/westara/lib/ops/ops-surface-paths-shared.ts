function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Ops console paths — pages, login, MFA, and API (for robots / headers / proxy). */
export function isOpsSurfacePath(path: string): boolean {
  return matchesPrefix(path, "/ops") || matchesPrefix(path, "/api/ops");
}

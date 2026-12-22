/** Client-safe staff role types and env parsing. */

export const STAFF_ROLES = [
  "support",
  "billing",
  "platform",
  "super_admin",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}

export function parseAdminUserIds(raw: string | null | undefined): Set<string> {
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** Legacy env list — treated as super_admin during transition. */
export function getLegacyAdminUserIds(): Set<string> {
  if (typeof process === "undefined") return new Set();
  return parseAdminUserIds(process.env.ADMIN_USER_IDS);
}

export function hasSuperAdminRole(roles: Iterable<StaffRole>): boolean {
  for (const role of roles) {
    if (role === "super_admin") return true;
  }
  return false;
}

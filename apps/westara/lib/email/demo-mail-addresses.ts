import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

/** Split a recipient list without breaking a quoted display name. */
export function splitAddressList(value: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of value) {
    if (char === '"') {
      quoted = !quoted;
      current += char;
      continue;
    }
    if (char === "," && !quoted) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

/** Bare address from `Name <a@b>`, `"Last, First" <a@b>`, or `a@b`. */
export function extractEmailAddress(value: string): string {
  const trimmed = value.trim();
  const wrapped = trimmed.match(/<([^<>]+)>\s*$/);
  const address = (wrapped?.[1] ?? trimmed).trim().replace(/^mailto:/i, "");
  return address.toLowerCase();
}

export function emailAddressesIn(
  value: string | string[] | null | undefined,
): string[] {
  if (value == null) return [];
  const list = Array.isArray(value) ? value : splitAddressList(value);
  return list
    .map((item) => extractEmailAddress(item))
    .filter((item) => item.length > 0);
}

export function addressesIncludeDemo(
  value: string | string[] | null | undefined,
): boolean {
  return emailAddressesIn(value).some((address) => isDemoTenantEmail(address));
}

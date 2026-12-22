/** Parse comma-separated IPv4 entries (single IP or CIDR, e.g. `203.0.113.7/32`). */
export function parseOpsIpAllowlist(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => Number.parseInt(part, 10));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

function ipv4ToInt(nums: [number, number, number, number]): number {
  return ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0;
}

function ipv4MatchesCidr(ip: string, cidr: string): boolean {
  const [range, bitsRaw] = cidr.split("/");
  const bits = bitsRaw ? Number.parseInt(bitsRaw, 10) : 32;
  if (Number.isNaN(bits) || bits < 0 || bits > 32) return false;

  const ipParts = parseIpv4(ip);
  const rangeParts = parseIpv4(range);
  if (!ipParts || !rangeParts) return false;

  if (bits === 0) return true;
  const mask = (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ipParts) & mask) === (ipv4ToInt(rangeParts) & mask);
}

/** Returns true when client IP matches any allowlist entry (exact IPv4 or CIDR). */
export function isClientIpInOpsAllowlist(
  clientIp: string | null | undefined,
  allowlist: readonly string[],
): boolean {
  if (allowlist.length === 0) return true;
  if (!clientIp?.trim()) return false;

  const ip = clientIp.trim();
  for (const entry of allowlist) {
    if (entry.includes("/")) {
      if (ipv4MatchesCidr(ip, entry)) return true;
      continue;
    }
    if (ip === entry) return true;
  }
  return false;
}

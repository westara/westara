import { createHash } from "node:crypto";

/**
 * Fixed UUID namespace for demo uuid v5 ids.
 * Changing it changes every seeded primary key.
 */
const DEMO_NAMESPACE = "c1a55e00-de40-4a15-8e77-0a0000000001";

function namespaceBytes(uuid: string): Buffer {
  const hex = uuid.replace(/-/g, "");
  if (hex.length !== 32) {
    throw new Error("Demo id namespace must be a UUID");
  }
  return Buffer.from(hex, "hex");
}

const NAMESPACE_BYTES = namespaceBytes(DEMO_NAMESPACE);

/** RFC 4122 uuid v5 (SHA-1) from a stable key. */
export function demoId(key: string): string {
  const hash = createHash("sha1")
    .update(NAMESPACE_BYTES)
    .update(key, "utf8")
    .digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Profile photo contracts — pure helpers (no React / server-only).
 * Stored on Auth.js `users.image` as a compressed data URL.
 */

export const AVATAR_IMAGE_MIME = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type AvatarImageMime = (typeof AVATAR_IMAGE_MIME)[number];

/** Output edge length after center-crop + resize (square). */
export const AVATAR_OUTPUT_EDGE = 256;

/** Max long edge when decoding before crop (reject absurd uploads). */
export const AVATAR_INPUT_MAX_EDGE = 4096;

/** Hard max raw file size before client compress (~8 MB). */
export const AVATAR_RAW_FILE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Max stored data-URL length (includes `data:image/…;base64,` prefix).
 * ~90 KB keeps Postgres light while staying photo-quality at 256².
 */
export const AVATAR_DATA_URL_MAX_CHARS = 96_000;

/** Target base64 payload length (prefix-free) for compress loop. */
export const AVATAR_TARGET_BASE64_CHARS = 70_000;

/** Max decoded binary size after base64 decode (~72 KB). */
export const AVATAR_DECODED_MAX_BYTES = 72_000;

/** Neutral matte behind transparent PNG when encoding JPEG/WebP (light-theme safe). */
export const AVATAR_TRANSPARENT_MATTE = "#e8e4dc";

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;
const BASE64_BODY_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export type AvatarImageErrorCode =
  | "INVALID_TYPE"
  | "TOO_LARGE"
  | "READ_FAILED"
  | "COMPRESS_FAILED"
  | "EMPTY"
  | "INVALID_DATA_URL";

export class AvatarImageError extends Error {
  readonly code: AvatarImageErrorCode;

  constructor(code: AvatarImageErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AvatarImageError";
    this.code = code;
  }
}

export function isAllowedAvatarMime(mime: string): mime is AvatarImageMime {
  const normalized = mime.trim().toLowerCase();
  for (const allowed of AVATAR_IMAGE_MIME) {
    if (allowed === normalized) return true;
  }
  return false;
}

export function estimateBase64ByteLength(base64: string): number {
  const clean = base64.replace(/\s/g, "");
  if (clean.length === 0) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

export function stripAvatarDataUrl(dataUrl: string): {
  mime: string;
  base64: string;
} | null {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1]?.toLowerCase() ?? "";
  const base64 = (match[2] ?? "").replace(/\s/g, "");
  if (!mime || !base64) return null;
  return { mime, base64 };
}

/** Decode base64 (Node Buffer or browser atob). Rejects non-alphabet input. */
export function decodeAvatarBase64(base64: string): Uint8Array {
  const clean = base64.replace(/\s/g, "");
  if (!clean || clean.length % 4 !== 0 || !BASE64_BODY_RE.test(clean)) {
    throw new AvatarImageError("INVALID_DATA_URL");
  }
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(clean, "base64"));
  }
  if (typeof atob === "function") {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  throw new AvatarImageError("INVALID_DATA_URL");
}

/** Sniff JPEG / PNG / WebP from decoded bytes. */
export function sniffAvatarMimeFromBytes(
  bytes: Uint8Array,
): AvatarImageMime | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Server-side accept: allowed MIME, size budget, valid base64, image magic.
 * Returns normalized data URL (MIME from magic) or throws AvatarImageError.
 */
export function normalizeStoredAvatarDataUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AvatarImageError("EMPTY");
  }
  if (trimmed.length > AVATAR_DATA_URL_MAX_CHARS) {
    throw new AvatarImageError("TOO_LARGE");
  }
  const parsed = stripAvatarDataUrl(trimmed);
  if (!parsed) {
    throw new AvatarImageError("INVALID_DATA_URL");
  }
  if (!isAllowedAvatarMime(parsed.mime)) {
    throw new AvatarImageError("INVALID_TYPE");
  }
  const estimated = estimateBase64ByteLength(parsed.base64);
  if (estimated <= 0) {
    throw new AvatarImageError("EMPTY");
  }
  if (estimated > AVATAR_DECODED_MAX_BYTES) {
    throw new AvatarImageError("TOO_LARGE");
  }

  const bytes = decodeAvatarBase64(parsed.base64);
  if (bytes.length === 0) {
    throw new AvatarImageError("EMPTY");
  }
  if (bytes.length > AVATAR_DECODED_MAX_BYTES) {
    throw new AvatarImageError("TOO_LARGE");
  }

  // Too short to hold real image magic — treat as invalid payload, not empty.
  if (bytes.length < 12) {
    throw new AvatarImageError("INVALID_TYPE");
  }

  const sniffed = sniffAvatarMimeFromBytes(bytes);
  if (!sniffed) {
    throw new AvatarImageError("INVALID_TYPE");
  }

  // Rebuild with sniffed MIME so storage matches real content.
  return `data:${sniffed};base64,${parsed.base64}`;
}

/**
 * True when value is a displayable avatar src.
 * data:image/(png|jpeg|webp) or https: only (no http: mixed content).
 */
export function isDisplayableAvatarUrl(
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  const parsed = stripAvatarDataUrl(value);
  if (parsed) {
    return isAllowedAvatarMime(parsed.mime);
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function pickAvatarFileFromFileList(
  files: FileList | File[] | null | undefined,
): File | null {
  if (!files || files.length === 0) return null;
  const list = Array.from(files);
  for (const file of list) {
    if (isAllowedAvatarMime(file.type)) return file;
    if (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name)) {
      return file;
    }
  }
  return null;
}

/** Client accept gate — same as picker (allowed MIME or extension). */
export function isAcceptableAvatarFile(file: File): boolean {
  if (!file || file.size === 0) return false;
  if (isAllowedAvatarMime(file.type)) return true;
  if (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name)) return true;
  return false;
}

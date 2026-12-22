/**
 * Encode/decode feedback screenshots for Postgres text storage.
 * Legacy rows are raw base64 (PNG). New non-PNG payloads use `mime;base64,<data>`.
 */

import {
  type FeedbackImageMime,
  isAllowedFeedbackImageMime,
} from "@/lib/captain/feedback/feedback-image-shared";

const PREFIXED_RE = /^(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/i;

/**
 * Persist screenshot: PNG stays raw base64 (legacy-compatible);
 * JPEG/WebP use explicit mime prefix.
 */
export function encodeFeedbackScreenshotStorage(
  base64: string,
  mime: FeedbackImageMime,
): string {
  const clean = base64.replace(/\s/g, "");
  if (mime === "image/png") return clean;
  return `${mime};base64,${clean}`;
}

/** Sniff common image magic from base64 payload. */
export function sniffFeedbackScreenshotMime(base64: string): FeedbackImageMime {
  const head = base64.replace(/\s/g, "").slice(0, 16);
  if (head.startsWith("/9j/")) return "image/jpeg";
  if (head.startsWith("iVBOR")) return "image/png";
  // RIFF....WEBP → base64 often starts with UklGR
  if (head.startsWith("UklG")) return "image/webp";
  return "image/png";
}

/**
 * Build a browser-ready data URL from stored screenshot_data.
 */
export function feedbackScreenshotToDataUrl(
  stored: string | null | undefined,
): string | null {
  if (!stored?.trim()) return null;
  const raw = stored.trim();
  if (raw.startsWith("data:image/")) return raw;

  const prefixed = PREFIXED_RE.exec(raw);
  if (prefixed) {
    const mime = prefixed[1]?.toLowerCase() ?? "image/png";
    const b64 = (prefixed[2] ?? "").replace(/\s/g, "");
    if (!b64) return null;
    return `data:${mime};base64,${b64}`;
  }

  const b64 = raw.replace(/\s/g, "");
  if (!b64) return null;
  const mime = sniffFeedbackScreenshotMime(b64);
  if (!isAllowedFeedbackImageMime(mime)) {
    return `data:image/png;base64,${b64}`;
  }
  return `data:${mime};base64,${b64}`;
}

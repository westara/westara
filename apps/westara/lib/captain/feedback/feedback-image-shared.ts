/**
 * Client-side feedback screenshot helpers: MIME allowlist, data-URL parse,
 * size budget, and canvas resize/compress. No React / server-only.
 */

import { FEEDBACK_SCREENSHOT_BASE64_MAX } from "@/lib/captain/feedback/feedback-shared";

export const FEEDBACK_IMAGE_MIME = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type FeedbackImageMime = (typeof FEEDBACK_IMAGE_MIME)[number];

/** Max long edge after compress (keeps support screenshots readable). */
export const FEEDBACK_IMAGE_MAX_EDGE = 1600;

/** Target base64 length under schema max (leave room for mime;base64, prefix). */
export const FEEDBACK_IMAGE_TARGET_BASE64 = Math.min(
  2_500_000,
  FEEDBACK_SCREENSHOT_BASE64_MAX - 64,
);

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;

export type FeedbackImageSource = "capture" | "file" | "drop" | "paste";

export type FeedbackImageResult = {
  /** Full data URL for preview. */
  dataUrl: string;
  /** Raw base64 payload for `screenshot_data`. */
  base64: string;
  mime: FeedbackImageMime;
  /** Approximate decoded byte size. */
  byteLength: number;
  source: FeedbackImageSource;
};

export type FeedbackImageErrorCode =
  | "INVALID_TYPE"
  | "TOO_LARGE"
  | "READ_FAILED"
  | "COMPRESS_FAILED"
  | "EMPTY";

export class FeedbackImageError extends Error {
  readonly code: FeedbackImageErrorCode;

  constructor(code: FeedbackImageErrorCode, message?: string) {
    super(message ?? code);
    this.name = "FeedbackImageError";
    this.code = code;
  }
}

export function isAllowedFeedbackImageMime(
  mime: string,
): mime is FeedbackImageMime {
  const normalized = mime.trim().toLowerCase();
  for (const allowed of FEEDBACK_IMAGE_MIME) {
    if (allowed === normalized) return true;
  }
  // Some OS pickers report empty type for screenshots — treat as unknown here.
  return false;
}

export function estimateBase64ByteLength(base64: string): number {
  const clean = base64.replace(/\s/g, "");
  if (clean.length === 0) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

export function stripDataUrlToBase64(dataUrl: string): {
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

export function pickImageFileFromFileList(
  files: FileList | File[] | null | undefined,
): File | null {
  if (!files || files.length === 0) return null;
  const list = Array.from(files);
  for (const file of list) {
    if (isAllowedFeedbackImageMime(file.type)) return file;
    // Empty type: still try first image-like name
    if (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name)) {
      return file;
    }
  }
  return null;
}

export function pickImageFileFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): File | null {
  if (!dataTransfer) return null;
  return pickImageFileFromFileList(dataTransfer.files);
}

export function pickImageFileFromClipboardItems(
  items: DataTransferItemList | null | undefined,
): File | null {
  if (!items) return null;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item?.kind !== "file") continue;
    if (item.type && !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (!file) continue;
    if (
      isAllowedFeedbackImageMime(file.type) ||
      file.type === "" ||
      file.type.startsWith("image/")
    ) {
      return file;
    }
  }
  return null;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new FeedbackImageError("READ_FAILED"));
    };
    reader.onerror = () => reject(new FeedbackImageError("READ_FAILED"));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new FeedbackImageError("COMPRESS_FAILED"));
    img.src = dataUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        reject(new FeedbackImageError("COMPRESS_FAILED"));
      },
      type,
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new FeedbackImageError("READ_FAILED"));
    };
    reader.onerror = () => reject(new FeedbackImageError("READ_FAILED"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resize long edge and re-encode (prefer JPEG/WebP) until under base64 budget.
 */
export async function compressFeedbackImageDataUrl(
  dataUrl: string,
  options?: {
    maxEdge?: number;
    targetBase64Length?: number;
    source?: FeedbackImageSource;
  },
): Promise<FeedbackImageResult> {
  const maxEdge = options?.maxEdge ?? FEEDBACK_IMAGE_MAX_EDGE;
  const targetBase64 =
    options?.targetBase64Length ?? FEEDBACK_IMAGE_TARGET_BASE64;
  const source = options?.source ?? "file";

  const parsed = stripDataUrlToBase64(dataUrl);
  if (!parsed) {
    throw new FeedbackImageError("READ_FAILED");
  }

  // Already small enough and allowed — keep original when under budget.
  if (
    isAllowedFeedbackImageMime(parsed.mime) &&
    parsed.base64.length <= targetBase64
  ) {
    return {
      dataUrl,
      base64: parsed.base64,
      mime: parsed.mime,
      byteLength: estimateBase64ByteLength(parsed.base64),
      source,
    };
  }

  const img = await loadImageElement(dataUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW < 1 || naturalH < 1) {
    throw new FeedbackImageError("COMPRESS_FAILED");
  }

  let scale = 1;
  const longEdge = Math.max(naturalW, naturalH);
  if (longEdge > maxEdge) {
    scale = maxEdge / longEdge;
  }

  const qualities = [0.82, 0.72, 0.62, 0.5];
  // Prefer jpeg for photos/screens; png only as last resort if tiny.
  const encodeTypes: Array<{ type: FeedbackImageMime; useQuality: boolean }> = [
    { type: "image/webp", useQuality: true },
    { type: "image/jpeg", useQuality: true },
  ];

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const attemptScale = scale * (attempt === 0 ? 1 : 0.85 ** attempt);
    const w = Math.max(1, Math.round(naturalW * attemptScale));
    const h = Math.max(1, Math.round(naturalH * attemptScale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new FeedbackImageError("COMPRESS_FAILED");
    }
    ctx.drawImage(img, 0, 0, w, h);

    for (const encode of encodeTypes) {
      const qList = encode.useQuality ? qualities : [undefined];
      for (const quality of qList) {
        try {
          const blob = await canvasToBlob(
            canvas,
            encode.type,
            quality as number | undefined,
          );
          const nextDataUrl = await blobToDataUrl(blob);
          const nextParsed = stripDataUrlToBase64(nextDataUrl);
          if (!nextParsed) continue;
          if (nextParsed.base64.length <= targetBase64) {
            const mime = isAllowedFeedbackImageMime(nextParsed.mime)
              ? nextParsed.mime
              : encode.type;
            return {
              dataUrl: nextDataUrl,
              base64: nextParsed.base64,
              mime,
              byteLength: estimateBase64ByteLength(nextParsed.base64),
              source,
            };
          }
        } catch (e) {
          lastError = e instanceof Error ? e : new Error(String(e));
        }
      }
    }
  }

  // Final try: original if under hard schema max
  if (parsed.base64.length <= FEEDBACK_SCREENSHOT_BASE64_MAX) {
    if (isAllowedFeedbackImageMime(parsed.mime)) {
      return {
        dataUrl,
        base64: parsed.base64,
        mime: parsed.mime,
        byteLength: estimateBase64ByteLength(parsed.base64),
        source,
      };
    }
  }

  throw lastError instanceof FeedbackImageError
    ? lastError
    : new FeedbackImageError("TOO_LARGE");
}

/** Normalize a File into a compressed feedback image result. */
export async function normalizeFeedbackImageFile(
  file: File,
  source: FeedbackImageSource,
): Promise<FeedbackImageResult> {
  if (!file || file.size === 0) {
    throw new FeedbackImageError("EMPTY");
  }
  const typeOk =
    isAllowedFeedbackImageMime(file.type) ||
    file.type === "" ||
    file.type.startsWith("image/");
  if (!typeOk) {
    throw new FeedbackImageError("INVALID_TYPE");
  }
  // Hard reject absurd raw files before reading into memory (~12 MB decoded).
  if (file.size > 12 * 1024 * 1024) {
    throw new FeedbackImageError("TOO_LARGE");
  }
  const dataUrl = await fileToDataUrl(file);
  return compressFeedbackImageDataUrl(dataUrl, { source });
}

/** Normalize a canvas capture (PNG data URL / blob) into budgeted base64. */
export async function normalizeFeedbackCaptureDataUrl(
  dataUrl: string,
): Promise<FeedbackImageResult> {
  return compressFeedbackImageDataUrl(dataUrl, { source: "capture" });
}

export function formatFeedbackImageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

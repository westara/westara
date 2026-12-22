/**
 * Browser-only profile photo compress: square crop → 256 edge → WebP/JPEG.
 */

import type { AvatarNaturalCropRect } from "@/lib/captain/profile/avatar-crop-shared";
import {
  AVATAR_DATA_URL_MAX_CHARS,
  AVATAR_INPUT_MAX_EDGE,
  AVATAR_OUTPUT_EDGE,
  AVATAR_RAW_FILE_MAX_BYTES,
  AVATAR_TARGET_BASE64_CHARS,
  AVATAR_TRANSPARENT_MATTE,
  AvatarImageError,
  type AvatarImageMime,
  estimateBase64ByteLength,
  isAcceptableAvatarFile,
  isAllowedAvatarMime,
  stripAvatarDataUrl,
} from "@/lib/captain/profile/avatar-shared";

export type AvatarCompressResult = {
  dataUrl: string;
  mime: AvatarImageMime;
  byteLength: number;
};

/**
 * Crop-session source. `objectUrl` is a blob URL for preview + canvas encode
 * (cheaper than holding a multi‑MB base64 data URL in React state).
 * Always call {@link revokeAvatarSource} when done.
 */
export type AvatarSourceImage = {
  objectUrl: string;
  width: number;
  height: number;
};

/** Release blob URL memory after crop close / replace / unmount. */
export function revokeAvatarSource(
  source: AvatarSourceImage | null | undefined,
): void {
  if (!source?.objectUrl) return;
  try {
    URL.revokeObjectURL(source.objectUrl);
  } catch {
    // ignore double-revoke
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new AvatarImageError("COMPRESS_FAILED"));
    img.src = src;
  });
}

/**
 * Read a picked file into an object URL + natural size (for the crop sheet).
 * Prefer this over base64 for memory during the crop session.
 */
export async function loadAvatarSourceFromFile(
  file: File,
): Promise<AvatarSourceImage> {
  if (!file || file.size === 0) {
    throw new AvatarImageError("EMPTY");
  }
  if (!isAcceptableAvatarFile(file)) {
    throw new AvatarImageError("INVALID_TYPE");
  }
  if (file.size > AVATAR_RAW_FILE_MAX_BYTES) {
    throw new AvatarImageError("TOO_LARGE");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width < 1 || height < 1) {
      throw new AvatarImageError("COMPRESS_FAILED");
    }
    if (Math.max(width, height) > AVATAR_INPUT_MAX_EDGE) {
      throw new AvatarImageError("TOO_LARGE");
    }
    return { objectUrl, width, height };
  } catch (error) {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore
    }
    throw error;
  }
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
        reject(new AvatarImageError("COMPRESS_FAILED"));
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
      reject(new AvatarImageError("READ_FAILED"));
    };
    reader.onerror = () => reject(new AvatarImageError("READ_FAILED"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Crop (optional rect) → resize → encode until under target base64 budget.
 * When `crop` is omitted, uses a centered square (legacy auto-crop).
 */
export async function compressAvatarDataUrl(
  dataUrl: string,
  options?: {
    edge?: number;
    targetBase64?: number;
    crop?: AvatarNaturalCropRect;
  },
): Promise<AvatarCompressResult> {
  const edge = options?.edge ?? AVATAR_OUTPUT_EDGE;
  const targetBase64 = options?.targetBase64 ?? AVATAR_TARGET_BASE64_CHARS;

  const img = await loadImageElement(dataUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW < 1 || naturalH < 1) {
    throw new AvatarImageError("COMPRESS_FAILED");
  }

  const longEdge = Math.max(naturalW, naturalH);
  if (longEdge > AVATAR_INPUT_MAX_EDGE) {
    throw new AvatarImageError("TOO_LARGE");
  }

  let sx: number;
  let sy: number;
  let side: number;
  if (options?.crop) {
    side = Math.max(1, options.crop.side);
    sx = Math.min(Math.max(0, options.crop.sx), Math.max(0, naturalW - 1));
    sy = Math.min(Math.max(0, options.crop.sy), Math.max(0, naturalH - 1));
    side = Math.min(side, naturalW - sx, naturalH - sy);
  } else {
    side = Math.min(naturalW, naturalH);
    sx = Math.floor((naturalW - side) / 2);
    sy = Math.floor((naturalH - side) / 2);
  }

  const qualities = [0.88, 0.78, 0.68, 0.56, 0.45];
  const encodeTypes: Array<{ type: AvatarImageMime; useQuality: boolean }> = [
    { type: "image/webp", useQuality: true },
    { type: "image/jpeg", useQuality: true },
  ];

  let lastError: Error | null = null;
  const edges = [edge, Math.round(edge * 0.85), Math.round(edge * 0.7)];

  for (const outEdge of edges) {
    const canvas = document.createElement("canvas");
    canvas.width = outEdge;
    canvas.height = outEdge;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new AvatarImageError("COMPRESS_FAILED");
    }
    // Theme-neutral matte behind transparent PNGs for JPEG/WebP encode.
    ctx.fillStyle = AVATAR_TRANSPARENT_MATTE;
    ctx.fillRect(0, 0, outEdge, outEdge);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outEdge, outEdge);

    for (const encode of encodeTypes) {
      for (const quality of qualities) {
        try {
          const blob = await canvasToBlob(canvas, encode.type, quality);
          const nextDataUrl = await blobToDataUrl(blob);
          const parsed = stripAvatarDataUrl(nextDataUrl);
          if (!parsed) continue;
          if (parsed.base64.length <= targetBase64) {
            const mime = isAllowedAvatarMime(parsed.mime)
              ? parsed.mime
              : encode.type;
            const out = `data:${mime};base64,${parsed.base64}`;
            // Match server AVATAR_DATA_URL_MAX_CHARS so PUT never 400s after compress.
            if (out.length > AVATAR_DATA_URL_MAX_CHARS) {
              continue;
            }
            return {
              dataUrl: out,
              mime,
              byteLength: estimateBase64ByteLength(parsed.base64),
            };
          }
        } catch (e) {
          lastError = e instanceof Error ? e : new Error(String(e));
        }
      }
    }
  }

  throw lastError instanceof AvatarImageError
    ? lastError
    : new AvatarImageError("TOO_LARGE");
}

/** Crop + compress a loaded source (from the crop sheet). */
export async function compressAvatarWithCrop(
  source: AvatarSourceImage,
  crop: AvatarNaturalCropRect,
): Promise<AvatarCompressResult> {
  return compressAvatarDataUrl(source.objectUrl, { crop });
}

/** Normalize a picked File into a budgeted square avatar data URL (auto center-crop). */
export async function normalizeAvatarFile(
  file: File,
): Promise<AvatarCompressResult> {
  const source = await loadAvatarSourceFromFile(file);
  try {
    return await compressAvatarDataUrl(source.objectUrl);
  } finally {
    revokeAvatarSource(source);
  }
}

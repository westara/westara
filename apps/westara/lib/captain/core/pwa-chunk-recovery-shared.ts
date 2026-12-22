export const CHUNK_LOAD_ERROR_PATTERN =
  /Failed to load chunk|ChunkLoadError|Loading chunk \d+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

/**
 * A named export from another build is missing on the module the tab still holds.
 * Turbopack prints `imported module … is not a function`. Safari adds `is undefined`.
 * Chrome's production message is only `X is not a function`.
 */
export const STALE_MODULE_EXPORT_PATTERN = /is not a function/i;

/** Server Action id from the previous build. Next surfaces this after a deploy. */
export const SERVER_ACTION_SKEW_PATTERN = /Failed to find Server Action/i;

export const HMR_CHUNK_PATTERN = /hmr-client|hot-update|react-refresh-utils/i;

export const PWA_CHUNK_RELOAD_SESSION_KEY = "captain:pwa:chunk-reload";

export function isHmrChunkContext(context: string): boolean {
  return HMR_CHUNK_PATTERN.test(context);
}

function skewErrorText(reason: unknown, message?: string): string {
  const parts: string[] = [];
  if (message) parts.push(message);
  if (typeof reason === "string") {
    parts.push(reason);
  } else if (reason instanceof Error) {
    parts.push(reason.name, reason.message);
    if (reason.stack) parts.push(reason.stack);
  } else if (reason && typeof reason === "object") {
    if ("name" in reason && reason.name != null)
      parts.push(String(reason.name));
    if ("message" in reason && reason.message != null) {
      parts.push(String(reason.message));
    }
    if ("stack" in reason && reason.stack != null) {
      parts.push(String(reason.stack));
    }
    if ("request" in reason && reason.request != null) {
      parts.push(String(reason.request));
    }
  }
  return parts.join("\n");
}

/** True for stale deploy / mismatched Next.js client chunks (not dev HMR noise). */
export function isChunkLoadError(reason: unknown, message?: string): boolean {
  const text = skewErrorText(reason, message);
  if (isHmrChunkContext(text)) return false;

  if (
    reason &&
    typeof reason === "object" &&
    "name" in reason &&
    reason.name === "ChunkLoadError"
  ) {
    return true;
  }

  return CHUNK_LOAD_ERROR_PATTERN.test(text);
}

/**
 * True when an open tab is running modules from another build:
 * a missing chunk, a Server Action id the server no longer has,
 * or a named export that is no longer a function.
 * Dev HMR paths are ignored. A real bug with the same message reloads once;
 * the session latch in shouldReloadForVersionSkew stops a loop.
 */
export function isVersionSkewError(reason: unknown, message?: string): boolean {
  if (isChunkLoadError(reason, message)) return true;
  const text = skewErrorText(reason, message);
  if (isHmrChunkContext(text)) return false;
  return (
    STALE_MODULE_EXPORT_PATTERN.test(text) ||
    SERVER_ACTION_SKEW_PATTERN.test(text)
  );
}

/**
 * One reload per tab session. `alreadyReloaded` is the sessionStorage latch.
 * The second skew error in the same session returns false so the page can report it.
 */
export function shouldReloadForVersionSkew(
  reason: unknown,
  message: string | undefined,
  alreadyReloaded: boolean,
): boolean {
  if (alreadyReloaded) return false;
  return isVersionSkewError(reason, message);
}

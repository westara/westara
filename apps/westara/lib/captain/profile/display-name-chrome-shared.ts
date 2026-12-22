/**
 * In-memory overlay so a Profile name save updates header / account-menu
 * chrome immediately. Layout identity can lag (`unstable_cache` SWR or a
 * slow `router.refresh()`), which left the menu showing the previous name.
 *
 * Primitive snapshot (`userId\0name`) — safe for `useSyncExternalStore`.
 */

const SNAPSHOT_SEP = "\0";

export type CaptainDisplayNameChromeState = {
  userId: string;
  displayName: string;
};

let state: CaptainDisplayNameChromeState | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function seedCaptainDisplayNameChrome(
  userId: string,
  displayName: string,
): void {
  const id = userId.trim();
  const name = displayName.trim();
  if (!id || !name) return;
  if (state?.userId === id && state.displayName === name) return;
  state = { userId: id, displayName: name };
  emit();
}

export function clearCaptainDisplayNameChrome(): void {
  if (!state) return;
  state = null;
  emit();
}

export function subscribeCaptainDisplayNameChrome(
  onStoreChange: () => void,
): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

/** Client getSnapshot — string so Object.is is stable without a key cache. */
export function getCaptainDisplayNameChromeSnapshot(): string {
  if (!state) return "";
  return `${state.userId}${SNAPSHOT_SEP}${state.displayName}`;
}

export function getCaptainDisplayNameChromeServerSnapshot(): string {
  return "";
}

export function parseCaptainDisplayNameChromeSnapshot(
  snapshot: string,
): CaptainDisplayNameChromeState | null {
  if (!snapshot) return null;
  const sep = snapshot.indexOf(SNAPSHOT_SEP);
  if (sep <= 0) return null;
  const userId = snapshot.slice(0, sep);
  const displayName = snapshot.slice(sep + SNAPSHOT_SEP.length);
  if (!userId || !displayName) return null;
  return { userId, displayName };
}

/** NextAuth `session.update({ name })` payload — top-level or `user.name`. */
export function displayNameFromSessionUpdate(session: unknown): string | null {
  if (!session || typeof session !== "object") return null;
  const record = session as { name?: unknown; user?: { name?: unknown } };
  let raw: string | null = null;
  if (typeof record.name === "string") {
    raw = record.name;
  } else if (typeof record.user?.name === "string") {
    raw = record.user.name;
  }
  if (raw === null) return null;
  const nextName = raw.trim();
  if (!nextName || nextName.length > 80) return null;
  return nextName;
}

/**
 * Overlay wins for the same captain; otherwise the layout identity.
 * Callers still run the result through `resolveCaptainDisplayName` with email.
 */
export function resolveCaptainChromeDisplayName(input: {
  userId?: string | null;
  overlayUserId?: string | null;
  overlayName?: string | null;
  layoutName?: string | null;
}): string | null {
  const uid = input.userId?.trim() ?? "";
  const overlayName = input.overlayName?.trim() ?? "";
  if (uid && input.overlayUserId?.trim() === uid && overlayName) {
    return overlayName;
  }
  const layoutName = input.layoutName?.trim() ?? "";
  return layoutName || null;
}

/** Tests only. */
export function resetCaptainDisplayNameChromeForTests(): void {
  state = null;
  listeners.clear();
}

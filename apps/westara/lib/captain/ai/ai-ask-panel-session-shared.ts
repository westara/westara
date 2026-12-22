/** Client-safe Ask panel session (conversation, surface, draft, scroll). */

import type { UIMessage } from "ai";

export const ASK_PANEL_SESSION_STORAGE_KEY = "westara.ask-panel.session.v1";

const ASK_PANEL_SESSION_STORAGE_PREFIX = "westara.ask-panel.";

export const ASK_PANEL_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export type AskPanelSessionScope = {
  userId: string;
  conversationKey: string;
};

export type AskPanelSessionSnapshot = {
  version: 1;
  savedAt: number;
  userId: string;
  conversationKey: string;
  surface: "ask" | "recap";
  draft: string;
  scrollTop: number;
  messages: UIMessage[];
};

const ASK_PANEL_SESSION_CHANGE_EVENT = "westara-ask-panel-session-change";

let memorySnapshot: AskPanelSessionSnapshot | null = null;

export function normalizeAskPanelSessionScope(
  scope: AskPanelSessionScope,
): AskPanelSessionScope | null {
  const userId = scope.userId.trim();
  const conversationKey = scope.conversationKey.trim();
  if (!userId || !conversationKey) return null;
  return { userId, conversationKey };
}

export function isAskPanelSessionExpired(
  savedAt: number,
  now = Date.now(),
): boolean {
  if (!Number.isFinite(savedAt)) return true;
  return now - savedAt > ASK_PANEL_SESSION_TTL_MS;
}

function scopesMatch(
  snapshot: AskPanelSessionSnapshot,
  scope: AskPanelSessionScope,
): boolean {
  return (
    snapshot.userId === scope.userId &&
    snapshot.conversationKey === scope.conversationKey
  );
}

function isSurface(value: unknown): value is "ask" | "recap" {
  return value === "ask" || value === "recap";
}

function isTextPart(part: unknown): part is { type: "text"; text: string } {
  return (
    typeof part === "object" &&
    part !== null &&
    (part as { type?: string }).type === "text" &&
    typeof (part as { text?: unknown }).text === "string"
  );
}

/** Persist user/assistant answer text only — no tool payloads or account data. */
export function sanitizeAskPanelMessagesForStorage(
  messages: UIMessage[],
): UIMessage[] {
  const sanitized: UIMessage[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const textParts = message.parts.flatMap((part) =>
      isTextPart(part) ? [{ type: "text" as const, text: part.text }] : [],
    );
    if (textParts.length === 0) continue;
    sanitized.push({
      id: message.id,
      role: message.role,
      parts: textParts,
    });
  }
  return sanitized;
}

function isUIMessage(value: unknown): value is UIMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as {
    id?: unknown;
    role?: unknown;
    parts?: unknown;
  };
  if (typeof message.id !== "string" || !message.id.trim()) return false;
  if (message.role !== "user" && message.role !== "assistant") return false;
  if (!Array.isArray(message.parts)) return false;
  return message.parts.every(isTextPart);
}

export function parseAskPanelSessionSnapshot(
  raw: unknown,
): AskPanelSessionSnapshot | null {
  if (typeof raw !== "object" || raw === null) return null;
  const parsed = raw as Partial<AskPanelSessionSnapshot>;
  if (parsed.version !== 1) return null;
  if (typeof parsed.savedAt !== "number" || !Number.isFinite(parsed.savedAt)) {
    return null;
  }
  if (isAskPanelSessionExpired(parsed.savedAt)) return null;
  if (typeof parsed.userId !== "string" || !parsed.userId.trim()) return null;
  if (
    typeof parsed.conversationKey !== "string" ||
    !parsed.conversationKey.trim()
  ) {
    return null;
  }
  if (!isSurface(parsed.surface)) return null;
  if (typeof parsed.draft !== "string") return null;
  if (
    typeof parsed.scrollTop !== "number" ||
    !Number.isFinite(parsed.scrollTop)
  ) {
    return null;
  }
  if (!Array.isArray(parsed.messages)) return null;
  if (!parsed.messages.every(isUIMessage)) return null;
  return {
    version: 1,
    savedAt: parsed.savedAt,
    userId: parsed.userId.trim(),
    conversationKey: parsed.conversationKey.trim(),
    surface: parsed.surface,
    draft: parsed.draft,
    scrollTop: Math.max(0, parsed.scrollTop),
    messages: parsed.messages,
  };
}

function emitAskPanelSessionChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ASK_PANEL_SESSION_CHANGE_EVENT));
}

export function readAskPanelSessionFromStorage(
  scope: AskPanelSessionScope,
): AskPanelSessionSnapshot | null {
  if (typeof sessionStorage === "undefined") return null;
  const normalized = normalizeAskPanelSessionScope(scope);
  if (!normalized) return null;
  try {
    const raw = sessionStorage.getItem(ASK_PANEL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseAskPanelSessionSnapshot(JSON.parse(raw));
    if (!parsed || !scopesMatch(parsed, normalized)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readAskPanelSession(
  scope: AskPanelSessionScope,
): AskPanelSessionSnapshot | null {
  const normalized = normalizeAskPanelSessionScope(scope);
  if (!normalized) return null;
  if (
    memorySnapshot &&
    scopesMatch(memorySnapshot, normalized) &&
    !isAskPanelSessionExpired(memorySnapshot.savedAt)
  ) {
    return memorySnapshot;
  }
  const fromStorage = readAskPanelSessionFromStorage(normalized);
  memorySnapshot = fromStorage;
  return fromStorage;
}

export function writeAskPanelSession(snapshot: AskPanelSessionSnapshot): void {
  const normalized = normalizeAskPanelSessionScope({
    userId: snapshot.userId,
    conversationKey: snapshot.conversationKey,
  });
  if (!normalized) return;
  if (isAskPanelSessionExpired(snapshot.savedAt)) {
    clearAskPanelSession();
    return;
  }
  const payload: AskPanelSessionSnapshot = {
    version: 1,
    savedAt: snapshot.savedAt,
    userId: normalized.userId,
    conversationKey: normalized.conversationKey,
    surface: snapshot.surface,
    draft: snapshot.draft,
    scrollTop: Math.max(0, snapshot.scrollTop),
    messages: sanitizeAskPanelMessagesForStorage(snapshot.messages),
  };
  memorySnapshot = payload;
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(
      ASK_PANEL_SESSION_STORAGE_KEY,
      JSON.stringify(payload),
    );
    emitAskPanelSessionChange();
  } catch {
    // Quota or private mode — memory still holds the tab session.
  }
}

export function clearAllAskPanelSessionStorage(): void {
  memorySnapshot = null;
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(ASK_PANEL_SESSION_STORAGE_KEY);
    const keysToRemove: string[] = [];
    const length = sessionStorage.length;
    for (let i = 0; i < length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(ASK_PANEL_SESSION_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      sessionStorage.removeItem(key);
    }
    emitAskPanelSessionChange();
  } catch {
    // Ignore.
  }
}

export function clearAskPanelSession(): void {
  clearAllAskPanelSessionStorage();
}

/** Drop stored session when scope no longer matches (view / account switch). */
export function clearAskPanelSessionUnlessScope(
  scope: AskPanelSessionScope,
): void {
  const normalized = normalizeAskPanelSessionScope(scope);
  if (!normalized) {
    clearAskPanelSession();
    return;
  }
  if (memorySnapshot && !scopesMatch(memorySnapshot, normalized)) {
    clearAskPanelSession();
    return;
  }
  if (typeof sessionStorage === "undefined") return;
  try {
    const raw = sessionStorage.getItem(ASK_PANEL_SESSION_STORAGE_KEY);
    if (!raw) return;
    const parsed = parseAskPanelSessionSnapshot(JSON.parse(raw));
    if (parsed && !scopesMatch(parsed, normalized)) {
      clearAskPanelSession();
    }
  } catch {
    clearAskPanelSession();
  }
}

export function subscribeAskPanelSession(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(ASK_PANEL_SESSION_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(ASK_PANEL_SESSION_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** Test-only: reset in-memory cache between cases. */
export function resetAskPanelSessionMemoryForTests(): void {
  memorySnapshot = null;
}

/**
 * Per-user notice hides in localStorage.
 * The snapshot cache keeps useSyncExternalStore on one object reference.
 */

import {
  applyNoticeHide,
  markNoticesSeen,
  type NoticeHideMap,
  type NoticeKind,
  parseNoticeHideStore,
} from "@/lib/captain/notices/notices-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const NOTICE_HIDE_STORAGE_KEY = "captain:notices:v1";
export const NOTICE_HIDE_EVENT = "captain:notices";

type NoticeHideStore = Record<string, NoticeHideMap>;

const EMPTY_STORE: NoticeHideStore = {};

/**
 * Last subscribe or write instant.
 * Selection must not read this. A tab left open would keep a stale value
 * until the next store write. CaptainNotices passes a live clock instead.
 */
let noticeNowMs = 0;

function noteNoticeNow(): number {
  if (typeof window === "undefined") return noticeNowMs;
  noticeNowMs = Date.now();
  return noticeNowMs;
}

export function getNoticeNow(): number {
  return noticeNowMs;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function readNoticeHideStore(): NoticeHideStore {
  if (typeof window === "undefined") return EMPTY_STORE;
  try {
    const parsed = parseNoticeHideStore(
      window.localStorage.getItem(NOTICE_HIDE_STORAGE_KEY),
    );
    return parsed ?? EMPTY_STORE;
  } catch {
    return EMPTY_STORE;
  }
}

const noticeHideCache = createKeyedObjectSnapshotCache(
  readNoticeHideStore,
  stableStringify,
  EMPTY_STORE,
);

export function getNoticeHideClientSnapshot(): NoticeHideStore {
  return noticeHideCache.getClientSnapshot();
}

export function getNoticeHideServerSnapshot(): NoticeHideStore {
  return noticeHideCache.getServerSnapshot();
}

export function subscribeNoticeHides(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  noteNoticeNow();
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(NOTICE_HIDE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(NOTICE_HIDE_EVENT, handler);
  };
}

function writeNoticeHide(
  userId: string,
  update: (map: NoticeHideMap) => NoticeHideMap,
): void {
  if (!userId || typeof window === "undefined") return;
  noteNoticeNow();
  const store = readNoticeHideStore();
  const current = store[userId] ?? {};
  const nextMap = update(current);
  if (nextMap === current) return;
  const nextStore: NoticeHideStore = { ...store, [userId]: nextMap };
  try {
    window.localStorage.setItem(
      NOTICE_HIDE_STORAGE_KEY,
      JSON.stringify(nextStore),
    );
  } catch {
    return;
  }
  noticeHideCache.remember(nextStore);
  window.dispatchEvent(new Event(NOTICE_HIDE_EVENT));
}

export function snoozeNotice(
  userId: string,
  id: string,
  kind: NoticeKind,
  nowMs: number,
): void {
  writeNoticeHide(userId, (map) => applyNoticeHide(map, id, kind, nowMs));
}

export function markNoticeIdsSeen(
  userId: string,
  notices: readonly { id: string; kind: NoticeKind }[],
  nowMs: number,
): void {
  writeNoticeHide(userId, (map) => markNoticesSeen(map, notices, nowMs));
}

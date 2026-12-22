"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  getNoticeHideClientSnapshot,
  getNoticeHideServerSnapshot,
  markNoticeIdsSeen,
  snoozeNotice,
  subscribeNoticeHides,
} from "@/lib/captain/notices/notice-hide-store";
import {
  type NoticeHideMap,
  type NoticeKind,
  noticeHideMapForUser,
} from "@/lib/captain/notices/notices-shared";

export function useNoticeHides(userId: string): {
  entries: NoticeHideMap;
  snooze: (id: string, kind: NoticeKind) => void;
  markSeen: (notices: readonly { id: string; kind: NoticeKind }[]) => void;
} {
  const store = useSyncExternalStore(
    subscribeNoticeHides,
    getNoticeHideClientSnapshot,
    getNoticeHideServerSnapshot,
  );
  const entries = noticeHideMapForUser(store, userId);

  const snooze = useCallback(
    (id: string, kind: NoticeKind) => {
      snoozeNotice(userId, id, kind, Date.now());
    },
    [userId],
  );

  const markSeen = useCallback(
    (notices: readonly { id: string; kind: NoticeKind }[]) => {
      markNoticeIdsSeen(userId, notices, Date.now());
    },
    [userId],
  );

  return { entries, snooze, markSeen };
}

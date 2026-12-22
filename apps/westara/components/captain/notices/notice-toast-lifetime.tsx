"use client";

import { type ReactNode, useEffect, useState } from "react";

import { NOTICE_TOAST_VISIBLE_MS } from "@/lib/captain/notices/notices-shared";

/** Hides a hint toast after 6 seconds. The × still persists a 14 day dismiss. */
export function NoticeToastLifetime({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setOpen(false),
      NOTICE_TOAST_VISIBLE_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);

  if (!open) return null;
  return children;
}

"use client";

import { useEffect, useEffectEvent } from "react";

import {
  BUDGET_TRANSACTIONS_INBOX_ID,
  jumpToActualsBookings,
} from "@/lib/captain/budget/budget-category-summary-shared";

/**
 * Ausgaben opened with #budget-transactions-inbox (the Verträge "new
 * recurring" hint) lands on the bookings, and stays on them while the cards
 * above still grow.
 */
export function useBudgetInboxHashFollow(showBookings: () => void): void {
  const show = useEffectEvent(showBookings);
  useEffect(() => {
    // Links that end in #budget-transactions-inbox (the Verträge "new
    // recurring" hint) land on the bookings. Next's own hash scroll runs
    // before this view mounts, so it does not reach them. Cards and the chart
    // above still grow after mount: follow them briefly, until the captain
    // scrolls or a short settle window ends.
    if (window.location.hash !== `#${BUDGET_TRANSACTIONS_INBOX_ID}`) return;
    show();
    const main = document.getElementById("main-content");
    const content = main?.firstElementChild;
    let frame = requestAnimationFrame(() => jumpToActualsBookings());
    const observer =
      content && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => jumpToActualsBookings());
          })
        : null;
    if (content) observer?.observe(content);
    // Any own input ends it: wheel, touch, keys, and a press anywhere in the
    // page (its scrollbar included), so a drag is never pulled back.
    const stop = () => {
      observer?.disconnect();
      main?.removeEventListener("wheel", stop);
      main?.removeEventListener("touchstart", stop);
      main?.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
    main?.addEventListener("wheel", stop, { passive: true });
    main?.addEventListener("touchstart", stop, { passive: true });
    main?.addEventListener("pointerdown", stop, { passive: true });
    window.addEventListener("keydown", stop);
    const settle = window.setTimeout(stop, 3000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      stop();
    };
  }, []);
}

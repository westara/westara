"use client";

import { Check, CircleAlert, Info, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import {
  CAPTAIN_TOAST_BANNER_HEIGHT_VAR,
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_GAP_PX,
  CAPTAIN_TOAST_HELD_ATTR,
  CAPTAIN_TOAST_MOBILE_TOP_OFFSET,
  CAPTAIN_TOAST_OFFSET_PX,
  CAPTAIN_TOAST_SHEET_TOP_VAR,
  CAPTAIN_TOAST_TOP_OFFSET,
  CAPTAIN_TOAST_VISIBLE,
  captainToastBannerHeight,
  captainToastInstallControlGuard,
  captainToastListFromEventTarget,
  captainToastSheetTop,
  captainToastShouldSwallowLeave,
} from "@/lib/captain/toast/captain-toast-shared";
import { useCaptainThemeContext } from "@/providers/captain-theme-context";

const CAPTAIN_TOAST_MOBILE_MQ = "(max-width: 767px)";
const CAPTAIN_TOAST_COARSE_POINTER_MQ = "(pointer: coarse)";

const getToastMediaServerSnapshot = () => false;

function subscribeMediaQuery(query: string, onStoreChange: () => void) {
  const mq = window.matchMedia(query);
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function useMatchesMedia(query: string) {
  return useSyncExternalStore(
    (onStoreChange) => subscribeMediaQuery(query, onStoreChange),
    () => window.matchMedia(query).matches,
    getToastMediaServerSnapshot,
  );
}

function dispatchSonnerHover(
  list: HTMLElement,
  type: "mouseover" | "mouseout",
) {
  list.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      relatedTarget: document.body,
    }),
  );
}

/**
 * Sonner renders the toast `<li>` with no role. Error toasts interrupt,
 * so the node itself is an alert. The host section stays polite.
 */
function useCaptainErrorToastRole() {
  useEffect(() => {
    const apply = () => {
      for (const node of document.querySelectorAll(
        "[data-sonner-toast][data-type='error']",
      )) {
        if (node.getAttribute("role") !== "alert") {
          node.setAttribute("role", "alert");
        }
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-type"],
    });
    return () => observer.disconnect();
  }, []);
}

/**
 * Sonner pauses auto-close on hover (`expanded`) or while a pointer is down.
 * Coarse pointers have no hover, and iOS fires a compatibility mouseleave after
 * pointerup — own the hold until the next tap outside so the timer stays frozen.
 */
function useCaptainToastTouchHold() {
  useEffect(() => {
    const coarse = window.matchMedia(CAPTAIN_TOAST_COARSE_POINTER_MQ);
    let heldList: HTMLElement | null = null;

    const setHeld = (list: HTMLElement) => {
      if (heldList && heldList !== list) {
        heldList.removeAttribute(CAPTAIN_TOAST_HELD_ATTR);
      }
      heldList = list;
      list.setAttribute(CAPTAIN_TOAST_HELD_ATTR, "");
      dispatchSonnerHover(list, "mouseover");
    };

    const release = () => {
      if (!heldList) return;
      const list = heldList;
      list.removeAttribute(CAPTAIN_TOAST_HELD_ATTR);
      heldList = null;
      dispatchSonnerHover(list, "mouseout");
    };

    const onPointerDown = (event: Event) => {
      if (!coarse.matches) return;
      const list = captainToastListFromEventTarget(event.target);
      if (list) {
        setHeld(list);
        return;
      }
      release();
    };

    const onCompatLeave = (event: Event) => {
      if (
        !captainToastShouldSwallowLeave({
          held: heldList != null,
          list: heldList,
          target: event.target,
        })
      ) {
        return;
      }
      event.stopPropagation();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("mouseleave", onCompatLeave, true);
    document.addEventListener("mouseout", onCompatLeave, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("mouseleave", onCompatLeave, true);
      document.removeEventListener("mouseout", onCompatLeave, true);
      if (heldList) heldList.removeAttribute(CAPTAIN_TOAST_HELD_ATTR);
    };
  }, []);
}

/**
 * Close/undo/redo controls keep their pointerdown so a press lands while the
 * toast slides in. Registered after the touch-hold hook: both listen on
 * document in capture phase, so the hold still sees the event first.
 */
function useCaptainToastControlGuard() {
  useEffect(() => captainToastInstallControlGuard(document), []);
}

/** Width of an open right-hand sheet (desktop), read by the toast offset. */
const SHEET_CLEAR_VAR = "--captain-toast-sheet-clear";
const OPEN_SHEET_SELECTOR =
  "[data-slot='sheet-content']:not([data-ending-style])";

/**
 * Publish the open right sheet's width on desktop, the height of banners above
 * the header, and the phone sheet handle clearance.
 */
function useCaptainToastSheetClearance() {
  useEffect(() => {
    const root = document.documentElement;
    const desktop = window.matchMedia("(min-width: 768px)");
    let frame = 0;
    let observed = new Set<Element>();

    const publish = (name: string, value: number) => {
      const px = `${String(value)}px`;
      if (root.style.getPropertyValue(name) !== px) {
        root.style.setProperty(name, px);
      }
    };

    const measure = () => {
      frame = 0;
      const sheet = document.querySelector<HTMLElement>(OPEN_SHEET_SELECTOR);
      let clear = 0;
      if (sheet && desktop.matches && sheet.dataset.side === "right") {
        // Width, not left edge: stays right while the sheet slides in.
        clear = Math.round(sheet.getBoundingClientRect().width);
      }
      publish(SHEET_CLEAR_VAR, clear);

      const banners = Array.from(
        document.querySelectorAll<HTMLElement>("[data-captain-toast-banner]"),
      );
      const bannerHeight = captainToastBannerHeight(document);
      publish(CAPTAIN_TOAST_BANNER_HEIGHT_VAR, bannerHeight);

      const mobile = !desktop.matches;
      const sheets = mobile
        ? Array.from(
            document.querySelectorAll<HTMLElement>(OPEN_SHEET_SELECTOR),
          )
        : [];
      publish(
        CAPTAIN_TOAST_SHEET_TOP_VAR,
        mobile ? captainToastSheetTop(document, bannerHeight) : 0,
      );

      const targets = new Set<Element>([...banners, ...sheets]);
      for (const el of observed) {
        if (!targets.has(el)) resizeObserver?.unobserve(el);
      }
      for (const el of targets) {
        if (!observed.has(el)) resizeObserver?.observe(el);
      }
      observed = targets;
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);

    measure();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-ending-style",
        "data-starting-style",
        "data-side",
        "data-removed",
        "data-keyboard-open",
      ],
    });
    window.addEventListener("resize", schedule);
    desktop.addEventListener("change", schedule);
    document.addEventListener("transitionend", onSheetEnd, true);
    document.addEventListener("animationend", onSheetEnd, true);
    function onSheetEnd(event: Event) {
      if (
        event.target instanceof Element &&
        event.target.matches("[data-slot='sheet-content']")
      ) {
        schedule();
      }
    }
    resizeObserver?.observe(document.body);
    observed.add(document.body);

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", schedule);
      desktop.removeEventListener("change", schedule);
      document.removeEventListener("transitionend", onSheetEnd, true);
      document.removeEventListener("animationend", onSheetEnd, true);
      if (frame) window.cancelAnimationFrame(frame);
      root.style.removeProperty(SHEET_CLEAR_VAR);
      root.style.removeProperty(CAPTAIN_TOAST_BANNER_HEIGHT_VAR);
      root.style.removeProperty(CAPTAIN_TOAST_SHEET_TOP_VAR);
    };
  }, []);
}

/**
 * Westara toast host — calm signal-panel surface, no Sonner richColors.
 * Durations / close policy: lib/captain/toast/captain-toast.ts
 * Desktop: top right, left of an open sheet. Phone: top center, below the
 * header and safe area, also while a sheet is open.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useCaptainThemeContext();
  const t = useTranslations("common");
  const expandOnMobile = useMatchesMedia(CAPTAIN_TOAST_MOBILE_MQ);
  useCaptainToastTouchHold();
  useCaptainToastControlGuard();
  useCaptainErrorToastRole();
  useCaptainToastSheetClearance();

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group captain-toaster"
      position={expandOnMobile ? "top-center" : "top-right"}
      visibleToasts={CAPTAIN_TOAST_VISIBLE}
      gap={CAPTAIN_TOAST_GAP_PX}
      offset={{
        top: CAPTAIN_TOAST_TOP_OFFSET,
        right: `calc(${CAPTAIN_TOAST_OFFSET_PX}px + var(${SHEET_CLEAR_VAR}, 0px))`,
        left: CAPTAIN_TOAST_OFFSET_PX,
      }}
      mobileOffset={{
        top: CAPTAIN_TOAST_MOBILE_TOP_OFFSET,
        right: CAPTAIN_TOAST_OFFSET_PX,
        left: CAPTAIN_TOAST_OFFSET_PX,
      }}
      expand={expandOnMobile}
      closeButton={false}
      duration={CAPTAIN_TOAST_DURATION_MS.message}
      icons={{
        success: (
          <Check className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
        ),
        info: (
          <Info className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
        ),
        warning: (
          <CircleAlert
            className="size-3.5 shrink-0"
            strokeWidth={2}
            aria-hidden
          />
        ),
        error: (
          <X className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
        ),
        loading: (
          <Loader2
            className="size-3.5 shrink-0 animate-spin"
            strokeWidth={2}
            aria-hidden
          />
        ),
      }}
      toastOptions={{
        closeButtonAriaLabel: t("undo.dismissAria"),
        classNames: {
          toast: "cn-toast captain-toast",
          title: "captain-toast-title",
          description: "captain-toast-description",
          icon: "captain-toast-icon",
          closeButton: "captain-toast-close",
          actionButton: "captain-toast-action",
          cancelButton: "captain-toast-cancel",
          success: "captain-toast--success",
          error: "captain-toast--error",
          warning: "captain-toast--warning",
          info: "captain-toast--info",
          loading: "captain-toast--loading",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

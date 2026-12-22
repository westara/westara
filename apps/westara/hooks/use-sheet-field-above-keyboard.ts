"use client";

import { type FocusEvent, useEffect, useRef } from "react";

import { sheetFieldScrollDelta } from "@/lib/captain/budget/budget-sheet-field-scroll-shared";

const SCROLLER_SELECTOR = ".budget-sheet-form, .budget-form-body";

/** Move the sheet's own scroller. Do not scroll the page behind the sheet. */
export function scrollFocusedSheetField(field: HTMLElement) {
  const target = field.closest(".budget-form-field");
  const node = target instanceof HTMLElement ? target : field;
  const scroller = node.closest(SCROLLER_SELECTOR);
  if (!(scroller instanceof HTMLElement)) return;
  const fieldRect = node.getBoundingClientRect();
  const scrollerRect = scroller.getBoundingClientRect();
  const delta = sheetFieldScrollDelta({
    fieldTop: fieldRect.top,
    fieldBottom: fieldRect.bottom,
    scrollerTop: scrollerRect.top,
    scrollerBottom: scrollerRect.bottom,
  });
  if (delta !== 0) scroller.scrollTop += delta;
}

/**
 * Keep the focused booking field in the sheet body after the keyboard opens.
 * The keyboard shortens the sheet on a later frame, so follow visualViewport.
 */
export function useSheetFieldAboveKeyboard() {
  const fieldRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const follow = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const field = fieldRef.current;
          if (!field || document.activeElement !== field) return;
          scrollFocusedSheetField(field);
        });
      });
    };
    viewport.addEventListener("resize", follow);
    viewport.addEventListener("scroll", follow);
    return () => {
      viewport.removeEventListener("resize", follow);
      viewport.removeEventListener("scroll", follow);
    };
  }, []);

  return {
    onFocus(event: FocusEvent<HTMLTextAreaElement>) {
      const field = event.currentTarget;
      fieldRef.current = field;
      requestAnimationFrame(() => scrollFocusedSheetField(field));
    },
    onBlur(event: FocusEvent<HTMLTextAreaElement>) {
      if (fieldRef.current === event.currentTarget) fieldRef.current = null;
    },
  };
}

"use client";

import { useSyncExternalStore } from "react";

import {
  APP_THEME_PALETTE_DEFAULT,
  type AppThemePaletteId,
  appThemePaletteAttribute,
  buildAppThemePaletteCookie,
  parseAppThemePalette,
} from "@/lib/captain/theme/app-palette-shared";

const PALETTE_CHANGE_EVENT = "captain-palette-change";

function readPalette(): AppThemePaletteId {
  if (typeof document === "undefined") return APP_THEME_PALETTE_DEFAULT;
  return parseAppThemePalette(document.documentElement.dataset.palette);
}

function subscribePalette(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PALETTE_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(PALETTE_CHANGE_EVENT, onChange);
}

/** The palette `<html>` is painted in; follows a change at once. */
export function useAppThemePalette(): AppThemePaletteId {
  return useSyncExternalStore(
    subscribePalette,
    readPalette,
    () => APP_THEME_PALETTE_DEFAULT,
  );
}

/** Applies a palette at once and remembers it on this device. */
export function applyAppThemePalette(palette: AppThemePaletteId): void {
  const root = document.documentElement;
  const attribute = appThemePaletteAttribute(palette);
  if (attribute) root.dataset.palette = attribute;
  else delete root.dataset.palette;
  // biome-ignore lint/suspicious/noDocumentCookie: one first-party preference cookie, read by the root layout on the next request.
  document.cookie = buildAppThemePaletteCookie(
    palette,
    window.location.protocol === "https:",
  );
  window.dispatchEvent(new Event(PALETTE_CHANGE_EVENT));
}

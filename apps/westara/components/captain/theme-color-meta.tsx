"use client";

import { useEffect } from "react";

import { useAppThemePalette } from "@/lib/captain/theme/app-palette-client";
import type { AppThemePaletteId } from "@/lib/captain/theme/app-palette-shared";
import {
  CAPTAIN_THEME_COLOR_META_ATTR,
  resolveCaptainThemeColor,
} from "@/lib/captain/theme/theme-color-shared";
import type { CaptainResolvedTheme } from "@/lib/captain/theme/theme-preference-shared";
import { useCaptainThemeContext } from "@/providers/captain-theme-context";

/**
 * Inserts a fresh unconditional `<meta name="theme-color">` node ahead of any
 * SSR/media-scoped `theme-color` tags so:
 * 1. Browsers pick the resolved app theme even when OS and app schemes differ
 *    (HTML tree-order rule: first matching `theme-color` wins).
 * 2. Replacing the node forces WebKit/Safari to re-evaluate and repaint the
 *    browser chrome immediately (in-place `.content` edits are often ignored).
 * 3. Next.js/React-managed SSR `<meta>` nodes are never mutated or removed.
 */
export function syncCaptainThemeColorMeta(
  doc: Document,
  resolvedTheme: CaptainResolvedTheme,
  palette: AppThemePaletteId,
): HTMLMetaElement | null {
  const head = doc.head;
  if (!head) return null;

  for (const stale of head.querySelectorAll<HTMLMetaElement>(
    `meta[name="theme-color"][${CAPTAIN_THEME_COLOR_META_ATTR}="true"]`,
  )) {
    stale.remove();
  }

  const meta = doc.createElement("meta");
  meta.name = "theme-color";
  meta.content = resolveCaptainThemeColor(resolvedTheme, palette);
  meta.setAttribute(CAPTAIN_THEME_COLOR_META_ATTR, "true");

  const firstExisting = head.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (firstExisting && firstExisting.parentNode === head) {
    head.insertBefore(meta, firstExisting);
  } else {
    head.appendChild(meta);
  }

  return meta;
}

/** Keeps `meta[name=theme-color]` in sync with the resolved theme and palette. */
export function CaptainThemeColorMeta() {
  const { resolvedTheme, mounted } = useCaptainThemeContext();
  const palette = useAppThemePalette();

  useEffect(() => {
    if (!mounted) return;
    const meta = syncCaptainThemeColorMeta(document, resolvedTheme, palette);
    return () => {
      meta?.remove();
    };
  }, [mounted, resolvedTheme, palette]);

  return null;
}

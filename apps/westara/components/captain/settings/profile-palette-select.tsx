"use client";

import { useId, useSyncExternalStore } from "react";

import {
  APP_THEME_PALETTE_DEFAULT,
  APP_THEME_PALETTE_IDS,
  APP_THEME_PALETTE_NAMES,
  APP_THEME_PALETTE_SWATCHES,
  type AppThemePaletteId,
  appThemePaletteAttribute,
  buildAppThemePaletteCookie,
  parseAppThemePalette,
} from "@/lib/captain/theme/app-palette-shared";
import { cn } from "@/lib/utils";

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

/**
 * Profil → Farbpalette (2026-12-21): Espresso (today's look, the
 * default), Kakaobohne and Blau, each with a small day | night preview.
 * Real radio buttons, so arrows, Tab and screen readers work as usual.
 */
export function ProfilePaletteSelect({
  legend,
  defaultLabel,
  nameFor,
}: {
  /** Names the group for screen readers (the row shows it visibly). */
  legend: string;
  /** „Standard“ after the default palette's name. */
  defaultLabel: string;
  /** The palette's name in the reader's language; German names otherwise. */
  nameFor?: (id: AppThemePaletteId) => string;
}) {
  const name = useId();
  const current = useSyncExternalStore(
    subscribePalette,
    readPalette,
    () => APP_THEME_PALETTE_DEFAULT,
  );

  return (
    <fieldset className="profile-palette">
      <legend className="sr-only">{legend}</legend>
      {APP_THEME_PALETTE_IDS.map((id) => {
        const swatches = APP_THEME_PALETTE_SWATCHES[id];
        const checked = current === id;
        return (
          <label
            key={id}
            className={cn(
              "profile-palette__option",
              checked && "profile-palette__option--checked",
            )}
          >
            <input
              type="radio"
              name={name}
              value={id}
              checked={checked}
              onChange={() => applyAppThemePalette(id)}
              className="profile-palette__input"
            />
            <span className="profile-palette__preview" aria-hidden="true">
              {(["light", "dark"] as const).map((mode) => {
                const [page, card, ink, gold] = swatches[mode];
                return (
                  <span
                    key={mode}
                    className="profile-palette__half"
                    style={{ background: page }}
                  >
                    <span
                      className="profile-palette__card"
                      style={{ background: card }}
                    >
                      <span
                        className="profile-palette__ink"
                        style={{ background: ink }}
                      />
                      <span
                        className="profile-palette__gold"
                        style={{ background: gold }}
                      />
                    </span>
                  </span>
                );
              })}
            </span>
            <span className="profile-palette__name">
              {nameFor ? nameFor(id) : APP_THEME_PALETTE_NAMES[id]}
              {id === APP_THEME_PALETTE_DEFAULT ? (
                <span className="profile-palette__default">{defaultLabel}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

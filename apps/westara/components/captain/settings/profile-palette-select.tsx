"use client";

import { useId } from "react";

import {
  applyAppThemePalette,
  useAppThemePalette,
} from "@/lib/captain/theme/app-palette-client";
import {
  APP_THEME_PALETTE_DEFAULT,
  APP_THEME_PALETTE_IDS,
  APP_THEME_PALETTE_NAMES,
  APP_THEME_PALETTE_SWATCHES,
  type AppThemePaletteId,
} from "@/lib/captain/theme/app-palette-shared";
import { cn } from "@/lib/utils";

/**
 * Profil → Farbpalette (2026-12-21): Espresso (today's look, the
 * default) and the other palettes, each with a small day | night preview.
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
  const current = useAppThemePalette();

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

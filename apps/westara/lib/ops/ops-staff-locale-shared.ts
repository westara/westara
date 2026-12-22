/** Ops runs in German and English only. Anything else is English. */

export type OpsStaffLocale = "en" | "de";

export function opsStaffLocale(
  locale: string | null | undefined,
): OpsStaffLocale {
  const base = locale?.trim().toLowerCase().split("-")[0];
  return base === "de" ? "de" : "en";
}

/** Counts stay European in both staff languages (`900.000`). */
export function formatOpsEuNumber(value: number): string {
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(
    value,
  );
}

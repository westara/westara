import { LOGBOOK_RECONCILE_QTY_EPSILON } from "@/lib/captain/reports/logbook-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

export type FleetReconcileQuantityHintTranslator = (
  key: "reconcile.noLogbookEvents" | "reconcile.quantityMismatch",
  values?: Record<string, string | number>,
) => string;

export function fleetReconcileQuantityHint(
  translate: FleetReconcileQuantityHintTranslator,
  formatLocale: string,
  input: {
    fleetQuantity: number;
    logbookNetQuantity: number;
    hasLogbookEvents: boolean;
  },
): { tone: "info" | "warn" | "ok"; message: string } | null {
  const { fleetQuantity, logbookNetQuantity, hasLogbookEvents } = input;
  if (!hasLogbookEvents && fleetQuantity > LOGBOOK_RECONCILE_QTY_EPSILON) {
    return {
      tone: "warn",
      message: translate("reconcile.noLogbookEvents"),
    };
  }
  if (!hasLogbookEvents) return null;

  const delta = Math.abs(fleetQuantity - logbookNetQuantity);
  if (delta <= LOGBOOK_RECONCILE_QTY_EPSILON) return null;

  return {
    tone: "warn",
    message: translate("reconcile.quantityMismatch", {
      fleetQuantity: fleetQuantity.toLocaleString(
        numberFormatLocale(formatLocale),
      ),
      logbookNetQuantity: logbookNetQuantity.toLocaleString(
        numberFormatLocale(formatLocale),
      ),
    }),
  };
}

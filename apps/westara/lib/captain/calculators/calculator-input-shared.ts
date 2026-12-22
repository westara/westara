import {
  parseGermanMoneyInput,
  parseGermanNumberInput,
} from "@/lib/captain/core/number-input-shared";

/**
 * Amount typed in a calculator money field. The field writes its value back
 * with thousands dots on blur (`36.000`), so it must be read as money:
 * `parseGermanNumberInput("36.000")` is 36, a thousand times too small.
 */
export function parseCalculatorAmount(value: string): number | null {
  return parseGermanMoneyInput(value);
}

/** Rate, share or years typed in a calculator number field (`7,45`). */
export function parseCalculatorNumber(value: string): number | null {
  return parseGermanNumberInput(value);
}

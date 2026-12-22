/** Testable tooltip / aria lines for the position price overlay. */

export type PositionChartOverlayCopyTranslator = (
  key:
    | "sheet.chartEventLine"
    | "sheet.chartEventLineNoPrice"
    | "sheet.chartMarkAria",
  values?: Record<string, string | number>,
) => string;

export function positionChartEventLine(
  translate: PositionChartOverlayCopyTranslator,
  input: {
    typeLabel: string;
    quantity: string;
    price: string | null;
  },
): string {
  if (input.price) {
    return translate("sheet.chartEventLine", {
      type: input.typeLabel,
      quantity: input.quantity,
      price: input.price,
    });
  }
  return translate("sheet.chartEventLineNoPrice", {
    type: input.typeLabel,
    quantity: input.quantity,
  });
}

export function positionChartMarkAria(
  translate: PositionChartOverlayCopyTranslator,
  input: { typeLabel: string; date: string },
): string {
  return translate("sheet.chartMarkAria", {
    type: input.typeLabel,
    date: input.date,
  });
}

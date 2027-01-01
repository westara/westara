/**
 * Print palette and type scale of the report PDFs. Fixed Chocolate values:
 * a report looks the same whatever theme the captain has on screen.
 */

export type PdfRgb = readonly [number, number, number];

function rgb(hex: string): PdfRgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export const PDF_COLOR = {
  ground: rgb("#FFFBF5"),
  tile: rgb("#FAF4EA"),
  tableHead: rgb("#F2E8D8"),
  ink: rgb("#2B1B10"),
  muted: rgb("#5A4636"),
  hairline: rgb("#E6DCCB"),
  /** The page-1 header hairline only. Never text, never bars. */
  gold: rgb("#D4AF37"),
  /** Signed deltas. Never on `tableHead` (contrast). */
  gain: rgb("#1F7A4C"),
  loss: rgb("#9A4A3C"),
  /** Bitcoin only, always with an `ink` outline. */
  bitcoin: rgb("#F7931A"),
} as const satisfies Record<string, PdfRgb>;

/** Series colours in fixed order. "Other" is always the last one. */
export const PDF_SERIES = {
  terracotta: rgb("#97533B"),
  umber: rgb("#81664B"),
  blue: rgb("#355B97"),
  teal: rgb("#2F746B"),
  plum: rgb("#734F87"),
  rose: rgb("#964A61"),
  other: rgb("#5A4636"),
} as const satisfies Record<string, PdfRgb>;

/** Hatch keeps series apart on a black-and-white printer. */
export type PdfHatch = "none" | "diagonal" | "horizontal" | "cross";

export type PdfFill = {
  color: PdfRgb;
  hatch: PdfHatch;
  /** Hatch line colour. Defaults to the page ground. */
  hatchColor?: PdfRgb;
  /** Bitcoin carries a 0.25 pt cacao outline. */
  outline?: boolean;
};

const SERIES_ORDER: readonly PdfFill[] = [
  { color: PDF_SERIES.terracotta, hatch: "none" },
  { color: PDF_SERIES.umber, hatch: "diagonal" },
  { color: PDF_SERIES.blue, hatch: "none" },
  { color: PDF_SERIES.teal, hatch: "horizontal" },
  { color: PDF_SERIES.plum, hatch: "none" },
  { color: PDF_SERIES.rose, hatch: "diagonal" },
];

export const PDF_FILL_OTHER: PdfFill = {
  color: PDF_SERIES.other,
  hatch: "cross",
};
export const PDF_FILL_BTC: PdfFill = {
  color: PDF_COLOR.bitcoin,
  hatch: "none",
  outline: true,
};
/** Bitcoin XBT: the same orange, hatched, so the two coins stay apart. */
export const PDF_FILL_XBT: PdfFill = {
  color: PDF_COLOR.bitcoin,
  hatch: "diagonal",
  hatchColor: PDF_COLOR.ink,
  outline: true,
};
export const PDF_FILL_GAIN: PdfFill = { color: PDF_COLOR.gain, hatch: "none" };
export const PDF_FILL_LOSS: PdfFill = {
  color: PDF_COLOR.loss,
  hatch: "diagonal",
};

/** Fill for series `index`; everything past the six colours is "Other". */
export function pdfSeriesFill(index: number): PdfFill {
  return SERIES_ORDER[index] ?? PDF_FILL_OTHER;
}

export const PDF_PAGE = {
  width: 210,
  height: 297,
  margin: 16,
  /** First baseline zone under the running header on pages 2+. */
  continuedTop: 27,
  /** Content ends here; the footer sits below. */
  contentBottom: 274,
  footerRule: 279,
  /** Two footer lines; the lower one keeps 10 mm to the paper edge. */
  footerLine1: 283,
  footerLine2: 286.4,
} as const;

export const PDF_CONTENT_WIDTH = PDF_PAGE.width - PDF_PAGE.margin * 2;
export const PDF_RIGHT = PDF_PAGE.width - PDF_PAGE.margin;

export type PdfTextStyle = {
  face: "serif" | "sans";
  weight: "normal" | "bold";
  /** Points. Nothing in a report goes below 7. */
  size: number;
  /** Line height in millimetres. */
  leading: number;
  /** The Westara name: always the serif, in every language. */
  brand?: true;
};

export const PDF_TEXT = {
  wordmark: {
    face: "serif",
    weight: "bold",
    size: 14.8,
    leading: 6,
    brand: true,
  },
  wordmarkSmall: {
    face: "serif",
    weight: "bold",
    size: 11.1,
    leading: 5,
    brand: true,
  },
  title: { face: "serif", weight: "bold", size: 21, leading: 8.4 },
  verdict: { face: "serif", weight: "normal", size: 13, leading: 5.8 },
  hero: { face: "serif", weight: "bold", size: 28, leading: 11 },
  heading: { face: "serif", weight: "bold", size: 12.5, leading: 5.4 },
  kpi: { face: "serif", weight: "bold", size: 13, leading: 5.4 },
  body: { face: "sans", weight: "normal", size: 9.2, leading: 4.4 },
  bodyBold: { face: "sans", weight: "bold", size: 9.2, leading: 4.4 },
  label: { face: "sans", weight: "normal", size: 8.2, leading: 3.7 },
  labelBold: { face: "sans", weight: "bold", size: 8.2, leading: 3.7 },
  note: { face: "sans", weight: "normal", size: 7.4, leading: 3.4 },
  noteBold: { face: "sans", weight: "bold", size: 7.4, leading: 3.4 },
  footer: { face: "sans", weight: "normal", size: 7, leading: 3.4 },
} as const satisfies Record<string, PdfTextStyle>;

export const PDF_MIN_TEXT_PT = 7;

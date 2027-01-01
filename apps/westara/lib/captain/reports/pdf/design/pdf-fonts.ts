/** Source Serif 4 and Source Sans 3 for the report PDFs, embedded per document. */

import {
  PDF_COLOR,
  type PdfRgb,
  type PdfTextStyle,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";

import type { CaptainLocale } from "@/lib/i18n/config";

export type JsPdfDoc = import("jspdf").jsPDF;

export const PDF_FONT_SERIF = "SourceSerif4";
export const PDF_FONT_SANS = "SourceSans3";

type FontFile = {
  file: string;
  family: string;
  style: "normal" | "bold";
  data: string;
};

let fontFiles: Promise<FontFile[]> | null = null;

/** The four files are fetched once, with the first report of a session. */
function loadFontFiles(): Promise<FontFile[]> {
  fontFiles ??= Promise.all([
    import("./fonts/source-serif-4-regular-data"),
    import("./fonts/source-serif-4-semibold-data"),
    import("./fonts/source-sans-3-regular-data"),
    import("./fonts/source-sans-3-semibold-data"),
  ])
    .then(([serif, serifBold, sans, sansBold]): FontFile[] => [
      {
        file: "SourceSerif4-Regular.ttf",
        family: PDF_FONT_SERIF,
        style: "normal",
        data: serif.default,
      },
      {
        file: "SourceSerif4-Semibold.ttf",
        family: PDF_FONT_SERIF,
        style: "bold",
        data: serifBold.default,
      },
      {
        file: "SourceSans3-Regular.ttf",
        family: PDF_FONT_SANS,
        style: "normal",
        data: sans.default,
      },
      {
        file: "SourceSans3-SemiBold.ttf",
        family: PDF_FONT_SANS,
        style: "bold",
        data: sansBold.default,
      },
    ])
    .catch((error: unknown) => {
      // A failed chunk load must not stick: the next export tries again.
      fontFiles = null;
      throw error;
    });
  return fontFiles;
}

/**
 * The Greek letters of Source Serif 4 are slanted, next to upright digits and
 * Latin letters. Greek reports set their headings in the sans instead.
 */
const sansHeadings = new WeakSet<JsPdfDoc>();

export async function registerReportPdfFonts(
  doc: JsPdfDoc,
  locale: CaptainLocale,
): Promise<void> {
  if (locale === "el") sansHeadings.add(doc);
  for (const font of await loadFontFiles()) {
    doc.addFileToVFS(font.file, font.data);
    doc.addFont(font.file, font.family, font.style);
  }
  doc.setFont(PDF_FONT_SANS, "normal");
}

export function setPdfColor(
  doc: JsPdfDoc,
  kind: "text" | "draw" | "fill",
  color: PdfRgb,
): void {
  if (kind === "text") doc.setTextColor(color[0], color[1], color[2]);
  else if (kind === "draw") doc.setDrawColor(color[0], color[1], color[2]);
  else doc.setFillColor(color[0], color[1], color[2]);
}

export function setPdfText(
  doc: JsPdfDoc,
  style: PdfTextStyle,
  color: PdfRgb = PDF_COLOR.ink,
): void {
  const serif =
    style.face === "serif" && (style.brand || !sansHeadings.has(doc));
  doc.setFont(serif ? PDF_FONT_SERIF : PDF_FONT_SANS, style.weight);
  doc.setFontSize(style.size);
  setPdfColor(doc, "text", color);
}

/** What to print when the active face has no glyph for a character. */
const GLYPH_FALLBACK: Record<string, string> = {
  "\u202F": "\u00A0",
  "\u2007": "\u00A0",
  "\u2002": " ",
  "\u2003": " ",
  "\u2009": " ",
  "\u200A": "",
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "\u2013",
  "\u2212": "-",
  "\u2206": "\u0394",
  "\u20BF": "BTC",
  "\u2192": "\u203A",
  "\u2190": "\u2039",
  "\u2248": "~",
  "\u2264": "<",
  "\u2265": ">",
  "\u2030": "%",
};

type GlyphLookup = { characterToGlyph?: (code: number) => number };

function activeGlyphLookup(doc: JsPdfDoc): GlyphLookup | null {
  const font = doc.getFont() as unknown as { metadata?: GlyphLookup };
  return typeof font.metadata?.characterToGlyph === "function"
    ? font.metadata
    : null;
}

/**
 * Text the active face can print. Known gaps get a stand-in, accents fall back
 * to their base letter, and emoji (payee names carry them) are left out, so a
 * page never shows an empty glyph box.
 */
export function fitPdfText(doc: JsPdfDoc, text: string): string {
  const lookup = activeGlyphLookup(doc);
  const clean = text
    .replace(/[\u200B-\u200D\u2060\uFEFF]|\uFE0E|\uFE0F/g, "")
    // A minus before an amount is a real minus, as wide as the plus.
    .replace(/(^|[\s(\u00A0])-(?=[\d\p{Sc}])/gu, "$1\u2212");
  if (!lookup) return clean;
  const has = (value: string) =>
    [...value].every(
      (char) => (lookup.characterToGlyph?.(char.codePointAt(0) ?? 0) ?? 0) > 0,
    );
  let out = "";
  for (const char of clean) {
    if (char === "\n" || has(char)) {
      out += char;
      continue;
    }
    const stand = GLYPH_FALLBACK[char];
    if (stand != null) {
      out += stand;
      continue;
    }
    const base = char.normalize("NFKD").replace(/\p{M}/gu, "");
    if (base && base !== char && has(base)) out += base;
  }
  return out.replace(/ {2,}/g, " ").trim();
}

export function pdfTextWidth(
  doc: JsPdfDoc,
  text: string,
  style: PdfTextStyle,
): number {
  setPdfText(doc, style);
  return doc.getTextWidth(fitPdfText(doc, text));
}

/** Break `text` into lines no wider than `width`. */
export function wrapPdfText(
  doc: JsPdfDoc,
  text: string,
  style: PdfTextStyle,
  width: number,
): string[] {
  setPdfText(doc, style);
  const lines: string[] = [];
  for (const paragraph of fitPdfText(doc, text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && doc.getTextWidth(next) > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** One line; cut with an ellipsis when it does not fit. */
export function clipPdfText(
  doc: JsPdfDoc,
  text: string,
  style: PdfTextStyle,
  width: number,
): string {
  setPdfText(doc, style);
  const fitted = fitPdfText(doc, text);
  if (doc.getTextWidth(fitted) <= width) return fitted;
  const chars = [...fitted];
  while (chars.length > 1) {
    chars.pop();
    const cut = `${chars.join("").trimEnd()}…`;
    if (doc.getTextWidth(cut) <= width) return cut;
  }
  return chars.join("");
}

export type PdfTextOptions = {
  color?: PdfRgb;
  align?: "left" | "right" | "center";
  /** Clip to this width (one line). */
  maxWidth?: number;
};

/** Draw one line with its baseline at `y`. Returns the printed width. */
export function drawPdfText(
  doc: JsPdfDoc,
  text: string,
  x: number,
  y: number,
  style: PdfTextStyle,
  options: PdfTextOptions = {},
): number {
  const line =
    options.maxWidth == null
      ? null
      : clipPdfText(doc, text, style, options.maxWidth);
  setPdfText(doc, style, options.color ?? PDF_COLOR.ink);
  const printed = line ?? fitPdfText(doc, text);
  if (printed) doc.text(printed, x, y, { align: options.align ?? "left" });
  return doc.getTextWidth(printed);
}

/** Page flow for the report PDFs: one cursor, shared page breaks, page ground. */

import {
  type JsPdfDoc,
  registerReportPdfFonts,
  setPdfColor,
} from "@/lib/captain/reports/pdf/design/pdf-fonts";
import {
  PDF_COLOR,
  PDF_PAGE,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import type { CaptainLocale } from "@/lib/i18n/config";

export type ReportPdfLayout = {
  doc: JsPdfDoc;
  /** Top edge of the next block, in millimetres. */
  y: number;
  /** Start a new page unless `needMm` still fits. True when a page was added. */
  ensureRoom: (needMm: number) => boolean;
  /** Millimetres left above the footer. */
  room: () => number;
  /** Always start a new page. */
  newPage: () => void;
  /** Space after each block, in millimetres. */
  gap: number;
};

function paintGround(doc: JsPdfDoc): void {
  setPdfColor(doc, "fill", PDF_COLOR.ground);
  doc.rect(0, 0, PDF_PAGE.width, PDF_PAGE.height, "F");
}

const GAP = 7;
/** Used when it saves a nearly empty last page. */
export const PDF_COMPACT_GAP = 4.4;

export async function createReportPdfLayout(
  locale: CaptainLocale,
  gap = GAP,
): Promise<ReportPdfLayout> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  await registerReportPdfFonts(doc, locale);
  paintGround(doc);
  // Every later page, whoever adds it, gets the ground before its content.
  (
    doc.internal as unknown as {
      events: { subscribe: (topic: string, run: () => void) => void };
    }
  ).events.subscribe("addPage", () => paintGround(doc));

  const layout: ReportPdfLayout = {
    doc,
    y: PDF_PAGE.margin,
    gap,
    room: () => PDF_PAGE.contentBottom - layout.y,
    newPage: () => {
      doc.addPage();
      layout.y = PDF_PAGE.continuedTop;
    },
    ensureRoom: (needMm) => {
      // A block taller than a page starts where it is; it cannot fit anywhere.
      const pageRoom = PDF_PAGE.contentBottom - PDF_PAGE.continuedTop;
      if (needMm <= layout.room() || needMm > pageRoom) return false;
      if (layout.y <= PDF_PAGE.continuedTop) return false;
      layout.newPage();
      return true;
    },
  };
  return layout;
}

export type PdfTablePlanInput = {
  /** Height of every body row, in order. */
  rowHeights: readonly number[];
  headHeight: number;
  /** Totals row; it always stays with the last body rows. */
  footHeight: number;
  /** Room on the current page and on a fresh one. */
  firstRoom: number;
  pageRoom: number;
  /** Rows that must stay together at the start and at the end. */
  minRows?: number;
};

/**
 * Split table rows over pages. Rows never split; a page never ends or starts
 * with fewer than `minRows`; the totals row stays with the last rows. The first
 * entry may be 0: the table then starts on a new page.
 */
export function planTablePages(input: PdfTablePlanInput): number[] {
  const { rowHeights, headHeight, footHeight, firstRoom, pageRoom } = input;
  const count = rowHeights.length;
  const minRows = Math.min(input.minRows ?? 3, count);
  const pages: number[] = [];
  let index = 0;
  let room = firstRoom;
  while (index < count) {
    let used = headHeight;
    let taken = 0;
    while (index + taken < count) {
      const height = rowHeights[index + taken] ?? 0;
      const isLast = index + taken === count - 1;
      if (used + height + (isLast ? footHeight : 0) > room) break;
      used += height;
      taken += 1;
    }
    const left = count - index - taken;
    // Leave enough rows for the next page to look like a table.
    if (left > 0 && left < minRows)
      taken = Math.max(0, taken - (minRows - left));
    if (left > 0 && taken < minRows) {
      if (pages.length === 0 && room < pageRoom) {
        pages.push(0);
        room = pageRoom;
        continue;
      }
      taken = Math.max(1, taken);
    }
    pages.push(taken);
    index += taken;
    room = pageRoom;
  }
  return pages;
}

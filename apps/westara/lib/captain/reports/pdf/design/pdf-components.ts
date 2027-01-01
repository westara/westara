/** Shared blocks of every report PDF: header, verdict, figures, tables, footer. */

import {
  drawHairline,
  drawSparkline,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  drawPdfText,
  fitPdfText,
  type JsPdfDoc,
  PDF_FONT_SANS,
  pdfTextWidth,
  setPdfColor,
  setPdfText,
  wrapPdfText,
} from "@/lib/captain/reports/pdf/design/pdf-fonts";
import {
  createReportPdfLayout,
  PDF_COMPACT_GAP,
  planTablePages,
  type ReportPdfLayout,
} from "@/lib/captain/reports/pdf/design/pdf-layout";
import { WESTARA_MARK_256_DATA_URL } from "@/lib/captain/reports/pdf/design/pdf-mark-data";
import {
  PDF_COLOR,
  PDF_CONTENT_WIDTH,
  PDF_PAGE,
  PDF_RIGHT,
  PDF_SERIES,
  PDF_TEXT,
  type PdfRgb,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import {
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  reportPdfFormatGeneratedAt,
  reportPdfFormatPageOf,
  reportPdfFormatRef,
  reportPdfFormatShowingOf,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

const LEFT = PDF_PAGE.margin;

export type PdfTone = "gain" | "loss" | "none";

export function pdfToneOf(value: number | null | undefined): PdfTone {
  if (value == null || !Number.isFinite(value) || value === 0) return "none";
  return value > 0 ? "gain" : "loss";
}

function toneColor(tone: PdfTone | undefined, fallback: PdfRgb): PdfRgb {
  if (tone === "gain") return PDF_COLOR.gain;
  if (tone === "loss") return PDF_COLOR.loss;
  return fallback;
}

/** The crane fills this part of the square PNG (alpha bounds, 256 px file). */
const MARK_BOX = { left: 0.117, bottom: 0.719 };

/** Mark and wordmark on one base line; the crane stands as tall as the "W". */
function drawBrand(doc: JsPdfDoc, baseline: number, markMm: number): void {
  doc.addImage(
    WESTARA_MARK_256_DATA_URL,
    "PNG",
    LEFT - MARK_BOX.left * markMm,
    baseline - MARK_BOX.bottom * markMm,
    markMm,
    markMm,
    "westara-mark",
    "FAST",
  );
  drawPdfText(
    doc,
    "Westara",
    LEFT + markMm * 0.79 + 1.6,
    baseline,
    markMm >= 8 ? PDF_TEXT.wordmark : PDF_TEXT.wordmarkSmall,
  );
}

export type ReportPdfFrame = {
  title: string;
  periodLabel: string | null;
  /** Report family, household name, person scope. */
  context: Array<string | null | undefined>;
  documentRef: string;
  generatedAt: Date;
  /** Day the figures stand for, already formatted ("as of …"). */
  asOf?: string | null;
  locale: CaptainLocale;
  labels: ReportPdfChromeLabels;
};

/** Page-1 header band. Ends at 38 mm or above; no cover page. */
function drawReportHeader(
  layout: ReportPdfLayout,
  frame: ReportPdfFrame,
): void {
  const { doc } = layout;
  const { labels } = frame;
  drawBrand(doc, 16.6, 8);
  const sensitivity = [labels.confidential, labels.personalData]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
  drawPdfText(doc, sensitivity, PDF_RIGHT, 13.4, PDF_TEXT.noteBold, {
    align: "right",
    color: PDF_COLOR.muted,
  });
  drawPdfText(
    doc,
    reportPdfFormatRef(frame.documentRef, labels.refTemplate),
    PDF_RIGHT,
    16.8,
    PDF_TEXT.note,
    { align: "right", color: PDF_COLOR.muted },
  );
  drawHairline(doc, LEFT, 20.4, PDF_RIGHT, PDF_COLOR.gold, 0.3);

  const period = frame.periodLabel?.trim() ?? "";
  const periodW = period ? pdfTextWidth(doc, period, PDF_TEXT.heading) + 6 : 0;
  drawPdfText(doc, frame.title, LEFT, 31, PDF_TEXT.title, {
    maxWidth: PDF_CONTENT_WIDTH - periodW,
  });
  if (period) {
    drawPdfText(doc, period, PDF_RIGHT, 31, PDF_TEXT.heading, {
      align: "right",
      color: PDF_COLOR.muted,
    });
  }
  const context = [
    labels.brand,
    ...frame.context,
    frame.asOf,
    reportPdfFormatGeneratedAt(
      frame.generatedAt,
      frame.locale,
      labels.generatedTemplate,
    ),
  ]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join("  ·  ");
  drawPdfText(doc, context, LEFT, 36.4, PDF_TEXT.label, {
    color: PDF_COLOR.muted,
    maxWidth: PDF_CONTENT_WIDTH,
  });
  layout.y = 44.5;
}

/** One plain statement of the result, at most three lines. */
export function drawVerdict(
  layout: ReportPdfLayout,
  text: string | null,
): void {
  if (!text?.trim()) return;
  const style = PDF_TEXT.verdict;
  const lines = wrapPdfText(
    layout.doc,
    text,
    style,
    PDF_CONTENT_WIDTH - 8,
  ).slice(0, 3);
  for (const line of lines) {
    drawPdfText(layout.doc, line, LEFT, layout.y + 3.6, style);
    layout.y += style.leading;
  }
  layout.y += 4.5;
}

export type PdfDelta = {
  text: string;
  tone: PdfTone;
  /** What the change is measured against. */
  basis?: string | null;
};

function drawDelta(
  doc: JsPdfDoc,
  delta: PdfDelta,
  x: number,
  y: number,
  width: number,
): void {
  const used = drawPdfText(doc, delta.text, x, y, PDF_TEXT.labelBold, {
    color: toneColor(delta.tone, PDF_COLOR.muted),
    maxWidth: width,
  });
  if (delta.basis?.trim()) {
    drawPdfText(doc, delta.basis, x + used + 1.4, y, PDF_TEXT.label, {
      color: PDF_COLOR.muted,
      maxWidth: Math.max(4, width - used - 1.4),
    });
  }
}

export type PdfHeroInput = {
  label: string;
  value: string;
  delta?: PdfDelta | null;
  /** Second line under the delta. */
  note?: string | null;
  spark?: {
    values: readonly number[];
    title: string;
    start: string;
    end: string;
  } | null;
};

export function drawHero(layout: ReportPdfLayout, hero: PdfHeroInput): void {
  const { doc } = layout;
  const top = layout.y;
  const sparkW = 66;
  const hasSpark = (hero.spark?.values.length ?? 0) >= 2;
  const textW = PDF_CONTENT_WIDTH - (hasSpark ? sparkW + 10 : 0);
  drawPdfText(doc, hero.label, LEFT, top + 3, PDF_TEXT.body, {
    color: PDF_COLOR.muted,
    maxWidth: textW,
  });
  drawPdfText(doc, hero.value, LEFT, top + 14, PDF_TEXT.hero, {
    maxWidth: textW,
  });
  let y = top + 20;
  if (hero.delta) {
    drawDelta(doc, hero.delta, LEFT, y, textW);
    y += 4.6;
  }
  if (hero.note?.trim()) {
    drawPdfText(doc, hero.note, LEFT, y, PDF_TEXT.label, {
      color: PDF_COLOR.muted,
      maxWidth: textW,
    });
    y += 4.6;
  }
  if (hasSpark && hero.spark) {
    const x = PDF_RIGHT - sparkW;
    drawPdfText(doc, hero.spark.title, x, top + 3, PDF_TEXT.label, {
      color: PDF_COLOR.muted,
      maxWidth: sparkW,
    });
    drawSparkline(doc, { x, y: top + 6, w: sparkW, h: 17 }, hero.spark.values, {
      start: hero.spark.start,
      end: hero.spark.end,
    });
    y = Math.max(y, top + 24.5);
  }
  layout.y = y + 2.5;
}

/** Two equal figures side by side: opening and closing balance. */
export function drawHeroPair(
  layout: ReportPdfLayout,
  pair: readonly [PdfHeroInput, PdfHeroInput],
): void {
  const { doc } = layout;
  const colW = PDF_CONTENT_WIDTH / 2;
  const top = layout.y;
  pair.forEach((hero, index) => {
    const x = LEFT + index * colW;
    drawPdfText(doc, hero.label, x, top + 3, PDF_TEXT.body, {
      color: PDF_COLOR.muted,
      maxWidth: colW - 6,
    });
    drawPdfText(
      doc,
      hero.value,
      x,
      top + 13,
      { ...PDF_TEXT.hero, size: index === 0 ? 20 : 24 },
      { maxWidth: colW - 6 },
    );
    if (hero.delta) drawDelta(doc, hero.delta, x, top + 19, colW - 6);
  });
  layout.y = top + 25;
}

export type PdfKpi = {
  label: string;
  value: string;
  tone?: PdfTone;
  delta?: PdfDelta | null;
};

export function drawKpiStrip(
  layout: ReportPdfLayout,
  items: readonly PdfKpi[],
): void {
  if (items.length === 0) return;
  const { doc } = layout;
  const gap = 3;
  const colW = (PDF_CONTENT_WIDTH - gap * (items.length - 1)) / items.length;
  const inner = colW - 7;
  const labels = items.map((item) =>
    wrapPdfText(doc, item.label, PDF_TEXT.label, inner).slice(0, 2),
  );
  const labelLines = Math.max(...labels.map((lines) => lines.length));
  const hasDelta = items.some((item) => item.delta);
  // A long basis wraps under its delta instead of being cut.
  const stacked = items.some(
    (item) =>
      item.delta?.basis &&
      pdfTextWidth(doc, item.delta.text, PDF_TEXT.labelBold) +
        pdfTextWidth(doc, item.delta.basis, PDF_TEXT.label) +
        1.4 >
        inner,
  );
  const labelH = labelLines * PDF_TEXT.label.leading;
  const height = 4 + labelH + 7.2 + (hasDelta ? (stacked ? 7.8 : 4.4) : 0);
  layout.ensureRoom(height + layout.gap);
  const top = layout.y;
  items.forEach((item, index) => {
    const x = LEFT + index * (colW + gap);
    setPdfColor(doc, "fill", PDF_COLOR.tile);
    doc.roundedRect(x, top, colW, height, 1.2, 1.2, "F");
    (labels[index] ?? []).forEach((line, lineIndex) => {
      drawPdfText(
        doc,
        line,
        x + 3.5,
        top + 5 + lineIndex * PDF_TEXT.label.leading,
        PDF_TEXT.label,
        { color: PDF_COLOR.muted },
      );
    });
    const valueY = top + 4 + labelH + 5;
    // A long amount steps down in size before it would ever be cut.
    let style: {
      face: "serif";
      weight: "bold";
      size: number;
      leading: number;
    } = { ...PDF_TEXT.kpi };
    while (style.size > 9 && pdfTextWidth(doc, item.value, style) > inner) {
      style = { ...style, size: style.size - 0.5 };
    }
    drawPdfText(doc, item.value, x + 3.5, valueY, style, {
      color: toneColor(item.tone, PDF_COLOR.ink),
      maxWidth: inner,
    });
    if (!item.delta) return;
    if (stacked && item.delta.basis) {
      drawDelta(
        doc,
        { ...item.delta, basis: null },
        x + 3.5,
        valueY + 4.8,
        inner,
      );
      drawPdfText(doc, item.delta.basis, x + 3.5, valueY + 8.2, PDF_TEXT.note, {
        color: PDF_COLOR.muted,
        maxWidth: inner,
      });
    } else {
      drawDelta(doc, item.delta, x + 3.5, valueY + 4.8, inner);
    }
  });
  layout.y = top + height + layout.gap;
}

const HEADING_HEIGHT = 8.4;

/**
 * Section heading that never stands alone: the page breaks first when the
 * heading and `contentMm` of its content do not both fit.
 */
export function drawHeading(
  layout: ReportPdfLayout,
  title: string,
  contentMm: number,
): void {
  layout.ensureRoom(HEADING_HEIGHT + contentMm);
  drawPdfText(layout.doc, title, LEFT, layout.y + 4.2, PDF_TEXT.heading, {
    maxWidth: PDF_CONTENT_WIDTH,
  });
  layout.y += HEADING_HEIGHT;
}

export type PdfChartArea = { x: number; y: number; w: number; h: number };

export type PdfHalfChart = {
  title: string;
  draw: (area: PdfChartArea) => void;
};

/** Heading plus a chart of fixed height, kept together. */
export function drawChartBlock(
  layout: ReportPdfLayout,
  title: string,
  height: number,
  draw: (area: PdfChartArea) => void,
): void {
  drawHeading(layout, title, height);
  draw({ x: LEFT, y: layout.y, w: PDF_CONTENT_WIDTH, h: height });
  layout.y += height + layout.gap;
}

/** Two charts of the same height next to each other. */
export function drawChartPair(
  layout: ReportPdfLayout,
  height: number,
  charts: readonly [PdfHalfChart, PdfHalfChart],
): void {
  layout.ensureRoom(HEADING_HEIGHT + height);
  const gap = 8;
  const w = (PDF_CONTENT_WIDTH - gap) / 2;
  charts.forEach((chart, index) => {
    const x = LEFT + index * (w + gap);
    drawPdfText(layout.doc, chart.title, x, layout.y + 4.2, PDF_TEXT.heading, {
      maxWidth: w,
    });
    chart.draw({ x, y: layout.y + HEADING_HEIGHT, w, h: height });
  });
  layout.y += HEADING_HEIGHT + height + layout.gap;
}

/** Up to three short facts worked out from the report's own figures. */
export function drawHighlights(
  layout: ReportPdfLayout,
  title: string,
  lines: readonly string[],
): void {
  const shown = lines.filter((line) => line.trim()).slice(0, 3);
  if (shown.length === 0) return;
  const { doc } = layout;
  const style = PDF_TEXT.body;
  const wrapped = shown.map((line) =>
    wrapPdfText(doc, line, style, PDF_CONTENT_WIDTH - 6),
  );
  const height =
    wrapped.reduce((sum, rows) => sum + rows.length * style.leading + 1.4, 0) +
    2;
  drawHeading(layout, title, height);
  for (const rows of wrapped) {
    setPdfColor(doc, "fill", PDF_SERIES.terracotta);
    doc.rect(LEFT, layout.y + 1.45, 2.2, 0.7, "F");
    for (const row of rows) {
      drawPdfText(doc, row, LEFT + 5, layout.y + 3, style);
      layout.y += style.leading;
    }
    layout.y += 1.4;
  }
  layout.y += layout.gap - 1.4;
}

/** Quiet box for something the reader should check. */
export function drawCallout(
  layout: ReportPdfLayout,
  title: string,
  lines: readonly string[],
): void {
  const { doc } = layout;
  const inner = PDF_CONTENT_WIDTH - 10;
  const rows = lines.flatMap((line) =>
    line.trim() ? wrapPdfText(doc, line, PDF_TEXT.body, inner) : [],
  );
  if (rows.length === 0) return;
  const height = 8.6 + rows.length * PDF_TEXT.body.leading + 1.6;
  layout.ensureRoom(height + 2);
  const top = layout.y;
  setPdfColor(doc, "fill", PDF_COLOR.tile);
  setPdfColor(doc, "draw", PDF_COLOR.hairline);
  doc.setLineWidth(0.2);
  doc.roundedRect(LEFT, top, PDF_CONTENT_WIDTH, height, 1.2, 1.2, "FD");
  drawPdfText(doc, title, LEFT + 5, top + 6, PDF_TEXT.bodyBold);
  rows.forEach((row, index) => {
    drawPdfText(
      doc,
      row,
      LEFT + 5,
      top + 10.8 + index * PDF_TEXT.body.leading,
      PDF_TEXT.body,
      { color: PDF_COLOR.muted },
    );
  });
  layout.y = top + height + layout.gap;
}

/** Small print under a table or chart. */
export function drawNote(layout: ReportPdfLayout, text: string): void {
  if (!text.trim()) return;
  const style = PDF_TEXT.note;
  const rows = wrapPdfText(layout.doc, text, style, PDF_CONTENT_WIDTH);
  layout.ensureRoom(rows.length * style.leading);
  for (const row of rows) {
    drawPdfText(layout.doc, row, LEFT, layout.y + 1, style, {
      color: PDF_COLOR.muted,
    });
    layout.y += style.leading;
  }
  layout.y += 3;
}

/** Says how many rows are listed and where the rest is. */
export function drawTruncationNote(
  layout: ReportPdfLayout,
  ranked: { rows: readonly unknown[]; truncated: boolean; total: number },
  labels: ReportPdfChromeLabels,
): void {
  if (!ranked.truncated) return;
  drawNote(
    layout,
    `${reportPdfFormatShowingOf(ranked.rows.length, ranked.total, labels.showingOf)} · ${labels.truncatedCsvHint}`,
  );
}

/** Body text with a paragraph gap; breaks across pages line by line. */
export function drawParagraph(
  layout: ReportPdfLayout,
  text: string,
  options: { bold?: boolean; indent?: number; bullet?: boolean } = {},
): void {
  const style = options.bold ? PDF_TEXT.bodyBold : PDF_TEXT.body;
  const indent = (options.indent ?? 0) + (options.bullet ? 5 : 0);
  const rows = wrapPdfText(layout.doc, text, style, PDF_CONTENT_WIDTH - indent);
  rows.forEach((row, index) => {
    // Never leave a single first or last line behind.
    const isEdge = index === 0 || index === rows.length - 2;
    layout.ensureRoom(style.leading * (isEdge && rows.length > 1 ? 2 : 1));
    if (index === 0 && options.bullet) {
      setPdfColor(layout.doc, "fill", PDF_SERIES.terracotta);
      layout.doc.rect(LEFT + indent - 5, layout.y + 1.45, 2.2, 0.7, "F");
    }
    drawPdfText(layout.doc, row, LEFT + indent, layout.y + 3, style);
    layout.y += style.leading;
  });
  layout.y += 1.6;
}

export type PdfColumn = {
  title: string;
  /** Amounts are right-aligned and never wrap; text takes the free width. */
  kind: "text" | "number";
  /** A short text column (dates) that takes no free width. */
  narrow?: boolean;
};

export type PdfTableCell = string | { text: string; tone: PdfTone };

export type PdfTableInput = {
  title?: string;
  columns: readonly PdfColumn[];
  rows: ReadonlyArray<readonly PdfTableCell[]>;
  totals?: readonly PdfTableCell[] | null;
  /** Small print right under the table. It never lands on a page of its own. */
  note?: string | null;
};

const TABLE = {
  size: 8.6,
  headSize: 8,
  padX: 1.8,
  line: 3.7,
  /** Row padding, normal and tight (used when that keeps a table whole). */
  pad: 1.35,
  padTight: 0.75,
};

/** Between a table and the small print under it. */
const TABLE_NOTE_GAP = 1.6;

const cellText = (cell: PdfTableCell | undefined): string =>
  typeof cell === "string" ? cell : (cell?.text ?? "");
const cellTone = (cell: PdfTableCell | undefined): PdfTone =>
  typeof cell === "string" ? "none" : (cell?.tone ?? "none");

const TABLE_TEXT = { ...PDF_TEXT.label, size: TABLE.size } as const;
const TABLE_BOLD = { ...PDF_TEXT.labelBold, size: TABLE.size } as const;
const TABLE_HEAD = { ...PDF_TEXT.labelBold, size: TABLE.headSize } as const;

function tableColumnWidths(doc: JsPdfDoc, input: PdfTableInput): number[] {
  const pad = TABLE.padX * 2 + 0.4;
  const longestWord = (text: string) =>
    Math.max(
      ...text.split(" ").map((word) => pdfTextWidth(doc, word, TABLE_HEAD)),
    );
  const natural = input.columns.map((column, index) => {
    const cells = [...input.rows, ...(input.totals ? [input.totals] : [])];
    const widest = Math.max(
      0,
      ...cells.map((row) =>
        pdfTextWidth(doc, cellText(row[index]), TABLE_BOLD),
      ),
    );
    return Math.max(widest, longestWord(column.title)) + pad;
  });
  const isText = input.columns.map(
    (column) => column.kind === "text" && !column.narrow,
  );
  const sum = (pick: (index: number) => boolean) =>
    natural.reduce((total, w, index) => total + (pick(index) ? w : 0), 0);
  const free = PDF_CONTENT_WIDTH - sum(() => true);
  const textCount = isText.filter(Boolean).length;
  if (free >= 0) {
    const numberCount = input.columns.filter((c) => c.kind === "number").length;
    const toText = textCount === 0 ? 0 : numberCount === 0 ? 1 : 0.4;
    return natural.map((w, index) =>
      isText[index]
        ? w + (free * toText) / textCount
        : input.columns[index]?.kind === "number"
          ? w + (free * (1 - toText)) / numberCount
          : w,
    );
  }
  // Too wide: amounts keep their width, text columns wrap.
  const numbers = sum((index) => !isText[index]);
  const textRoom = Math.max(PDF_CONTENT_WIDTH - numbers, 24 * textCount);
  const textNatural = sum((index) => isText[index] ?? false);
  return natural.map((w, index) =>
    isText[index] ? (w / textNatural) * textRoom : w,
  );
}

/** Table with repeated headers, whole rows, and totals kept with the last rows. */
export async function drawTable(
  layout: ReportPdfLayout,
  input: PdfTableInput,
): Promise<void> {
  if (input.rows.length === 0) return;
  const { doc } = layout;
  const { default: autoTable } = await import("jspdf-autotable");
  const widths = tableColumnWidths(doc, input);
  const linesOf = (
    row: readonly PdfTableCell[],
    style: typeof TABLE_TEXT | typeof TABLE_HEAD | typeof TABLE_BOLD,
  ) =>
    row.map((cell, index) =>
      wrapPdfText(
        doc,
        cellText(cell),
        style,
        (widths[index] ?? 20) - TABLE.padX * 2,
      ),
    );
  const tallest = (cells: string[][]) =>
    Math.max(1, ...cells.map((lines) => lines.length));
  const head = linesOf(
    input.columns.map((column) => column.title),
    TABLE_HEAD,
  );
  const body = input.rows.map((row) => linesOf(row, TABLE_TEXT));
  const foot = input.totals ? linesOf(input.totals, TABLE_BOLD) : null;
  const headHeight = tallest(head) * TABLE.line + 2.6;
  const heights = (pad: number) =>
    body.map((cells) => tallest(cells) * TABLE.line + pad * 2);
  const footHeight = foot ? tallest(foot) * TABLE.line + 2.8 : 0;
  const noteLines = input.note?.trim()
    ? wrapPdfText(doc, input.note, PDF_TEXT.note, PDF_CONTENT_WIDTH)
    : [];
  const noteHeight = noteLines.length
    ? noteLines.length * PDF_TEXT.note.leading + TABLE_NOTE_GAP
    : 0;
  const endHeight = footHeight + noteHeight;
  const total = (pad: number) =>
    headHeight + endHeight + heights(pad).reduce((sum, h) => sum + h, 0);

  const titleH = input.title ? HEADING_HEIGHT : 0;
  const pageRoom = PDF_PAGE.contentBottom - PDF_PAGE.continuedTop;
  const room = layout.room() - titleH;
  const pad =
    total(TABLE.pad) > room &&
    (total(TABLE.padTight) <= room ||
      (total(TABLE.pad) > pageRoom && total(TABLE.padTight) <= pageRoom))
      ? TABLE.padTight
      : TABLE.pad;
  const rowHeights = heights(pad);
  const pages = planTablePages({
    rowHeights,
    headHeight,
    footHeight: endHeight,
    firstRoom: room,
    pageRoom,
    minRows: 4,
  });
  if (pages[0] === 0) {
    layout.newPage();
    pages.shift();
  }
  if (input.title) drawHeading(layout, input.title, 0);

  const align = (index: number) =>
    input.columns[index]?.kind === "number" ? "right" : "left";
  let start = 0;
  pages.forEach((count, pageIndex) => {
    if (pageIndex > 0) layout.newPage();
    const last = pageIndex === pages.length - 1;
    const slice = body.slice(start, start + count);
    const source = input.rows.slice(start, start + count);
    const heightsHere = rowHeights.slice(start, start + count);
    autoTable(doc, {
      startY: layout.y,
      margin: { left: LEFT, right: LEFT, top: PDF_PAGE.continuedTop },
      theme: "plain",
      pageBreak: "avoid",
      rowPageBreak: "avoid",
      showHead: "firstPage",
      head: [head.map((lines) => lines.join("\n"))],
      body: slice.map((cells) => cells.map((lines) => lines.join("\n"))),
      foot: last && foot ? [foot.map((lines) => lines.join("\n"))] : undefined,
      styles: {
        font: PDF_FONT_SANS,
        fontStyle: "normal",
        fontSize: TABLE.size,
        textColor: [...PDF_COLOR.ink],
        cellPadding: { horizontal: TABLE.padX, vertical: pad },
        valign: "middle",
        overflow: "visible",
      },
      headStyles: {
        fillColor: [...PDF_COLOR.tableHead],
        fontStyle: "bold",
        fontSize: TABLE.headSize,
        minCellHeight: headHeight,
        cellPadding: { horizontal: TABLE.padX, vertical: 0.8 },
        valign: "bottom",
      },
      footStyles: {
        fontStyle: "bold",
        minCellHeight: footHeight,
        cellPadding: { horizontal: TABLE.padX, vertical: 1.2 },
      },
      columnStyles: Object.fromEntries(
        widths.map((cellWidth, index) => [index, { cellWidth }]),
      ),
      didParseCell: (data) => {
        const { cell, column, row, section } = data;
        cell.styles.halign = align(column.index);
        if (section === "body") {
          cell.styles.minCellHeight = heightsHere[row.index] ?? 0;
        }
        const from =
          section === "body"
            ? source[row.index]?.[column.index]
            : section === "foot"
              ? input.totals?.[column.index]
              : undefined;
        const tone = cellTone(from);
        if (tone !== "none") {
          cell.styles.textColor = [...toneColor(tone, PDF_COLOR.ink)];
        }
      },
      didDrawCell: (data) => {
        // Hairline under each row; the totals row gets a firm line on top.
        const { cell, section } = data;
        if (section === "head") return;
        const isFoot = section === "foot";
        drawHairline(
          doc,
          cell.x,
          isFoot ? cell.y : cell.y + cell.height,
          cell.x + cell.width,
          isFoot ? PDF_COLOR.muted : PDF_COLOR.hairline,
          isFoot ? 0.35 : 0.2,
        );
      },
    });
    const table = doc as JsPdfDoc & { lastAutoTable?: { finalY: number } };
    layout.y = table.lastAutoTable?.finalY ?? layout.y;
    start += count;
  });
  if (noteLines.length > 0) {
    layout.y += TABLE_NOTE_GAP;
    for (const line of noteLines) {
      drawPdfText(doc, line, LEFT, layout.y + 1.6, PDF_TEXT.note, {
        color: PDF_COLOR.muted,
      });
      layout.y += PDF_TEXT.note.leading;
    }
  }
  layout.y += layout.gap;
}

function drawRunningHeader(doc: JsPdfDoc, frame: ReportPdfFrame): void {
  drawBrand(doc, 15.2, 6);
  const text = [frame.title, frame.periodLabel?.trim()]
    .filter(Boolean)
    .join("  ·  ");
  drawPdfText(doc, text, PDF_RIGHT, 15.2, PDF_TEXT.label, {
    align: "right",
    color: PDF_COLOR.muted,
    maxWidth: PDF_CONTENT_WIDTH - 40,
  });
  drawHairline(doc, LEFT, 18.6, PDF_RIGHT);
}

function drawFooter(
  doc: JsPdfDoc,
  frame: ReportPdfFrame,
  page: number,
  total: number,
): void {
  const style = PDF_TEXT.footer;
  const color = PDF_COLOR.muted;
  const { labels } = frame;
  drawHairline(doc, LEFT, PDF_PAGE.footerRule, PDF_RIGHT);
  const pageOf = reportPdfFormatPageOf(page, total, labels.pageOf);
  const pageW = drawPdfText(
    doc,
    pageOf,
    PDF_RIGHT,
    PDF_PAGE.footerLine1,
    style,
    {
      align: "right",
      color,
    },
  );
  const join = (parts: Array<string | null | undefined>) =>
    parts
      .map((part) => part?.trim() ?? "")
      .filter(Boolean)
      .join(" · ");
  drawPdfText(
    doc,
    join(["Westara", frame.title, frame.periodLabel, frame.asOf]),
    LEFT,
    PDF_PAGE.footerLine1,
    style,
    { color, maxWidth: PDF_CONTENT_WIDTH - pageW - 6 },
  );
  const full = join([
    labels.footer,
    labels.footerSecondary,
    labels.personalData,
  ]);
  const fits = pdfTextWidth(doc, full, style) <= PDF_CONTENT_WIDTH;
  drawPdfText(
    doc,
    fits ? full : join([labels.footer, labels.personalData]),
    LEFT,
    PDF_PAGE.footerLine2,
    style,
    { color, maxWidth: PDF_CONTENT_WIDTH },
  );
}

type JsPdfLanguage = Parameters<JsPdfDoc["setLanguage"]>[0];

/** Running headers, footers, and document properties; then the finished file. */
function finishReportPdf(
  layout: ReportPdfLayout,
  frame: ReportPdfFrame,
  filename: string,
): ReportPdfBuild {
  const { doc } = layout;
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    if (page > 1) drawRunningHeader(doc, frame);
    drawFooter(doc, frame, page, total);
  }
  setPdfText(doc, PDF_TEXT.body);
  doc.setProperties({
    title: fitPdfText(
      doc,
      [frame.title, frame.periodLabel].filter(Boolean).join(" · "),
    ),
    subject: fitPdfText(doc, frame.labels.brand),
    author: "Westara",
    creator: "Westara",
  });
  doc.setLanguage(frame.locale as JsPdfLanguage);
  const bytes = doc.output("arraybuffer") as ArrayBuffer;
  return {
    blob: new Blob([bytes], { type: "application/pdf" }),
    filename,
    byteLength: bytes.byteLength,
  };
}

/** A last page that ends above this line looks left over. */
const SHORT_PAGE_END = 110;

/**
 * Header, content, and footers of one report. When the last page would hold
 * only a few lines, the report is laid out once more with tighter spacing, and
 * that version is used if it saves the page.
 */
export async function composeReportPdf(
  frame: ReportPdfFrame,
  filename: string,
  draw: (layout: ReportPdfLayout) => Promise<void>,
): Promise<ReportPdfBuild> {
  const run = async (gap?: number) => {
    const layout = await createReportPdfLayout(frame.locale, gap);
    drawReportHeader(layout, frame);
    await draw(layout);
    return { layout, pages: layout.doc.getNumberOfPages() };
  };
  const normal = await run();
  if (normal.pages === 1 || normal.layout.y > SHORT_PAGE_END) {
    return finishReportPdf(normal.layout, frame, filename);
  }
  const compact = await run(PDF_COMPACT_GAP);
  const best = compact.pages < normal.pages ? compact : normal;
  return finishReportPdf(best.layout, frame, filename);
}

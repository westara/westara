/** jsPDF chrome helpers for Westara report PDFs — EU SaaS print system. */

import {
  WESTARA_KRANICH_MARK_DATA_URL,
  WESTARA_KRANICH_MARK_MM,
} from "@/lib/captain/reports/pdf/report-pdf-logo";
import {
  REPORT_PDF_ALT_ROW,
  REPORT_PDF_BRASS,
  REPORT_PDF_CONTENT_BOTTOM,
  REPORT_PDF_FOOTER_RESERVE,
  REPORT_PDF_HEAD,
  REPORT_PDF_INK,
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  REPORT_PDF_NEGATIVE,
  REPORT_PDF_PAGE_HEIGHT,
  REPORT_PDF_PAPER,
  REPORT_PDF_POSITIVE,
  REPORT_PDF_RULE,
  REPORT_PDF_SUBTLE,
  REPORT_PDF_WHITE,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatGeneratedAt,
  reportPdfFormatPageOf,
  reportPdfFormatRef,
  reportPdfLetterspace,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type JsPdfDoc = import("jspdf").jsPDF;

export function reportPdfSetRgb(
  doc: JsPdfDoc,
  kind: "text" | "draw" | "fill",
  rgb: [number, number, number],
) {
  if (kind === "text") doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  else if (kind === "draw") doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
  else doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

/** Labels / prose — Helvetica (WinAnsi umlauts). */
export function reportPdfSetSansFont(
  doc: JsPdfDoc,
  style: "normal" | "bold" | "italic" = "normal",
) {
  doc.setFont("helvetica", style);
}

/**
 * Money / % / qty — Courier so figures are tabular without embedding
 * Geist Mono (client PDF, no extra font payload).
 */
export function reportPdfSetMoneyFont(
  doc: JsPdfDoc,
  style: "normal" | "bold" = "bold",
) {
  doc.setFont("courier", style);
}

export function reportPdfHairline(
  doc: JsPdfDoc,
  x1: number,
  y: number,
  x2: number,
) {
  reportPdfSetRgb(doc, "draw", REPORT_PDF_RULE);
  doc.setLineWidth(0.25);
  doc.line(x1, y, x2, y);
}

export function reportPdfBrassRule(
  doc: JsPdfDoc,
  x1: number,
  y: number,
  x2: number,
) {
  reportPdfSetRgb(doc, "draw", REPORT_PDF_BRASS);
  doc.setLineWidth(0.35);
  doc.line(x1, y, x2, y);
}

export type ReportPdfHeaderInput = {
  title: string;
  periodLabel?: string | null;
  captainName?: string | null;
  subtitleParts?: string[];
  /** Filename stem for Ref line (without .pdf). */
  documentRef?: string | null;
  generatedAt: Date;
  locale: CaptainLocale;
  labels: ReportPdfChromeLabels;
  /** When false, skip kranich mark (tests can force). Default true. */
  includeLogo?: boolean;
};

function drawLetterspacedWord(
  doc: JsPdfDoc,
  text: string,
  x: number,
  y: number,
  trackingMm = 0.55,
): number {
  const upper = text.trim().toUpperCase();
  let cx = x;
  for (const ch of upper) {
    doc.text(ch, cx, y);
    cx += doc.getTextWidth(ch) + trackingMm;
  }
  return cx;
}

/**
 * Professional header: kranich + letterspaced brand · confidential stack ·
 * title/period · context · generated + ref · single brass rule.
 * Returns y below the brass rule.
 */
export async function reportPdfDrawHeader(
  doc: JsPdfDoc,
  input: ReportPdfHeaderInput,
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  const rightX = pageWidth - REPORT_PDF_MARGIN;
  let y = 12;

  const includeLogo = input.includeLogo !== false;
  const markMm = WESTARA_KRANICH_MARK_MM;
  let brandX = REPORT_PDF_MARGIN;

  if (includeLogo) {
    try {
      doc.addImage(
        WESTARA_KRANICH_MARK_DATA_URL,
        "PNG",
        REPORT_PDF_MARGIN,
        y - 3.8,
        markMm,
        markMm,
      );
      brandX = REPORT_PDF_MARGIN + markMm + 2;
    } catch {
      // Text-only brand if image fails (corrupt data URL, etc.)
      brandX = REPORT_PDF_MARGIN;
    }
  }

  // Brand row — letterspaced WESTARA
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_BRASS);
  drawLetterspacedWord(doc, "WESTARA", brandX, y, 0.5);

  // Confidential stack (right)
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
  doc.text(input.labels.confidential, rightX, y, { align: "right" });
  if (input.labels.personalData?.trim()) {
    doc.setFontSize(6.5);
    doc.text(input.labels.personalData.trim(), rightX, y + 3.2, {
      align: "right",
    });
  }
  y += 8;

  // Title · period — avoid character-wrap on long German compounds.
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
  const titleMax = contentWidth * 0.68;
  const titleFits = doc.getTextWidth(input.title) <= titleMax;
  doc.text(
    input.title,
    REPORT_PDF_MARGIN,
    y,
    titleFits ? undefined : { maxWidth: titleMax },
  );
  if (input.periodLabel?.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(reportPdfSafeText(input.periodLabel.trim()), rightX, y, {
      align: "right",
    });
  }
  y += 6;

  // Context: document type · subject · extras
  const parts: string[] = [input.labels.brand];
  if (input.captainName?.trim()) {
    parts.push(reportPdfSafeText(input.captainName.trim()));
  }
  for (const part of input.subtitleParts ?? []) {
    if (part.trim()) parts.push(reportPdfSafeText(part.trim()));
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(parts.join("  ·  "), REPORT_PDF_MARGIN, y, {
    maxWidth: contentWidth,
  });
  y += 4.5;

  // Audit: generated + ref
  const generated = reportPdfFormatGeneratedAt(
    input.generatedAt,
    input.locale,
    input.labels.generatedTemplate,
  );
  const refStem =
    input.documentRef?.trim() ||
    input.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const refLine = reportPdfFormatRef(refStem, input.labels.refTemplate);
  doc.setFontSize(7.5);
  reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
  doc.text(`${generated}  ·  ${refLine}`, REPORT_PDF_MARGIN, y, {
    maxWidth: contentWidth,
  });
  y += 4;

  reportPdfBrassRule(doc, REPORT_PDF_MARGIN, y, rightX);
  return y + 7;
}

export function reportPdfDrawHero(
  doc: JsPdfDoc,
  y: number,
  label: string,
  value: string,
  hint?: string | null,
  signed?: number | null,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  const height = hint ? 30 : 24;

  reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
  doc.roundedRect(REPORT_PDF_MARGIN, y, contentWidth, height, 1.5, 1.5, "F");
  reportPdfSetRgb(doc, "fill", REPORT_PDF_BRASS);
  doc.rect(REPORT_PDF_MARGIN, y, 1.2, height, "F");

  const iy = y + 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(label.toUpperCase(), REPORT_PDF_MARGIN + 6, iy);

  reportPdfSetMoneyFont(doc, "bold");
  doc.setFontSize(20);
  const valueColor =
    signed != null && signed > 0
      ? REPORT_PDF_POSITIVE
      : signed != null && signed < 0
        ? REPORT_PDF_NEGATIVE
        : REPORT_PDF_INK;
  reportPdfSetRgb(doc, "text", valueColor);
  doc.text(value, REPORT_PDF_MARGIN + 6, iy + 10, {
    maxWidth: contentWidth - 12,
  });

  if (hint?.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(hint, REPORT_PDF_MARGIN + 6, iy + 17, {
      maxWidth: contentWidth - 12,
    });
  }

  return y + height + 6;
}

export function reportPdfDrawKpiStrip(
  doc: JsPdfDoc,
  y: number,
  items: ReportPdfKpiItem[],
): number {
  if (items.length === 0) return y;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  const gap = 3;
  const colW = (contentWidth - gap * (items.length - 1)) / items.length;
  const hasHint = items.some((i) => Boolean(i.hint));
  const height = hasHint ? 20 : 16;

  items.forEach((item, index) => {
    const cx = REPORT_PDF_MARGIN + index * (colW + gap);
    reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
    doc.roundedRect(cx, y, colW, height, 1, 1, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(item.label.toUpperCase(), cx + 2.5, y + 5, {
      maxWidth: colW - 5,
    });
    reportPdfSetMoneyFont(doc, "bold");
    doc.setFontSize(9.5);
    const valueColor =
      item.signed != null && item.signed > 0
        ? REPORT_PDF_POSITIVE
        : item.signed != null && item.signed < 0
          ? REPORT_PDF_NEGATIVE
          : REPORT_PDF_INK;
    reportPdfSetRgb(doc, "text", valueColor);
    doc.text(item.value, cx + 2.5, y + 11, { maxWidth: colW - 5 });
    if (item.hint) {
      reportPdfSetMoneyFont(doc, "normal");
      doc.setFontSize(6);
      reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
      doc.text(item.hint, cx + 2.5, y + 16, { maxWidth: colW - 5 });
    }
  });

  return y + height + 6;
}

export function reportPdfDrawSectionTitle(
  doc: JsPdfDoc,
  text: string,
  x: number,
  y: number,
): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(text.toUpperCase(), x, y);
  return y + 4;
}

/** Horizontal allocation / ranking bars. */
export function reportPdfDrawRankBars(
  doc: JsPdfDoc,
  y: number,
  items: Array<{ label: string; valueLabel: string; weight: number }>,
  maxWidth?: number,
): number {
  if (items.length === 0) return y;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = maxWidth ?? pageWidth - REPORT_PDF_MARGIN * 2;
  const maxWeight = Math.max(...items.map((i) => Math.abs(i.weight)), 1);
  const barMax = contentWidth * 0.42;
  let cy = y;

  for (const item of items) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(item.label, REPORT_PDF_MARGIN, cy, {
      maxWidth: contentWidth * 0.28,
    });
    const w = (Math.abs(item.weight) / maxWeight) * barMax;
    const barX = REPORT_PDF_MARGIN + contentWidth * 0.3;
    reportPdfSetRgb(
      doc,
      "fill",
      item.weight >= 0 ? REPORT_PDF_BRASS : REPORT_PDF_NEGATIVE,
    );
    if (w > 0.3) {
      doc.roundedRect(barX, cy - 2.5, w, 3.5, 0.5, 0.5, "F");
    }
    reportPdfSetMoneyFont(doc, "bold");
    doc.setFontSize(8);
    reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
    doc.text(item.valueLabel, pageWidth - REPORT_PDF_MARGIN, cy, {
      align: "right",
    });
    cy += 6;
  }
  return cy + 2;
}

export type ReportPdfAutoTableOptions = {
  startY: number;
  head: string[][];
  body: string[][];
  /** Default auto. Prefer avoid for short briefing tables. */
  pageBreak?: "auto" | "avoid" | "always";
  columnStyles?: Record<
    number,
    {
      halign?: "left" | "center" | "right";
      cellWidth?: number | "auto";
      font?: "helvetica" | "courier" | "times";
      fontStyle?: "normal" | "bold" | "italic";
    }
  >;
};

export async function reportPdfAutoTable(
  doc: JsPdfDoc,
  options: ReportPdfAutoTableOptions,
): Promise<number> {
  const { default: autoTable } = await import("jspdf-autotable");
  autoTable(doc, {
    startY: options.startY,
    head: options.head,
    body: options.body,
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      textColor: REPORT_PDF_INK,
      font: "helvetica",
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: REPORT_PDF_HEAD,
      textColor: REPORT_PDF_WHITE,
      fontStyle: "bold",
      fontSize: 7,
    },
    alternateRowStyles: { fillColor: REPORT_PDF_ALT_ROW },
    margin: { left: REPORT_PDF_MARGIN, right: REPORT_PDF_MARGIN },
    columnStyles: options.columnStyles,
    pageBreak: options.pageBreak ?? "auto",
  });
  const tableDoc = doc as JsPdfDoc & { lastAutoTable?: { finalY: number } };
  return (tableDoc.lastAutoTable?.finalY ?? options.startY) + 4;
}

/**
 * Footers on every page: grey hairline (not brass), two legal lines + page.
 * Bottom edge ≥10mm for EU office printers.
 */
export function reportPdfDrawFooters(
  doc: JsPdfDoc,
  labels: ReportPdfChromeLabels,
) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const rightX = pageWidth - REPORT_PDF_MARGIN;
  // ~12mm from bottom edge
  const footerBaseline = REPORT_PDF_PAGE_HEIGHT - 12;
  const ruleY = footerBaseline - 7;

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    reportPdfHairline(doc, REPORT_PDF_MARGIN, ruleY, rightX);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    doc.text(labels.footer, REPORT_PDF_MARGIN, footerBaseline - 2.5, {
      maxWidth: pageWidth * 0.62,
    });
    doc.text(
      reportPdfFormatPageOf(page, pageCount, labels.pageOf),
      rightX,
      footerBaseline - 2.5,
      { align: "right" },
    );

    if (labels.footerSecondary?.trim()) {
      doc.setFontSize(6);
      doc.text(
        labels.footerSecondary.trim(),
        REPORT_PDF_MARGIN,
        footerBaseline + 1.2,
        { maxWidth: contentWidthSafe(pageWidth) },
      );
    }
  }
}

function contentWidthSafe(pageWidth: number): number {
  return pageWidth - REPORT_PDF_MARGIN * 2;
}

export function reportPdfBlobFromDoc(
  doc: JsPdfDoc,
  filename: string,
): import("@/lib/captain/reports/pdf/report-pdf-shared").ReportPdfBuild & {
  pageCount: number;
} {
  const arrayBuffer = doc.output("arraybuffer") as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: "application/pdf" });
  let pageCount = 1;
  try {
    pageCount = doc.getNumberOfPages();
  } catch {
    pageCount = 1;
  }
  return {
    blob,
    filename,
    byteLength: arrayBuffer.byteLength,
    pageCount,
  };
}

export function reportPdfContentWidth(doc: JsPdfDoc): number {
  return doc.internal.pageSize.getWidth() - REPORT_PDF_MARGIN * 2;
}

/** @deprecated Prefer reportPdfLetterspace from shared — kept for callers. */
export function reportPdfBrandDisplay(): string {
  return reportPdfLetterspace("WESTARA");
}

export {
  REPORT_PDF_CONTENT_BOTTOM,
  REPORT_PDF_FOOTER_RESERVE,
  REPORT_PDF_MARGIN,
  REPORT_PDF_PAGE_HEIGHT,
};

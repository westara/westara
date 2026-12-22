/** jsPDF drawing for the Übersicht family briefing — no pipeline/share. */

import {
  formatSnapshotMomChip,
  formatSnapshotOfPlan,
} from "@/lib/captain/bridge/household-snapshot-briefing-shared";
import {
  buildAllocationBarSlices,
  formatPlanHint,
  formatSnapshotAsOf,
  formatSnapshotCashOnHandLabel,
  formatSnapshotEur,
  formatSnapshotPctUnsigned,
  formatSnapshotTrendLabel,
  type HouseholdSnapshotExportInput,
  type HouseholdSnapshotPdfLabels,
  hasNonZeroMoney,
  hasPositiveMoney,
  pdfSafeText,
  type resolveSnapshotLayout,
  sparklineNormalizedPoints,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  type JsPdfDoc,
  REPORT_PDF_MARGIN,
  reportPdfDrawSectionTitle,
  reportPdfHairline,
  reportPdfSetMoneyFont,
  reportPdfSetRgb,
  reportPdfSetSansFont,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import {
  REPORT_PDF_BRASS,
  REPORT_PDF_INK,
  REPORT_PDF_MUTED,
  REPORT_PDF_NEGATIVE,
  REPORT_PDF_PAPER,
  REPORT_PDF_POSITIVE,
  REPORT_PDF_RULE,
  REPORT_PDF_SUBTLE,
  reportPdfFormatSignedEur,
} from "@/lib/captain/reports/pdf/report-pdf-shared";

type SnapshotLayout = ReturnType<typeof resolveSnapshotLayout>;

export function drawSparkline(
  doc: JsPdfDoc,
  values: number[],
  x: number,
  y: number,
  width: number,
  height: number,
  direction: "up" | "down" | "flat",
) {
  const points = sparklineNormalizedPoints(values);
  if (points.length < 2) return;

  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  const mean = valid.reduce((sum, v) => sum + v, 0) / valid.length;
  const meanY = y + (1 - (mean - min) / range) * height;
  reportPdfSetRgb(doc, "draw", REPORT_PDF_RULE);
  doc.setLineWidth(0.2);
  doc.line(x, meanY, x + width, meanY);

  const color =
    direction === "up"
      ? REPORT_PDF_POSITIVE
      : direction === "down"
        ? REPORT_PDF_NEGATIVE
        : REPORT_PDF_BRASS;

  reportPdfSetRgb(doc, "draw", color);
  doc.setLineWidth(0.55);
  doc.setLineJoin("round");
  doc.setLineCap("round");

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    doc.line(
      x + a.x * width,
      y + a.y * height,
      x + b.x * width,
      y + b.y * height,
    );
  }

  const last = points[points.length - 1];
  if (last) {
    reportPdfSetRgb(doc, "fill", color);
    doc.circle(x + last.x * width, y + last.y * height, 0.7, "F");
  }
}

function drawAllocationBar(
  doc: JsPdfDoc,
  slices: ReturnType<typeof buildAllocationBarSlices>,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  if (total <= 0) return y;

  let cursor = x;
  let remaining = slices.length;
  for (const slice of slices) {
    const raw = (Math.max(0, slice.value) / total) * width;
    const w = remaining === 1 ? x + width - cursor : raw;
    remaining -= 1;
    if (w <= 0.15) continue;
    reportPdfSetRgb(doc, "fill", slice.color);
    doc.rect(cursor, y, w, height, "F");
    cursor += w;
  }
  return y + height;
}

export function metricRow(
  doc: JsPdfDoc,
  x: number,
  width: number,
  y: number,
  label: string,
  value: string,
  hint?: string | null,
  signed?: number | null,
): number {
  const labelW = width * 0.48;
  const valueW = width * 0.5;
  reportPdfSetSansFont(doc, "normal");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(label, x, y, { maxWidth: labelW });
  reportPdfSetMoneyFont(doc, "bold");
  doc.setFontSize(10);
  const valueColor =
    signed != null && signed > 0
      ? REPORT_PDF_POSITIVE
      : signed != null && signed < 0
        ? REPORT_PDF_NEGATIVE
        : REPORT_PDF_INK;
  reportPdfSetRgb(doc, "text", valueColor);
  doc.text(value, x + width, y, { align: "right", maxWidth: valueW });
  let next = y + 4.8;
  if (hint?.trim()) {
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(7);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    const hintLines = doc.splitTextToSize(hint, width) as string[];
    doc.text(hintLines.slice(0, 2), x, next);
    next += Math.min(hintLines.length, 2) * 3.4;
  }
  return next + 1.2;
}

export function drawHeroWithSpark(
  doc: JsPdfDoc,
  y: number,
  hero: { label: string; value: string; hint: string | null },
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  const heroHeight = layout.showTrend ? 42 : 28;

  reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
  doc.roundedRect(
    REPORT_PDF_MARGIN,
    y,
    contentWidth,
    heroHeight,
    1.5,
    1.5,
    "F",
  );
  reportPdfSetRgb(doc, "fill", REPORT_PDF_BRASS);
  doc.rect(REPORT_PDF_MARGIN, y, 1.2, heroHeight, "F");

  const heroInnerY = y + 8;
  reportPdfSetSansFont(doc, "normal");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(hero.label.toUpperCase(), REPORT_PDF_MARGIN + 6, heroInnerY);

  reportPdfSetMoneyFont(doc, "bold");
  doc.setFontSize(22);
  reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
  doc.text(hero.value, REPORT_PDF_MARGIN + 6, heroInnerY + 11, {
    maxWidth: contentWidth * 0.55,
  });

  if (hero.hint) {
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(8);
    const hintColor =
      layout.heroKind === "family_wealth" &&
      input.dayChangePct != null &&
      input.dayChangePct > 0
        ? REPORT_PDF_POSITIVE
        : layout.heroKind === "family_wealth" &&
            input.dayChangePct != null &&
            input.dayChangePct < 0
          ? REPORT_PDF_NEGATIVE
          : REPORT_PDF_MUTED;
    reportPdfSetRgb(doc, "text", hintColor);
    doc.text(hero.hint, REPORT_PDF_MARGIN + 6, heroInnerY + 18, {
      maxWidth: contentWidth * 0.55,
    });
  }

  if (layout.showTrend && input.trend) {
    const sparkX = pageWidth - REPORT_PDF_MARGIN - 58;
    const sparkY = y + 7;
    drawSparkline(
      doc,
      input.trend.values,
      sparkX,
      sparkY,
      50,
      14,
      input.trend.trendDirection,
    );
    const first = input.trend.values.find((v) => Number.isFinite(v) && v > 0);
    const last = [...input.trend.values]
      .reverse()
      .find((v) => Number.isFinite(v) && v > 0);
    if (first != null && last != null) {
      reportPdfSetMoneyFont(doc, "normal");
      doc.setFontSize(6);
      reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
      doc.text(
        formatSnapshotEur(first, input.locale, false, input.baseCurrency),
        sparkX,
        sparkY + 17.5,
        { maxWidth: 24 },
      );
      doc.text(
        formatSnapshotEur(last, input.locale, false, input.baseCurrency),
        sparkX + 50,
        sparkY + 17.5,
        { align: "right", maxWidth: 24 },
      );
    }
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(7);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    doc.text(labels.netWorthTrend, sparkX, sparkY + 22, { maxWidth: 50 });
    const trendLine = formatSnapshotTrendLabel(
      input.trend.trendPct,
      input.trend.trendDirection,
      input.locale,
      labels,
    );
    doc.setFontSize(6.5);
    const trendLines = doc.splitTextToSize(trendLine, 50) as string[];
    doc.text(trendLines.slice(0, 2), sparkX, sparkY + 26);
  }

  return y + heroHeight + 6;
}

export function drawWealthColumn(
  doc: JsPdfDoc,
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
  x: number,
  y: number,
  colWidth: number,
  options: { includeFootnotes: boolean },
): number {
  const locale = input.locale;
  const snap = (value: number | null | undefined) =>
    formatSnapshotEur(value, locale, false, input.baseCurrency);
  let cy = y;

  cy = reportPdfDrawSectionTitle(doc, labels.sectionWealth, x, cy);
  reportPdfHairline(doc, x, cy, x + colWidth);
  cy += 5;

  if (layout.showTreasury && input.treasury) {
    const slices = buildAllocationBarSlices(input.treasury, labels);
    if (slices.length > 0) {
      reportPdfSetSansFont(doc, "normal");
      doc.setFontSize(8);
      reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
      doc.text(labels.allocation, x, cy);
      cy += 3;
      cy = drawAllocationBar(doc, slices, x, cy, colWidth, 7);
      cy += 5.5;

      const pctX = x + colWidth;
      const valX = x + colWidth * 0.68;
      for (const slice of slices) {
        reportPdfSetRgb(doc, "fill", slice.color);
        doc.circle(x + 1.2, cy - 1, 1.1, "F");
        reportPdfSetSansFont(doc, "normal");
        doc.setFontSize(8);
        reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
        doc.text(slice.label, x + 4.5, cy, {
          maxWidth: colWidth * 0.38,
        });
        reportPdfSetMoneyFont(doc, "bold");
        reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
        doc.text(snap(slice.value), valX, cy, {
          align: "right",
          maxWidth: colWidth * 0.28,
        });
        reportPdfSetSansFont(doc, "normal");
        reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
        doc.text(formatSnapshotPctUnsigned(slice.pct, locale), pctX, cy, {
          align: "right",
          maxWidth: colWidth * 0.22,
        });
        cy += 5.5;
      }
      cy += 2;
    }
  }

  if (hasPositiveMoney(input.cashOnHand)) {
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
      snap(input.cashOnHand),
      formatSnapshotAsOf(input.cashAsOfDate, locale, labels),
    );
  }

  if (hasNonZeroMoney(input.envelopeAvailable) && layout.showWealth) {
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      labels.readyToAssign,
      snap(input.envelopeAvailable),
      null,
      input.envelopeAvailable,
    );
  }

  if (options.includeFootnotes) {
    const footnotes =
      input.illiquidFootnotes?.filter((line) => line.trim()) ?? [];
    if (footnotes.length > 0) {
      cy += 2;
      reportPdfSetSansFont(doc, "normal");
      doc.setFontSize(7);
      reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
      for (const line of footnotes.slice(0, 8)) {
        const wrapped = doc.splitTextToSize(
          pdfSafeText(line),
          colWidth,
        ) as string[];
        doc.text(wrapped.slice(0, 2), x, cy);
        cy += Math.min(wrapped.length, 2) * 3.2;
      }
    }
  }

  return cy;
}

export function drawMonthColumn(
  doc: JsPdfDoc,
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
  x: number,
  y: number,
  colWidth: number,
): number {
  const locale = input.locale;
  const snap = (value: number | null | undefined) =>
    formatSnapshotEur(value, locale, false, input.baseCurrency);
  const signed = (value: number | null | undefined) =>
    reportPdfFormatSignedEur(value, locale, false, input.baseCurrency);
  let cy = y;

  cy = reportPdfDrawSectionTitle(doc, labels.sectionMonth, x, cy);
  reportPdfHairline(doc, x, cy, x + colWidth);
  cy += 5;

  if (hasPositiveMoney(input.incomeActual)) {
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      labels.income,
      snap(input.incomeActual),
      formatSnapshotOfPlan(
        input.incomeActual,
        input.incomePlanned,
        locale,
        labels,
      ) ??
        formatPlanHint(input.incomePlanned, locale, labels, input.baseCurrency),
    );
  }
  if (hasPositiveMoney(input.expenseActual)) {
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      labels.spent,
      snap(input.expenseActual),
      formatSnapshotOfPlan(
        input.expenseActual,
        input.expensePlanned,
        locale,
        labels,
      ) ??
        formatPlanHint(
          input.expensePlanned,
          locale,
          labels,
          input.baseCurrency,
        ),
    );
  }
  if (
    input.netActual != null &&
    Number.isFinite(input.netActual) &&
    (hasPositiveMoney(input.incomeActual) ||
      hasPositiveMoney(input.expenseActual) ||
      hasNonZeroMoney(input.netActual))
  ) {
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      labels.net,
      signed(input.netActual),
      null,
      input.netActual,
    );
  }

  if (!layout.showWealth) {
    if (
      hasPositiveMoney(input.cashOnHand) &&
      layout.heroKind !== "cash_on_hand"
    ) {
      cy = metricRow(
        doc,
        x,
        colWidth,
        cy,
        formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
        snap(input.cashOnHand),
        formatSnapshotAsOf(input.cashAsOfDate, locale, labels),
      );
    }
    if (
      hasNonZeroMoney(input.envelopeAvailable) &&
      layout.heroKind !== "ready_to_assign"
    ) {
      cy = metricRow(
        doc,
        x,
        colWidth,
        cy,
        labels.readyToAssign,
        snap(input.envelopeAvailable),
        null,
        input.envelopeAvailable,
      );
    }
  }

  if (
    input.topExpenseCategory?.trim() &&
    hasPositiveMoney(input.topExpenseActual)
  ) {
    cy += 1;
    cy = metricRow(
      doc,
      x,
      colWidth,
      cy,
      labels.topCategory,
      snap(input.topExpenseActual),
      pdfSafeText(input.topExpenseCategory.trim()),
    );
  }

  cy = drawMomChip(doc, input, labels, x, cy, colWidth);

  return cy;
}

export function drawMomChip(
  doc: JsPdfDoc,
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
  x: number,
  y: number,
  colWidth: number,
): number {
  const chipText = formatSnapshotMomChip(input, labels);
  if (!chipText) return y;
  const chipLines = doc.splitTextToSize(chipText, colWidth - 6) as string[];
  const chipH = 5 + Math.min(chipLines.length, 3) * 3.8;
  reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
  doc.roundedRect(x, y, colWidth, chipH, 1, 1, "F");
  reportPdfSetSansFont(doc, "normal");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  doc.text(chipLines.slice(0, 3), x + 3, y + 4.2);
  return y + chipH + 3;
}

export function buildMonthPlanTableRows(
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
): string[][] {
  const locale = input.locale;
  const snap = (value: number | null | undefined) =>
    formatSnapshotEur(value, locale, false, input.baseCurrency);
  const dash = "—";
  const rows: string[][] = [];
  if (
    hasPositiveMoney(input.incomeActual) ||
    hasPositiveMoney(input.incomePlanned)
  ) {
    rows.push([
      labels.income,
      snap(input.incomeActual ?? 0),
      hasPositiveMoney(input.incomePlanned) ? snap(input.incomePlanned) : dash,
      formatSnapshotOfPlan(
        input.incomeActual,
        input.incomePlanned,
        locale,
        labels,
      ) ?? dash,
    ]);
  }
  if (
    hasPositiveMoney(input.expenseActual) ||
    hasPositiveMoney(input.expensePlanned)
  ) {
    rows.push([
      labels.spent,
      snap(input.expenseActual ?? 0),
      hasPositiveMoney(input.expensePlanned)
        ? snap(input.expensePlanned)
        : dash,
      formatSnapshotOfPlan(
        input.expenseActual,
        input.expensePlanned,
        locale,
        labels,
      ) ?? dash,
    ]);
  }
  if (
    input.netActual != null &&
    Number.isFinite(input.netActual) &&
    rows.length > 0
  ) {
    rows.push([
      labels.net,
      reportPdfFormatSignedEur(
        input.netActual,
        locale,
        false,
        input.baseCurrency,
      ),
      dash,
      dash,
    ]);
  }
  return rows;
}

export function drawCashflowTrend(
  doc: JsPdfDoc,
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
  y: number,
): number {
  const points = (input.cashflowTrend ?? []).filter((row) =>
    Number.isFinite(row.netActual),
  );
  if (points.length < 2) return y;

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  let cy = reportPdfDrawSectionTitle(
    doc,
    labels.cashflowTrend,
    REPORT_PDF_MARGIN,
    y,
  );
  reportPdfHairline(
    doc,
    REPORT_PDF_MARGIN,
    cy,
    REPORT_PDF_MARGIN + contentWidth,
  );
  cy += 4;

  const plotH = 18;
  const maxAbs = Math.max(...points.map((p) => Math.abs(p.netActual)), 1);
  const gap = 2;
  const barW = Math.min(
    12,
    (contentWidth - gap * (points.length - 1)) / points.length,
  );
  const zeroY = cy + plotH / 2;

  points.forEach((point, index) => {
    const x = REPORT_PDF_MARGIN + index * (barW + gap);
    const h = (Math.abs(point.netActual) / maxAbs) * (plotH / 2 - 1);
    const isPos = point.netActual >= 0;
    reportPdfSetRgb(
      doc,
      "fill",
      isPos ? REPORT_PDF_BRASS : REPORT_PDF_NEGATIVE,
    );
    if (isPos) {
      doc.rect(x, zeroY - h, barW, Math.max(h, 0.4), "F");
    } else {
      doc.rect(x, zeroY, barW, Math.max(h, 0.4), "F");
    }
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(5.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    doc.text(pdfSafeText(point.label), x + barW / 2, cy + plotH + 3.5, {
      align: "center",
      maxWidth: barW + 1,
    });
  });

  reportPdfSetRgb(doc, "draw", REPORT_PDF_RULE);
  doc.setLineWidth(0.2);
  doc.line(REPORT_PDF_MARGIN, zeroY, REPORT_PDF_MARGIN + contentWidth, zeroY);

  return cy + plotH + 8;
}

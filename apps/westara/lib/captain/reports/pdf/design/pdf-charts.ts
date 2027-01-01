/** Vector charts for the report PDFs: flat fills, direct labels, print-safe hatches. */

import {
  drawPdfText,
  fitPdfText,
  type JsPdfDoc,
  pdfTextWidth,
  setPdfColor,
} from "@/lib/captain/reports/pdf/design/pdf-fonts";
import {
  PDF_COLOR,
  PDF_FILL_GAIN,
  PDF_FILL_LOSS,
  PDF_SERIES,
  PDF_TEXT,
  type PdfFill,
  type PdfRgb,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";

export type PdfBox = { x: number; y: number; w: number; h: number };

const PT = 0.3528;
const HATCH_STEP = 1.5;

function drawHatch(doc: JsPdfDoc, box: PdfBox, fill: PdfFill): void {
  if (fill.hatch === "none" || box.w < 0.6 || box.h < 0.6) return;
  setPdfColor(doc, "draw", fill.hatchColor ?? PDF_COLOR.ground);
  doc.setLineWidth(0.16);
  doc.setLineCap("butt");
  if (fill.hatch === "horizontal" || fill.hatch === "cross") {
    for (let dy = HATCH_STEP; dy < box.h; dy += HATCH_STEP) {
      doc.line(box.x, box.y + dy, box.x + box.w, box.y + dy);
    }
  }
  if (fill.hatch === "horizontal") return;
  for (let c = -box.h + HATCH_STEP; c < box.w; c += HATCH_STEP) {
    // 45 degree line, cut to the box by hand so no clip path is needed.
    const x1 = Math.max(0, c);
    const x2 = Math.min(box.w, c + box.h);
    if (x2 <= x1) continue;
    doc.line(
      box.x + x1,
      box.y + box.h - (x1 - c),
      box.x + x2,
      box.y + box.h - (x2 - c),
    );
  }
}

export function drawPdfFill(doc: JsPdfDoc, box: PdfBox, fill: PdfFill): void {
  if (box.w <= 0 || box.h <= 0) return;
  setPdfColor(doc, "fill", fill.color);
  doc.rect(box.x, box.y, box.w, box.h, "F");
  drawHatch(doc, box, fill);
  if (fill.outline) {
    setPdfColor(doc, "draw", PDF_COLOR.ink);
    doc.setLineWidth(0.25 * PT);
    doc.rect(box.x, box.y, box.w, box.h, "S");
  }
}

/** Outline only: a planned value, next to the solid actual one. */
function drawOutlineBar(doc: JsPdfDoc, box: PdfBox, color: PdfRgb): void {
  if (box.w <= 0 || box.h <= 0) return;
  setPdfColor(doc, "draw", color);
  doc.setLineWidth(0.3);
  doc.rect(box.x, box.y, box.w, box.h, "S");
}

export function drawHairline(
  doc: JsPdfDoc,
  x1: number,
  y: number,
  x2: number,
  color: PdfRgb = PDF_COLOR.hairline,
  width = 0.2,
): void {
  setPdfColor(doc, "draw", color);
  doc.setLineWidth(width);
  doc.setLineCap("butt");
  doc.line(x1, y, x2, y);
}

/** Round axis steps that enclose `min`..`max`. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  const span = max - min || Math.abs(max) || 1;
  const raw = span / Math.max(1, target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = start; ; value += step) {
    ticks.push(Math.abs(value) < step / 1e6 ? 0 : value);
    if (value >= max - step / 1e6 || ticks.length > 12) break;
  }
  return ticks;
}

function polyline(
  doc: JsPdfDoc,
  points: Array<[number, number]>,
  color: PdfRgb,
  width: number,
): void {
  const [first, ...rest] = points;
  if (!first || rest.length === 0) return;
  setPdfColor(doc, "draw", color);
  doc.setLineWidth(width);
  doc.setLineJoin("round");
  doc.setLineCap("round");
  let previous = first;
  const deltas = rest.map((point) => {
    const delta = [point[0] - previous[0], point[1] - previous[1]];
    previous = point;
    return delta;
  });
  doc.lines(deltas, first[0], first[1], [1, 1], "S", false);
}

/** Small trend without axes. Start and end values sit under the ends. */
export function drawSparkline(
  doc: JsPdfDoc,
  box: PdfBox,
  values: readonly number[],
  labels?: { start: string; end: string },
): void {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length < 2) return;
  const plotH = labels ? box.h - 4.6 : box.h;
  const min = Math.min(...valid);
  const range = Math.max(...valid) - min || 1;
  const points = valid.map((value, index): [number, number] => [
    box.x + (index / (valid.length - 1)) * box.w,
    box.y + (1 - (value - min) / range) * plotH,
  ]);
  polyline(doc, points, PDF_SERIES.terracotta, 0.55);
  const last = points[points.length - 1];
  if (last) {
    setPdfColor(doc, "fill", PDF_SERIES.terracotta);
    doc.circle(last[0], last[1], 0.9, "F");
  }
  if (!labels) return;
  const style = PDF_TEXT.note;
  const y = box.y + box.h;
  const startW = pdfTextWidth(doc, labels.start, style);
  const endW = pdfTextWidth(doc, labels.end, PDF_TEXT.noteBold);
  // The end value matters more: the start goes when both cannot stand apart.
  if (startW + endW + 3 <= box.w) {
    drawPdfText(doc, labels.start, box.x, y, style, { color: PDF_COLOR.muted });
  }
  drawPdfText(doc, labels.end, box.x + box.w, y, PDF_TEXT.noteBold, {
    align: "right",
  });
}

type AxisScale = { toY: (value: number) => number; plot: PdfBox };

/** Value axis with hairline grid; returns the plot area right of the labels. */
function drawValueAxis(
  doc: JsPdfDoc,
  box: PdfBox,
  ticks: number[],
  format: (value: number) => string,
  bottom: number,
): AxisScale {
  const labels = ticks.map((tick) => fitPdfText(doc, format(tick)));
  const labelW = Math.max(
    ...labels.map((label) => pdfTextWidth(doc, label, PDF_TEXT.note)),
  );
  const plot: PdfBox = {
    x: box.x + labelW + 2.4,
    y: box.y + 2,
    w: box.w - labelW - 2.4,
    h: box.h - bottom - 2,
  };
  const min = ticks[0] ?? 0;
  const max = ticks[ticks.length - 1] ?? 1;
  const toY = (value: number) =>
    plot.y + (1 - (value - min) / (max - min || 1)) * plot.h;
  ticks.forEach((tick, index) => {
    const y = toY(tick);
    drawHairline(
      doc,
      plot.x,
      y,
      plot.x + plot.w,
      tick === 0 ? PDF_COLOR.muted : PDF_COLOR.hairline,
      tick === 0 ? 0.25 : 0.2,
    );
    drawPdfText(
      doc,
      labels[index] ?? "",
      plot.x - 2.4,
      y + 0.9,
      PDF_TEXT.note,
      { color: PDF_COLOR.muted, align: "right" },
    );
  });
  return { toY, plot };
}

/** Category labels under a plot; every n-th one when they would touch. */
function drawCategoryLabels(
  doc: JsPdfDoc,
  labels: readonly string[],
  centers: readonly number[],
  y: number,
  slot: number,
): void {
  const widest = Math.max(
    ...labels.map((label) => pdfTextWidth(doc, label, PDF_TEXT.note)),
    1,
  );
  const every = Math.max(1, Math.ceil((widest + 1.5) / slot));
  const lastIndex = labels.length - 1;
  labels.forEach((label, index) => {
    if ((lastIndex - index) % every !== 0) return;
    drawPdfText(doc, label, centers[index] ?? 0, y, PDF_TEXT.note, {
      align: "center",
      color: PDF_COLOR.muted,
    });
  });
}

export type PdfTrendPoint = {
  value: number;
  /** Position 0..1 along the axis. Even spacing when left out. */
  at?: number;
};

export type PdfTrendInput = {
  points: readonly PdfTrendPoint[];
  axisFormat: (value: number) => string;
  /** Labels along the axis, each with its 0..1 position. */
  axisLabels: ReadonlyArray<{ at: number; text: string }>;
  endLabel: string;
  /** A balance moves in steps, a wealth line does not. */
  step?: boolean;
  fromZero?: boolean;
};

export function drawTrendChart(
  doc: JsPdfDoc,
  box: PdfBox,
  input: PdfTrendInput,
): void {
  const points = input.points.filter((point) => Number.isFinite(point.value));
  if (points.length < 2) return;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const ticks = niceTicks(
    input.fromZero ? Math.min(0, low) : low,
    Math.max(...values),
  );
  const { toY, plot } = drawValueAxis(doc, box, ticks, input.axisFormat, 6);
  const toX = (at: number) => plot.x + at * plot.w;
  const line: Array<[number, number]> = [];
  points.forEach((point, index) => {
    const x = toX(point.at ?? index / (points.length - 1));
    const y = toY(point.value);
    const previous = line[line.length - 1];
    if (input.step && previous) line.push([x, previous[1]]);
    line.push([x, y]);
  });
  polyline(doc, line, PDF_SERIES.terracotta, 0.6);
  const last = line[line.length - 1];
  if (last) {
    setPdfColor(doc, "fill", PDF_SERIES.terracotta);
    doc.circle(last[0], last[1], 1, "F");
    const labelW = pdfTextWidth(doc, input.endLabel, PDF_TEXT.labelBold);
    const above = last[1] - 2.4;
    const below = last[1] + 5;
    const from = last[0] - labelW - 1.5;
    const crossed = (base: number) =>
      line.some((point, index) => {
        const next = line[index + 1];
        if (!next || Math.max(point[0], next[0]) < from) return false;
        const [low, high] = [point[1], next[1]].sort((p, q) => p - q);
        return (high ?? 0) > base - 3.2 && (low ?? 0) < base + 1;
      });
    // A label may reach over the top line; the heading leaves room for it.
    const fitsAbove = above >= plot.y - 2;
    const fitsBelow = below <= plot.y + plot.h - 0.5;
    // Above the line when it is free there, else below it.
    const y =
      fitsAbove && (!crossed(above) || !fitsBelow || crossed(below))
        ? above
        : below;
    setPdfColor(doc, "fill", PDF_COLOR.ground);
    doc.rect(last[0] - labelW - 0.8, y - 2.9, labelW + 1.6, 3.8, "F");
    drawPdfText(doc, input.endLabel, last[0], y, PDF_TEXT.labelBold, {
      align: "right",
    });
  }
  let edge = Number.NEGATIVE_INFINITY;
  for (const label of input.axisLabels) {
    const width = pdfTextWidth(doc, label.text, PDF_TEXT.note);
    const x = Math.min(
      Math.max(toX(label.at), plot.x + width / 2),
      plot.x + plot.w - width / 2,
    );
    if (x - width / 2 < edge + 2) continue;
    drawPdfText(doc, label.text, x, box.y + box.h - 1, PDF_TEXT.note, {
      align: "center",
      color: PDF_COLOR.muted,
    });
    edge = x + width / 2;
  }
}

export type PdfColumnSeries = {
  label: string;
  fill: PdfFill;
  values: readonly number[];
};

/** Vertical bars side by side per category (months): income next to expenses. */
export function drawGroupedColumns(
  doc: JsPdfDoc,
  box: PdfBox,
  input: {
    categories: readonly string[];
    series: readonly PdfColumnSeries[];
    axisFormat: (value: number) => string;
  },
): void {
  const all = input.series.flatMap((series) => [...series.values]);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
  const { toY, plot } = drawValueAxis(doc, box, ticks, input.axisFormat, 6);
  const slot = plot.w / Math.max(1, input.categories.length);
  const gap = 0.5;
  const barW = Math.min(
    9,
    (slot * 0.72 - gap * (input.series.length - 1)) / input.series.length,
  );
  const groupW = barW * input.series.length + gap * (input.series.length - 1);
  const zero = toY(0);
  const centers = input.categories.map((_, i) => plot.x + slot * (i + 0.5));
  input.series.forEach((series, seriesIndex) => {
    series.values.forEach((value, index) => {
      const y = toY(value);
      drawPdfFill(
        doc,
        {
          x: (centers[index] ?? 0) - groupW / 2 + seriesIndex * (barW + gap),
          y: Math.min(y, zero),
          w: barW,
          h: Math.abs(zero - y),
        },
        series.fill,
      );
    });
  });
  drawHairline(doc, plot.x, zero, plot.x + plot.w, PDF_COLOR.muted, 0.25);
  drawCategoryLabels(doc, input.categories, centers, box.y + box.h - 1, slot);
}

/** One value per category, gains above and losses below a shared zero line. */
export function drawSignedColumns(
  doc: JsPdfDoc,
  box: PdfBox,
  input: {
    categories: readonly string[];
    values: readonly number[];
    axisFormat: (value: number) => string;
    /** Printed at each bar when it fits its slot. */
    valueFormat?: (value: number) => string;
    /** Plain amounts (dividends) use one series colour. */
    fill?: PdfFill;
  },
): void {
  const ticks = niceTicks(
    Math.min(0, ...input.values),
    Math.max(0, ...input.values),
  );
  const { toY, plot } = drawValueAxis(doc, box, ticks, input.axisFormat, 6);
  const slot = plot.w / Math.max(1, input.categories.length);
  const barW = Math.min(16, slot * 0.6);
  const zero = toY(0);
  const centers = input.categories.map((_, i) => plot.x + slot * (i + 0.5));
  const texts = input.values.map((value) =>
    input.valueFormat && value !== 0 ? input.valueFormat(value) : "",
  );
  const showValues = texts.every(
    (text) => pdfTextWidth(doc, text, PDF_TEXT.note) <= slot - 0.8,
  );
  input.values.forEach((value, index) => {
    if (value === 0) return;
    const y = toY(value);
    const center = centers[index] ?? 0;
    drawPdfFill(
      doc,
      {
        x: center - barW / 2,
        y: Math.min(y, zero),
        w: barW,
        h: Math.max(0.3, Math.abs(zero - y)),
      },
      input.fill ?? (value > 0 ? PDF_FILL_GAIN : PDF_FILL_LOSS),
    );
    if (!showValues) return;
    drawPdfText(
      doc,
      texts[index] ?? "",
      center,
      value > 0 ? y - 1.2 : y + 3.3,
      PDF_TEXT.note,
      { align: "center" },
    );
  });
  drawHairline(doc, plot.x, zero, plot.x + plot.w, PDF_COLOR.muted, 0.25);
  drawCategoryLabels(doc, input.categories, centers, box.y + box.h - 1, slot);
}

/** Stacked columns per year with the total as a line on top. */
export function drawStackedColumns(
  doc: JsPdfDoc,
  box: PdfBox,
  input: {
    categories: readonly string[];
    series: readonly PdfColumnSeries[];
    totals: readonly number[];
    axisFormat: (value: number) => string;
    totalFormat: (value: number) => string;
  },
): void {
  const ticks = niceTicks(0, Math.max(...input.totals, 1) * 1.06);
  const { toY, plot } = drawValueAxis(doc, box, ticks, input.axisFormat, 6);
  const slot = plot.w / Math.max(1, input.categories.length);
  const barW = Math.min(20, slot * 0.52);
  const centers = input.categories.map((_, i) => plot.x + slot * (i + 0.5));
  const zero = toY(0);
  input.categories.forEach((_, index) => {
    let base = 0;
    for (const series of input.series) {
      const value = Math.max(0, series.values[index] ?? 0);
      if (value === 0) continue;
      const top = toY(base + value);
      const height = toY(base) - top;
      const gap = height > 1 && base > 0 ? 0.35 : 0;
      drawPdfFill(
        doc,
        {
          x: (centers[index] ?? 0) - barW / 2,
          y: top,
          w: barW,
          h: Math.max(0.2, height - gap),
        },
        series.fill,
      );
      base += value;
    }
  });
  const line = input.totals.map((total, index): [number, number] => [
    centers[index] ?? 0,
    toY(total) - 1.4,
  ]);
  polyline(doc, line, PDF_COLOR.ink, 0.35);
  const texts = input.totals.map(input.totalFormat);
  const widest = Math.max(
    ...texts.map((text) => pdfTextWidth(doc, text, PDF_TEXT.noteBold)),
  );
  const every = Math.max(1, Math.ceil((widest + 1) / slot));
  line.forEach(([x, y], index) => {
    setPdfColor(doc, "fill", PDF_COLOR.ink);
    doc.circle(x, y, 0.65, "F");
    if ((line.length - 1 - index) % every !== 0) return;
    drawPdfText(doc, texts[index] ?? "", x, y - 1.8, PDF_TEXT.noteBold, {
      align: "center",
    });
  });
  drawHairline(doc, plot.x, zero, plot.x + plot.w, PDF_COLOR.muted, 0.25);
  drawCategoryLabels(doc, input.categories, centers, box.y + box.h - 1, slot);
}

/** Horizontal bar rows share this height. */
export const PDF_BAR_ROW = 6.4;
export const PDF_PLAN_ROW = 8.8;

export type PdfRankRow = {
  label: string;
  value: number;
  valueLabel: string;
  shareLabel?: string;
  fill?: PdfFill;
};

/** Ranked bars from one base line: label, bar, value, share. */
export function drawRankBars(
  doc: JsPdfDoc,
  box: Omit<PdfBox, "h">,
  rows: readonly PdfRankRow[],
  fill: PdfFill,
): number {
  if (rows.length === 0) return box.y;
  const widest = (pick: (row: PdfRankRow) => string) =>
    Math.max(...rows.map((r) => pdfTextWidth(doc, pick(r), PDF_TEXT.label)));
  const labelW = Math.min(
    box.w * 0.34,
    widest((row) => row.label),
  );
  const shareW = widest((row) => row.shareLabel ?? "");
  const valueW = Math.max(
    ...rows.map((r) => pdfTextWidth(doc, r.valueLabel, PDF_TEXT.labelBold)),
  );
  const right = box.x + box.w;
  const barX = box.x + labelW + 4;
  const barMax = right - barX - valueW - (shareW > 0 ? shareW + 4 : 0) - 4;
  const max = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
  rows.forEach((row, index) => {
    const y = box.y + index * PDF_BAR_ROW;
    const base = y + 4.3;
    drawPdfText(doc, row.label, box.x, base, PDF_TEXT.label, {
      maxWidth: labelW + 0.2,
    });
    drawPdfFill(
      doc,
      {
        x: barX,
        y: y + 1.3,
        w: Math.max(0.4, (Math.abs(row.value) / max) * barMax),
        h: 3.9,
      },
      row.fill ?? fill,
    );
    drawPdfText(
      doc,
      row.valueLabel,
      right - (shareW > 0 ? shareW + 4 : 0),
      base,
      PDF_TEXT.labelBold,
      { align: "right" },
    );
    if (row.shareLabel) {
      drawPdfText(doc, row.shareLabel, right, base, PDF_TEXT.label, {
        align: "right",
        color: PDF_COLOR.muted,
      });
    }
  });
  return box.y + rows.length * PDF_BAR_ROW;
}

/** Gains to the right, losses to the left of one zero line. */
export function drawDivergingBars(
  doc: JsPdfDoc,
  box: Omit<PdfBox, "h">,
  rows: readonly PdfRankRow[],
): number {
  if (rows.length === 0) return box.y;
  const labelW = Math.min(
    box.w * 0.3,
    Math.max(...rows.map((r) => pdfTextWidth(doc, r.label, PDF_TEXT.label))),
  );
  const valueW =
    Math.max(
      ...rows.map((r) => pdfTextWidth(doc, r.valueLabel, PDF_TEXT.labelBold)),
    ) + 2;
  const maxGain = Math.max(0, ...rows.map((row) => row.value));
  const maxLoss = Math.max(0, ...rows.map((row) => -row.value));
  const plotX = box.x + labelW + 4;
  const plotW = box.w - labelW - 4;
  // Value labels stand outside the bars, so both ends keep room for them.
  const barRoom =
    plotW - (maxGain > 0 ? valueW : 0) - (maxLoss > 0 ? valueW : 0);
  const scale = barRoom / (maxGain + maxLoss || 1);
  const zeroX = plotX + (maxLoss > 0 ? valueW + maxLoss * scale : 0);
  rows.forEach((row, index) => {
    const y = box.y + index * PDF_BAR_ROW;
    const base = y + 4.3;
    drawPdfText(doc, row.label, box.x, base, PDF_TEXT.label, {
      maxWidth: labelW + 0.2,
    });
    const w = Math.max(0.4, Math.abs(row.value) * scale);
    const isGain = row.value >= 0;
    drawPdfFill(
      doc,
      { x: isGain ? zeroX : zeroX - w, y: y + 1.3, w, h: 3.9 },
      isGain ? PDF_FILL_GAIN : PDF_FILL_LOSS,
    );
    drawPdfText(
      doc,
      row.valueLabel,
      isGain ? zeroX + w + 1.6 : zeroX - w - 1.6,
      base,
      PDF_TEXT.labelBold,
      {
        align: isGain ? "left" : "right",
        color: isGain ? PDF_COLOR.gain : PDF_COLOR.loss,
      },
    );
  });
  const bottom = box.y + rows.length * PDF_BAR_ROW;
  setPdfColor(doc, "draw", PDF_COLOR.muted);
  doc.setLineWidth(0.25);
  doc.line(zeroX, box.y + 0.4, zeroX, bottom - 0.4);
  return bottom;
}

export type PdfPlanActualRow = {
  label: string;
  planned: number;
  actual: number;
  plannedLabel: string;
  actualLabel: string;
  deltaLabel: string;
  /** Good or bad for the household; decides the delta colour. */
  deltaTone: "gain" | "loss" | "none";
};

/** Planned outlined, actual solid, one pair per category. */
export function drawPlanActualBars(
  doc: JsPdfDoc,
  box: Omit<PdfBox, "h">,
  rows: readonly PdfPlanActualRow[],
  fill: PdfFill,
): number {
  if (rows.length === 0) return box.y;
  const width = (pick: (row: PdfPlanActualRow) => string) =>
    Math.max(
      ...rows.map((r) => pdfTextWidth(doc, pick(r), PDF_TEXT.labelBold)),
    );
  const labelW = Math.min(
    box.w * 0.28,
    width((row) => row.label),
  );
  const deltaW = width((row) => row.deltaLabel);
  const amountW = Math.max(
    width((row) => row.actualLabel),
    width((row) => row.plannedLabel),
  );
  const right = box.x + box.w;
  const barX = box.x + labelW + 4;
  const barMax = right - barX - deltaW - amountW - 9;
  const max = Math.max(...rows.flatMap((row) => [row.planned, row.actual]), 1);
  rows.forEach((row, index) => {
    const y = box.y + index * PDF_PLAN_ROW;
    const middle = y + 5.2;
    drawPdfText(doc, row.label, box.x, middle, PDF_TEXT.label, {
      maxWidth: labelW + 0.2,
    });
    drawPdfFill(
      doc,
      { x: barX, y: y + 1, w: (row.actual / max) * barMax, h: 3 },
      fill,
    );
    drawOutlineBar(
      doc,
      { x: barX, y: y + 4.6, w: (row.planned / max) * barMax, h: 2.6 },
      PDF_COLOR.muted,
    );
    const amountX = right - deltaW - 5;
    drawPdfText(doc, row.actualLabel, amountX, y + 3.7, PDF_TEXT.labelBold, {
      align: "right",
    });
    drawPdfText(doc, row.plannedLabel, amountX, y + 7.1, PDF_TEXT.note, {
      align: "right",
      color: PDF_COLOR.muted,
    });
    drawPdfText(doc, row.deltaLabel, right, middle, PDF_TEXT.labelBold, {
      align: "right",
      color:
        row.deltaTone === "gain"
          ? PDF_COLOR.gain
          : row.deltaTone === "loss"
            ? PDF_COLOR.loss
            : PDF_COLOR.muted,
    });
  });
  return box.y + rows.length * PDF_PLAN_ROW;
}

export type PdfSegment = {
  label: string;
  value: number;
  valueLabel: string;
  shareLabel: string;
  fill: PdfFill;
};

const SEGMENT_ROW = 5.4;

/** Height `drawAllocationBar` will use for these segments. */
export function allocationBarHeight(count: number, columns = 2): number {
  return 9 + 4 + Math.ceil(count / columns) * SEGMENT_ROW;
}

/** One stacked bar with gaps; every part is named with value and share below. */
export function drawAllocationBar(
  doc: JsPdfDoc,
  box: Omit<PdfBox, "h">,
  segments: readonly PdfSegment[],
  columns = 2,
): number {
  const shown = segments.filter((segment) => segment.value > 0);
  const total = shown.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) return box.y;
  const gap = 0.6;
  const usable = box.w - gap * (shown.length - 1);
  let x = box.x;
  for (const segment of shown) {
    const w = (segment.value / total) * usable;
    drawPdfFill(doc, { x, y: box.y, w, h: 9 }, segment.fill);
    const textW = pdfTextWidth(doc, segment.shareLabel, PDF_TEXT.labelBold);
    if (w >= textW + 4) {
      const onOrange = segment.fill.outline === true;
      if (segment.fill.hatch !== "none") {
        // A quiet plate so the share stays readable on the hatch.
        setPdfColor(doc, "fill", segment.fill.color);
        doc.rect(x + w / 2 - textW / 2 - 1, box.y + 2.2, textW + 2, 4.6, "F");
      }
      drawPdfText(
        doc,
        segment.shareLabel,
        x + w / 2,
        box.y + 5.6,
        PDF_TEXT.labelBold,
        {
          align: "center",
          color: onOrange ? PDF_COLOR.ink : PDF_COLOR.ground,
        },
      );
    }
    x += w + gap;
  }
  const colGap = 10;
  const colW = (box.w - colGap * (columns - 1)) / columns;
  const rows = Math.ceil(shown.length / columns);
  shown.forEach((segment, index) => {
    const column = Math.floor(index / rows);
    const cx = box.x + column * (colW + colGap);
    const y = box.y + 9 + 4 + (index % rows) * SEGMENT_ROW;
    drawPdfFill(doc, { x: cx, y: y - 0.2, w: 3.2, h: 3.2 }, segment.fill);
    const base = y + 2.6;
    const shareW = pdfTextWidth(doc, "100,00 %", PDF_TEXT.label);
    const right = cx + colW;
    drawPdfText(doc, segment.shareLabel, right, base, PDF_TEXT.label, {
      align: "right",
      color: PDF_COLOR.muted,
    });
    const valueW = drawPdfText(
      doc,
      segment.valueLabel,
      right - shareW - 2,
      base,
      PDF_TEXT.labelBold,
      { align: "right" },
    );
    drawPdfText(doc, segment.label, cx + 5, base, PDF_TEXT.label, {
      maxWidth: colW - 5 - shareW - 2 - valueW - 2,
    });
  });
  return box.y + allocationBarHeight(shown.length, columns);
}

/** Swatch and name per series, on one line; returns the next free y. */
export function drawLegend(
  doc: JsPdfDoc,
  x: number,
  y: number,
  items: ReadonlyArray<{ label: string; fill?: PdfFill; line?: PdfRgb }>,
): number {
  let cx = x;
  for (const item of items) {
    if (item.fill) {
      drawPdfFill(doc, { x: cx, y, w: 3.2, h: 3.2 }, item.fill);
    } else if (item.line) {
      setPdfColor(doc, "draw", item.line);
      doc.setLineWidth(0.45);
      doc.line(cx, y + 1.6, cx + 4, y + 1.6);
    } else {
      drawOutlineBar(
        doc,
        { x: cx + 0.15, y: y + 0.15, w: 2.9, h: 2.9 },
        PDF_COLOR.muted,
      );
    }
    const width = drawPdfText(
      doc,
      item.label,
      cx + 5,
      y + 2.7,
      PDF_TEXT.label,
      {
        color: PDF_COLOR.muted,
      },
    );
    cx += 5 + width + 6;
  }
  return y + 6;
}

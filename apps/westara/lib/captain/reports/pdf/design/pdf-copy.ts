/** Report-only copy (verdicts, takeaways, chart titles), loaded with the PDF. */

import type { CaptainLocale } from "@/lib/i18n/config";
import type en from "@/lib/i18n/namespace-snippets/report-pdf-en.json";

export type ReportPdfCopy = (typeof en)["reportPdf"];

type CopyModule = { default: { reportPdf: ReportPdfCopy } };

/** One chunk per language, so a report never fetches the other ten. */
const LOADERS: Record<CaptainLocale, () => Promise<CopyModule>> = {
  da: () => import("@/lib/i18n/namespace-snippets/report-pdf-da.json"),
  de: () => import("@/lib/i18n/namespace-snippets/report-pdf-de.json"),
  el: () => import("@/lib/i18n/namespace-snippets/report-pdf-el.json"),
  en: () => import("@/lib/i18n/namespace-snippets/report-pdf-en.json"),
  es: () => import("@/lib/i18n/namespace-snippets/report-pdf-es.json"),
  fr: () => import("@/lib/i18n/namespace-snippets/report-pdf-fr.json"),
  it: () => import("@/lib/i18n/namespace-snippets/report-pdf-it.json"),
  nl: () => import("@/lib/i18n/namespace-snippets/report-pdf-nl.json"),
  pl: () => import("@/lib/i18n/namespace-snippets/report-pdf-pl.json"),
  pt: () => import("@/lib/i18n/namespace-snippets/report-pdf-pt.json"),
  ru: () => import("@/lib/i18n/namespace-snippets/report-pdf-ru.json"),
};

export async function loadReportPdfCopy(
  locale: CaptainLocale,
): Promise<ReportPdfCopy> {
  return (await LOADERS[locale]()).default.reportPdf;
}

/**
 * Fill `{name}` slots. An unknown slot stays visible so tests catch it. A value
 * that ends in a period ("2026 г.") does not get a second one.
 */
export function fillPdfCopy(
  template: string,
  values: Record<string, string | number>,
): string {
  return template
    .replace(/\{(\w+)\}/g, (slot, key: string) =>
      key in values ? String(values[key]) : slot,
    )
    .replace(/(?<!\.)\.\.(?!\.)/g, ".");
}

import { formatDate } from "@/lib/captain/core/formatters";
import {
  numericDateFormatLocale,
  usesEuropeanDateOrder,
} from "@/lib/i18n/config";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** ISO YYYY-MM-DD → German display for text inputs (DD.MM.YYYY). */
export function formatIsoDateForGermanInput(
  value: string | null | undefined,
): string {
  return formatIsoDateForLocaleInput(value, "de-DE");
}

/** ISO YYYY-MM-DD → locale display for captain date text inputs. */
export function formatIsoDateForLocaleInput(
  value: string | null | undefined,
  formatLocale = "de-DE",
): string {
  if (!value || !ISO_DATE_RE.test(value)) return "";
  return formatDate(value, numericDateFormatLocale(formatLocale));
}

/** Strip non-digits and insert slash separators while typing (en-US order). */
export function maskUsDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function maskLocaleDateInput(
  raw: string,
  formatLocale = "de-DE",
): string {
  return usesEuropeanDateOrder(formatLocale)
    ? maskGermanDateInput(raw)
    : maskUsDateInput(raw);
}

/** Parse MM/DD/YYYY (flexible widths) → ISO YYYY-MM-DD or null. */
export function parseUsDateInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;

  const month = Number.parseInt(match[1] ?? "", 10);
  const day = Number.parseInt(match[2] ?? "", 10);
  const year = Number.parseInt(match[3] ?? "", 10);

  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function parseLocaleDateInput(
  value: string,
  formatLocale = "de-DE",
): string | null {
  return usesEuropeanDateOrder(formatLocale)
    ? parseGermanDateInput(value)
    : parseUsDateInput(value);
}

export function localeDatePlaceholder(formatLocale = "de-DE"): string {
  if (!usesEuropeanDateOrder(formatLocale)) return "MM/DD/YYYY";
  return formatLocale.toLowerCase().startsWith("de")
    ? "TT.MM.JJJJ"
    : "DD.MM.YYYY";
}

/** Strip non-digits and insert dot separators while typing. */
export function maskGermanDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

/** Parse DD.MM.YYYY (flexible day/month width) → ISO YYYY-MM-DD or null. */
export function parseGermanDateInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!match) return null;

  const day = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const year = Number.parseInt(match[3] ?? "", 10);

  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

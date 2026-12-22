import { formatMessage } from "@/lib/i18n/message-format";

export function formatYearEndDateLabel(
  date: string,
  isExactDec31: boolean,
  formatLocale: string,
  exactDec31Template: string,
): string {
  if (isExactDec31) {
    const year = date.slice(0, 4);
    return formatMessage(exactDec31Template, { year });
  }
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(formatLocale, {
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).format(parsed);
}

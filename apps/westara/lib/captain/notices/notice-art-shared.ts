import type { IllustrationName } from "@/lib/captain/brand/illustration-shared";
import type { NoticeCopyKey } from "@/lib/captain/notices/notices-shared";

/** Leading art for a notice. Unmapped kinds keep their Lucide control glyph. */
const NOTICE_ART: Partial<Record<NoticeCopyKey, IllustrationName>> = {
  sync: "sync-problem",
  reauth: "security",
  budgetPace: "budget-warning",
  newRecurring: "contract-renewal",
  file: "new-report",
};

export function noticeArt(copyKey: NoticeCopyKey): IllustrationName | null {
  return NOTICE_ART[copyKey] ?? null;
}

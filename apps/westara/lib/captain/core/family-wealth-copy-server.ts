import "server-only";

import { getTranslations } from "next-intl/server";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { familyWealthCopyFromIntl } from "@/lib/captain/core/family-wealth-copy-loader";

export async function getFamilyWealthCopy(): Promise<FamilyWealthCopy> {
  const t = await getTranslations("familyWealth");
  return familyWealthCopyFromIntl(t);
}

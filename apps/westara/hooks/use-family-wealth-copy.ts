"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { familyWealthCopyFromIntl } from "@/lib/captain/core/family-wealth-copy-loader";

export function useFamilyWealthCopy(): FamilyWealthCopy {
  const t = useTranslations("familyWealth");

  return useMemo(() => familyWealthCopyFromIntl(t), [t]);
}

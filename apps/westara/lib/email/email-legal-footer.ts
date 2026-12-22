import "server-only";

import {
  buildLegalEmailFooterHtml,
  buildLegalEmailFooterPlain,
  legalEmailFooterLabels,
  marketingLegalHrefs,
} from "@captain/marketing-shared";

import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";

export async function resolveEmailLegalFooter(input?: {
  locale?: string | null;
}): Promise<{ html: string; text: string }> {
  const { operator } = await getResolvedLegalOperator();
  const hrefs = marketingLegalHrefs(resolveLegalMarketingOrigin());
  const labels = legalEmailFooterLabels(input?.locale);
  return {
    html: buildLegalEmailFooterHtml(operator, hrefs, labels),
    text: buildLegalEmailFooterPlain(operator, hrefs, labels),
  };
}

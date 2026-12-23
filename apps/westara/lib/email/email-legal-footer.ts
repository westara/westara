import "server-only";

import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import {
  buildLegalEmailFooterHtml,
  buildLegalEmailFooterPlain,
  legalEmailFooterLabels,
  marketingLegalHrefs,
} from "@captain/marketing-shared";

import { isSovereign } from "@/lib/deployment/mode";
import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";

/** Empty on a self-hosted install: Westara GbR does not send that mail. */
export async function resolveEmailLegalFooter(input?: {
  locale?: string | null;
}): Promise<{ html: string; text: string }> {
  if (isSovereign()) return { html: "", text: "" };
  const { operator } = await getResolvedLegalOperator();
  const hrefs = marketingLegalHrefs(resolveLegalMarketingOrigin());
  const labels = legalEmailFooterLabels(input?.locale);
  return {
    html: buildLegalEmailFooterHtml(
      operator,
      hrefs,
      labels,
      WESTARA_EMAIL_LAYOUT.muted,
    ),
    text: buildLegalEmailFooterPlain(operator, hrefs, labels),
  };
}

/** Focus-aware Bridge chrome strings — household focus omits equity language. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";

export type BridgeChromeCopy = {
  title: string;
  description: string;
  barEmptyHint: string;
  liveMomentTitle: string;
  liveMomentLead: string;
};

/** Resolve Bridge shell / live-moment wording for the captain's focus. */
export function resolveBridgeChromeCopy(
  copy: FamilyWealthCopy,
  focus: CaptainFocus,
): BridgeChromeCopy {
  if (focus === "household") {
    return {
      title: copy.bridgeTitleHousehold,
      description: copy.bridgeDescriptionHousehold,
      barEmptyHint: copy.barEmptyHintHousehold,
      liveMomentTitle: copy.liveMomentTitleHousehold,
      liveMomentLead: copy.liveMomentLeadHousehold,
    };
  }

  if (focus === "portfolio") {
    return {
      title: copy.bridgeTitlePortfolio,
      description: copy.bridgeDescriptionPortfolio,
      barEmptyHint: copy.barEmptyHint,
      liveMomentTitle: copy.liveMomentTitle,
      liveMomentLead: copy.liveMomentLead,
    };
  }

  return {
    title: copy.bridgeTitle,
    description: copy.bridgeDescription,
    barEmptyHint: copy.barEmptyHint,
    liveMomentTitle: copy.liveMomentTitle,
    liveMomentLead: copy.liveMomentLead,
  };
}

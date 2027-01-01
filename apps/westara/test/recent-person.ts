import { DomainError } from "@/lib/api/domain-error-shared";
import type { RecentPersonProof } from "@/lib/auth/passkey-step-up";

const refuse = async () => {
  throw new DomainError("RECENT_SIGN_IN_REQUIRED");
};

/** Signed in a moment ago. */
export const HERE: RecentPersonProof = {
  require: async () => undefined,
  spend: async () => undefined,
};

/** An old session without a confirmation. */
export const NOT_HERE: RecentPersonProof = { require: refuse, spend: refuse };

/** "Confirm with passkey", as the server counts it. */
export function confirmedOnce(): RecentPersonProof & { left: number } {
  const grant = {
    left: 1,
    require: async () => {
      if (grant.left < 1) await refuse();
    },
    spend: async () => {
      await grant.require();
      grant.left -= 1;
    },
  };
  return grant;
}

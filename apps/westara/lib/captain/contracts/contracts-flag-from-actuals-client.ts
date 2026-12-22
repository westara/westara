"use client";

/** Browser: flag an Actuals booking as a contract + optional learn-on-edit toast. */

import { markActualsContractClient } from "@/lib/captain/contracts/contracts-api-client";
import {
  buildContractLearnOnEditOffer,
  contractLearnOnEditSessionKey,
  markContractLearnOnEditOfferedThisSession,
  wasContractLearnOnEditOfferedThisSession,
} from "@/lib/captain/contracts/contracts-learn-on-edit-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";

export type ActualsContractFlagCopy = {
  mark: string;
  learnOnEditTitle: string;
  learnOnEditDescription: string;
  learnOnEditAction: string;
  learnOnEditDone: string;
};

export async function flagActualsAsContract(input: {
  transactionId: string;
  payee: string;
  person?: string | null;
  copy: ActualsContractFlagCopy;
}): Promise<{ contractId: string | null }> {
  const result = await markActualsContractClient(
    input.transactionId,
    false,
    input.person,
  );
  const contractId = result.row?.id ?? null;
  toast.success(input.copy.mark);
  const offer = buildContractLearnOnEditOffer({
    payee: input.payee,
    matchingUnlinkedCount: result.matchingUnlinkedCount,
  });
  if (!offer) return { contractId };
  const key = contractLearnOnEditSessionKey(offer.payeeContains);
  if (wasContractLearnOnEditOfferedThisSession(key)) return { contractId };
  markContractLearnOnEditOfferedThisSession(key);
  showCaptainResultToast(
    {
      tone: "info",
      title: input.copy.learnOnEditTitle,
      support: input.copy.learnOnEditDescription,
      actionLabel: input.copy.learnOnEditAction,
    },
    {
      onAction: () => {
        void markActualsContractClient(
          input.transactionId,
          false,
          input.person,
          { learnOnEdit: true },
        ).then(() => toast.success(input.copy.learnOnEditDone));
      },
    },
  );
  return { contractId };
}

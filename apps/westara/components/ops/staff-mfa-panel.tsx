"use client";

import { StaffMfaMainScreen } from "@/components/ops/staff-mfa-main-screen";
import { StaffMfaRecoveryCodesScreen } from "@/components/ops/staff-mfa-recovery-codes-screen";
import { useStaffMfaFlow } from "@/hooks/use-staff-mfa-flow";

export function StaffMfaPanel() {
  const flow = useStaffMfaFlow();

  if (flow.pendingRecoveryCodes) {
    return (
      <StaffMfaRecoveryCodesScreen
        codes={flow.pendingRecoveryCodes}
        savedAck={flow.savedRecoveryAck}
        onSavedAckChange={flow.setSavedRecoveryAck}
        continuing={flow.continuingToOps}
        busy={flow.mfaActionBusy}
        mfaGrant={flow.mfaGrant}
        codesNeedReverify={flow.codesNeedReverify}
        codesReverifyCode={flow.codesReverifyCode}
        onCodesReverifyCodeChange={flow.setCodesReverifyCode}
        onContinue={() =>
          void flow.continueToOps({
            successMessage: "MFA enabled",
            fromRecoveryCodesScreen: true,
            beforeNavigate: () => {
              flow.setPendingRecoveryCodes(null);
              flow.setCodesNeedReverify(false);
              flow.setCodesReverifyCode("");
            },
          })
        }
        onShowReverify={() => flow.setCodesNeedReverify(true)}
        onVerifyAndContinue={() =>
          flow.verifyMutation.mutate({
            totpCode: flow.codesReverifyCode,
            fromRecoveryCodesScreen: true,
          })
        }
        verifying={flow.verifyMutation.isPending}
      />
    );
  }

  return <StaffMfaMainScreen flow={flow} />;
}

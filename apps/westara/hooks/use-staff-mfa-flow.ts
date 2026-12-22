"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useState } from "react";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { isStaffMfaRecoveryCodeReady } from "@/lib/ops/staff-mfa-recovery-shared";
import { completeStaffMfaSessionAndNavigate } from "@/lib/ops/staff-mfa-session-client";
import { safeOpsCallbackPath } from "@/lib/ops/staff-mfa-session-shared";
import type { StaffMfaStatus } from "@/lib/ops/staff-mfa-shared";
import {
  parseOtpauthSecret,
  shouldShowStaffMfaTotpForm,
  staffMfaGateDescription,
} from "@/lib/ops/staff-mfa-ui-shared";

export const MFA_STATUS_KEY = ["ops-mfa-status"] as const;

type MfaStatusPayload = { status: StaffMfaStatus };

export function useStaffMfaFlow() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { update } = useSession();
  const callbackUrl = safeOpsCallbackPath(
    searchParams.get("callbackUrl") ?? "/ops",
  );

  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [otpauthUri, setOtpauthUri] = useState<string | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [pendingRecoveryCodes, setPendingRecoveryCodes] = useState<
    string[] | null
  >(null);
  const [savedRecoveryAck, setSavedRecoveryAck] = useState(false);
  const [disableConfirmOpen, setDisableConfirmOpen] = useState(false);
  const [continuingToOps, setContinuingToOps] = useState(false);
  const [showManualSecret, setShowManualSecret] = useState(false);
  const [mfaGrant, setMfaGrant] = useState<string | null>(null);
  const [codesNeedReverify, setCodesNeedReverify] = useState(false);
  const [codesReverifyCode, setCodesReverifyCode] = useState("");

  const setMfaStatusCache = useCallback(
    (status: StaffMfaStatus) => {
      queryClient.setQueryData<MfaStatusPayload>(MFA_STATUS_KEY, { status });
    },
    [queryClient],
  );

  const continueToOps = useCallback(
    async (options?: {
      successMessage?: string;
      beforeNavigate?: () => void;
      grant?: string | null;
      fromRecoveryCodesScreen?: boolean;
    }): Promise<boolean> => {
      const grant = options?.grant ?? mfaGrant;
      if (!grant) {
        toast.error("Verify your authenticator code again");
        if (options?.fromRecoveryCodesScreen) {
          setCodesNeedReverify(true);
        }
        return false;
      }
      setContinuingToOps(true);
      try {
        const ok = await completeStaffMfaSessionAndNavigate({
          update,
          callbackUrl,
          mfaGrant: grant,
          onError: (message) => toast.error(message),
          onVerified: () => {
            options?.beforeNavigate?.();
            toast.success(options?.successMessage ?? "MFA verified");
          },
        });
        if (!ok && options?.fromRecoveryCodesScreen) {
          setCodesNeedReverify(true);
        }
        return ok;
      } finally {
        setContinuingToOps(false);
      }
    },
    [callbackUrl, mfaGrant, update],
  );

  const statusQuery = useQuery({
    queryKey: MFA_STATUS_KEY,
    queryFn: () => captainFetchJson<MfaStatusPayload>("/api/ops/mfa"),
  });

  const setupMutation = useMutation({
    mutationFn: async () => {
      return captainFetchJson<{ otpauthUri: string }>("/api/ops/mfa/setup", {
        method: "POST",
      });
    },
    onSuccess: (data) => {
      setOtpauthUri(data.otpauthUri);
      setUseRecovery(false);
      setShowManualSecret(false);
      setCode("");
      setMfaStatusCache("pending");
      void queryClient.invalidateQueries({ queryKey: MFA_STATUS_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: async (input: {
      totpCode: string;
      fromRecoveryCodesScreen?: boolean;
    }) => {
      return captainFetchJson<{
        ok: boolean;
        setup?: boolean;
        recoveryCodes?: string[];
        mfaGrant?: string;
      }>("/api/ops/mfa/verify", {
        method: "POST",
        body: JSON.stringify({ code: input.totpCode }),
      });
    },
    onSuccess: async (data, variables) => {
      if (!data.mfaGrant) {
        toast.error("Could not complete MFA verification");
        setCode("");
        setCodesReverifyCode("");
        if (variables.fromRecoveryCodesScreen) {
          setCodesNeedReverify(true);
        }
        return;
      }
      setMfaGrant(data.mfaGrant);

      if (data.recoveryCodes?.length && !variables.fromRecoveryCodesScreen) {
        setPendingRecoveryCodes(data.recoveryCodes);
        setSavedRecoveryAck(false);
        setCodesNeedReverify(false);
        setCodesReverifyCode("");
        setCode("");
        setMfaStatusCache("enabled");
        void queryClient.invalidateQueries({ queryKey: MFA_STATUS_KEY });
        return;
      }

      await continueToOps({
        grant: data.mfaGrant,
        successMessage: variables.fromRecoveryCodesScreen
          ? "MFA enabled"
          : undefined,
        fromRecoveryCodesScreen: variables.fromRecoveryCodesScreen,
        beforeNavigate: () => {
          setPendingRecoveryCodes(null);
          setCodesNeedReverify(false);
          setCodesReverifyCode("");
        },
      });
      setCode("");
      setCodesReverifyCode("");
    },
    onError: (err: Error, variables) => {
      toast.error(err.message);
      setCode("");
      setCodesReverifyCode("");
      if (variables.fromRecoveryCodesScreen) {
        setCodesNeedReverify(true);
      }
    },
  });

  const recoveryMutation = useMutation({
    mutationFn: async (codeValue: string) => {
      return captainFetchJson<{ ok: boolean; requiresSetup: boolean }>(
        "/api/ops/mfa/recovery",
        {
          method: "POST",
          body: JSON.stringify({ code: codeValue }),
        },
      );
    },
    onSuccess: async () => {
      setMfaStatusCache("disabled");
      setCode("");
      setRecoveryCode("");
      setOtpauthUri(null);
      setUseRecovery(false);
      setShowManualSecret(false);
      setMfaGrant(null);
      await update({ staffMfaVerified: false });
      void queryClient.invalidateQueries({ queryKey: MFA_STATUS_KEY });
      toast.success("Recovery accepted — set up MFA again");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const regenerateMutation = useMutation({
    mutationFn: async (totpCode: string) => {
      return captainFetchJson<{ recoveryCodes: string[]; mfaGrant?: string }>(
        "/api/ops/mfa/recovery/regenerate",
        {
          method: "POST",
          body: JSON.stringify({ code: totpCode }),
        },
      );
    },
    onSuccess: (data) => {
      if (!data.mfaGrant || !data.recoveryCodes?.length) {
        toast.error("Could not regenerate recovery codes");
        setCode("");
        return;
      }
      setMfaGrant(data.mfaGrant);
      setPendingRecoveryCodes(data.recoveryCodes);
      setSavedRecoveryAck(false);
      setCodesNeedReverify(false);
      setCodesReverifyCode("");
      setCode("");
      void queryClient.invalidateQueries({ queryKey: MFA_STATUS_KEY });
      toast.success("New recovery codes generated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const disableMutation = useMutation({
    mutationFn: async (totpCode: string) => {
      await captainFetchJson("/api/ops/mfa/disable", {
        method: "POST",
        body: JSON.stringify({ code: totpCode }),
      });
    },
    onSuccess: async () => {
      setMfaStatusCache("disabled");
      setMfaGrant(null);
      await update({ staffMfaVerified: false });
      setOtpauthUri(null);
      setCode("");
      setPendingRecoveryCodes(null);
      void queryClient.invalidateQueries({ queryKey: MFA_STATUS_KEY });
      toast.success("MFA disabled");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const status = statusQuery.data?.status ?? "disabled";
  const needsSetup = status === "disabled" || status === "pending";
  const showQr = Boolean(otpauthUri);
  const codeReady = code.length === 6;
  const mfaActionBusy =
    verifyMutation.isPending ||
    continuingToOps ||
    regenerateMutation.isPending ||
    disableMutation.isPending ||
    recoveryMutation.isPending ||
    setupMutation.isPending;
  const manualSecret = parseOtpauthSecret(otpauthUri);
  const isError = statusQuery.isError;
  const isLoading = statusQuery.isLoading;
  const description = staffMfaGateDescription(status, {
    showingQr: showQr,
    useRecovery,
    statusError: isError,
  });
  const showTotpForm = shouldShowStaffMfaTotpForm({
    status,
    showQr,
    useRecovery,
    isLoading,
    isError,
  });
  const recoveryReady = isStaffMfaRecoveryCodeReady(recoveryCode);

  return {
    status,
    needsSetup,
    showQr,
    otpauthUri,
    code,
    setCode,
    codeReady,
    recoveryCode,
    setRecoveryCode,
    recoveryReady,
    useRecovery,
    setUseRecovery,
    pendingRecoveryCodes,
    setPendingRecoveryCodes,
    savedRecoveryAck,
    setSavedRecoveryAck,
    disableConfirmOpen,
    setDisableConfirmOpen,
    continuingToOps,
    showManualSecret,
    setShowManualSecret,
    mfaGrant,
    codesNeedReverify,
    setCodesNeedReverify,
    codesReverifyCode,
    setCodesReverifyCode,
    mfaActionBusy,
    manualSecret,
    description,
    showTotpForm,
    isLoading,
    isError,
    statusError: statusQuery.error,
    refetch: statusQuery.refetch,
    setupMutation,
    verifyMutation,
    recoveryMutation,
    regenerateMutation,
    disableMutation,
    continueToOps,
  };
}

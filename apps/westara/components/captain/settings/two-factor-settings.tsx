"use client";

import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { useRef, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import {
  type CaptainTwoFactorConfirmFlowResult,
  type CaptainTwoFactorConfirmResponse,
  createSingleFlight,
  runCaptainTwoFactorConfirmFlow,
} from "@/lib/auth/two-factor-confirm-flow-shared";
import {
  type CaptainTwoFactorSessionLike,
  type CaptainTwoFactorSettingsSnapshot,
  isCaptainTwoFactorSessionReady,
  parseOtpauthSecret,
} from "@/lib/auth/two-factor-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

const QRCode = dynamic(() => import("react-qr-code"), { ssr: false });

type TwoFactorSettingsProps = {
  initial: CaptainTwoFactorSettingsSnapshot;
};

export function TwoFactorSettings({ initial }: TwoFactorSettingsProps) {
  const copy = useProfileCopy().twoFactor;
  const { toastCaptainError } = useCaptainErrorToast();
  const { update } = useSession();

  const [snapshot, setSnapshot] =
    useState<CaptainTwoFactorSettingsSnapshot>(initial);
  const [setupOpen, setSetupOpen] = useState(false);
  const [otpauthUri, setOtpauthUri] = useState<string | null>(null);
  const [setupCode, setSetupCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [disableRecovery, setDisableRecovery] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regenerateCode, setRegenerateCode] = useState("");
  const [sessionRefreshFailed, setSessionRefreshFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const manualSecret = parseOtpauthSecret(otpauthUri);
  const entitled = snapshot.entitled;
  const enabled = snapshot.status === "enabled";

  async function refresh() {
    const next = await captainFetchJson<CaptainTwoFactorSettingsSnapshot>(
      "/api/settings/two-factor",
    );
    setSnapshot(next);
  }

  async function startSetup() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ otpauthUri: string }>(
          "/api/settings/two-factor/setup",
          { method: "POST" },
        );
        setOtpauthUri(data.otpauthUri);
        setSetupCode("");
        setRecoveryCodes(null);
        setSetupOpen(true);
      } catch (err) {
        toastCaptainError(copy.toasts.setupFailed, err);
      }
    });
  }

  // One confirm at a time: a second POST after the first bumped token_version
  // would hit a rotated session and show a false "Unauthorized" error.
  const confirmFlight = useRef(
    createSingleFlight<CaptainTwoFactorConfirmFlowResult>(),
  ).current;

  async function confirmSetup() {
    const pending = confirmFlight(() =>
      withBusy(setBusy, () =>
        runCaptainTwoFactorConfirmFlow({
          postConfirm: () =>
            captainFetchJson<CaptainTwoFactorConfirmResponse>(
              "/api/settings/two-factor/confirm",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code: setupCode.trim() }),
              },
            ),
          updateSession: (twoFactorGrant) =>
            update({ twoFactorSatisfied: true, twoFactorGrant }),
          isSessionReady: (session) =>
            isCaptainTwoFactorSessionReady(
              session as CaptainTwoFactorSessionLike,
            ),
          refreshSnapshot: refresh,
        }),
      ),
    );
    if (!pending) return;
    const result = await pending;
    if (result.kind === "failed") {
      toastCaptainError(copy.toasts.confirmFailed, result.error);
      return;
    }
    setRecoveryCodes(result.recoveryCodes);
    if (!result.snapshotRefreshed) {
      // Confirm succeeded; show it as on even if the refetch did not land.
      setSnapshot((prev) => ({
        ...prev,
        status: "enabled",
        unusedRecoveryCodes: result.recoveryCodes.length,
      }));
    }
    toast.success(copy.toasts.enabled);
    setSessionRefreshFailed(!result.sessionRefreshed);
    if (!result.sessionRefreshed) {
      toast.error(copy.sessionRefreshHint);
    }
  }

  async function confirmDisable() {
    await withBusy(setBusy, async () => {
      try {
        await captainFetchJson("/api/settings/two-factor/disable", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: disableCode.trim(),
            recovery: disableRecovery,
          }),
        });
        setDisableOpen(false);
        setDisableCode("");
        toast.success(copy.toasts.disabled);
        await signOutCaptain();
      } catch (err) {
        toastCaptainError(copy.toasts.disableFailed, err);
      }
    });
  }

  async function confirmRegenerate() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ recoveryCodes: string[] }>(
          "/api/settings/two-factor/recovery/regenerate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code: regenerateCode.trim(),
            }),
          },
        );
        setRegenerateOpen(false);
        setRegenerateCode("");
        setRecoveryCodes(data.recoveryCodes);
        setSetupOpen(true);
        toast.success(copy.toasts.regenerated);
        await refresh();
      } catch (err) {
        toastCaptainError(copy.toasts.regenerateFailed, err);
      }
    });
  }

  function downloadRecovery(codes: string[]) {
    const blob = new Blob([codes.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "westara-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <ProfileSettingsGroup
        id="profile-two-factor"
        title={copy.title}
        hint={copy.hint}
        hintAria={copy.hintAria}
      >
        <p className="captain-type-meta px-4 py-2 text-muted-foreground">
          {copy.description}
        </p>
        {!entitled && !enabled ? (
          <ProfileSettingsRow label={copy.authenticator}>
            <p className="captain-type-meta text-muted-foreground">
              {copy.unavailable}
            </p>
          </ProfileSettingsRow>
        ) : (
          <ProfileSettingsRow label={copy.authenticator}>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
              {enabled ? (
                <CaptainStatusPill tone="ok" label={copy.enabled} />
              ) : null}
              {enabled ? (
                <button
                  type="button"
                  onClick={() => setDisableOpen(true)}
                  className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                >
                  {copy.disable}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startSetup()}
                  disabled={busy}
                  className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                >
                  {copy.enable}
                </button>
              )}
            </div>
          </ProfileSettingsRow>
        )}
        {enabled ? (
          <ProfileSettingsRow
            label={copy.recoveryCodes}
            tip={copy.recoveryCodesLeft(snapshot.unusedRecoveryCodes)}
          >
            <button
              type="button"
              onClick={() => {
                setRegenerateCode("");
                setRegenerateOpen(true);
              }}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {copy.regenerate}
            </button>
          </ProfileSettingsRow>
        ) : null}
      </ProfileSettingsGroup>

      <BudgetSheet
        open={setupOpen}
        onOpenChange={(open) => {
          if (!open && recoveryCodes) return;
          if (!open) setSessionRefreshFailed(false);
          setSetupOpen(open);
        }}
      >
        <BudgetSheetHeader
          title={recoveryCodes ? copy.recoveryTitle : copy.sheetTitle}
        />
        <BudgetSheetBody>
          {recoveryCodes ? (
            <div className="space-y-3">
              <p className="captain-type-meta text-muted-foreground">
                {copy.recoveryHint}
              </p>
              {sessionRefreshFailed ? (
                <p className="captain-type-meta text-muted-foreground">
                  {copy.sessionRefreshHint}
                </p>
              ) : null}
              <ul className="font-mono text-sm leading-7">
                {recoveryCodes.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="captain-type-meta text-muted-foreground">
                {copy.enableDesc}
              </p>
              {otpauthUri ? (
                <div className="flex justify-center rounded-md bg-white p-3">
                  <QRCode value={otpauthUri} size={180} />
                </div>
              ) : null}
              {manualSecret ? (
                <p className="captain-type-meta break-all text-muted-foreground">
                  {copy.sheetManual}: {manualSecret}
                </p>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="two-factor-setup-code">{copy.sheetCode}</Label>
                <Input
                  id="two-factor-setup-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={setupCode}
                  onChange={(e) => setSetupCode(e.target.value)}
                  className="captain-input h-11 captain-touch"
                  maxLength={6}
                />
              </div>
            </div>
          )}
        </BudgetSheetBody>
        <BudgetSheetFooter>
          {recoveryCodes ? (
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className="captain-button-outline captain-touch"
                onClick={() => downloadRecovery(recoveryCodes)}
              >
                {copy.recoveryDownload}
              </Button>
              <Button
                type="button"
                variant="gold"
                className="captain-button-gold captain-touch"
                onClick={() => {
                  setSetupOpen(false);
                  setOtpauthUri(null);
                  setRecoveryCodes(null);
                  if (sessionRefreshFailed) {
                    void signOutCaptain();
                  }
                }}
              >
                {copy.recoverySaved}
              </Button>
            </CaptainDecisionRow>
          ) : (
            <Button
              type="button"
              variant="gold"
              className="captain-button-gold captain-touch"
              disabled={busy || setupCode.trim().length !== 6}
              onClick={() => void confirmSetup()}
            >
              {busy ? copy.sheetConfirming : copy.sheetConfirm}
            </Button>
          )}
        </BudgetSheetFooter>
      </BudgetSheet>

      <CaptainConfirmDialog
        open={disableOpen}
        onOpenChange={setDisableOpen}
        title={copy.disableTitle}
        description={
          <div className="space-y-3">
            <p>{copy.disableDesc}</p>
            <div className="space-y-2">
              <Label htmlFor="two-factor-disable-code">
                {copy.disableCode}
              </Label>
              <Input
                id="two-factor-disable-code"
                inputMode={disableRecovery ? "text" : "numeric"}
                autoComplete={disableRecovery ? "off" : "one-time-code"}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                className="captain-input h-11 captain-touch"
                maxLength={disableRecovery ? 40 : 6}
              />
              <button
                type="button"
                className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => {
                  setDisableRecovery((value) => !value);
                  setDisableCode("");
                }}
              >
                {disableRecovery ? copy.useTotp : copy.useRecovery}
              </button>
            </div>
          </div>
        }
        confirmLabel={copy.disable}
        loading={busy}
        confirmDisabled={
          disableRecovery
            ? disableCode.trim().length < 8
            : disableCode.trim().length !== 6
        }
        onConfirm={() => void confirmDisable()}
      />

      <CaptainConfirmDialog
        open={regenerateOpen}
        onOpenChange={setRegenerateOpen}
        title={copy.regenerate}
        description={
          <div className="space-y-3">
            <p>{copy.recoveryHint}</p>
            <div className="space-y-2">
              <Label htmlFor="two-factor-regenerate-code">
                {copy.totpStepUp}
              </Label>
              <Input
                id="two-factor-regenerate-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={regenerateCode}
                onChange={(e) => setRegenerateCode(e.target.value)}
                className="captain-input h-11 captain-touch"
                maxLength={6}
              />
            </div>
          </div>
        }
        confirmLabel={copy.regenerate}
        loading={busy}
        confirmDisabled={regenerateCode.trim().length !== 6}
        onConfirm={() => void confirmRegenerate()}
      />
    </>
  );
}

"use client";

import Link from "next/link";
import QRCode from "react-qr-code";
import { OpsAuthScreen } from "@/components/ops/ops-auth-screen";
import {
  OpsConfirmSheet,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsDocsLink } from "@/components/ops/ops-page-docs-links";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { useStaffMfaFlow } from "@/hooks/use-staff-mfa-flow";
import {
  OPS_AUTH_CARD_CLASS,
  OPS_AUTH_CARD_CONTENT_CLASS,
  OPS_AUTH_CARD_HEADER_CLASS,
  OPS_AUTH_DESCRIPTION_CLASS,
  OPS_AUTH_DESTRUCTIVE_OUTLINE_CLASS,
  OPS_AUTH_DETAILS_CLASS,
  OPS_AUTH_EXIT_LINK_CLASS,
  OPS_AUTH_FIELD_CLASS,
  OPS_AUTH_INPUT_CLASS,
  OPS_AUTH_LABEL_CLASS,
  OPS_AUTH_OTP_INPUT_CLASS,
  OPS_AUTH_OUTLINE_CLASS,
  OPS_AUTH_PRIMARY_CLASS,
  OPS_AUTH_SUMMARY_CLASS,
  OPS_AUTH_TEXT_LINK_CLASS,
  OPS_AUTH_TITLE_CLASS,
} from "@/lib/ops/ops-auth-ui-shared";
import { OPS_INLINE_DOC_REFS } from "@/lib/ops/ops-docs-shared";
import { formatRecoveryCode } from "@/lib/ops/staff-mfa-recovery-shared";
import { normalizeStaffMfaTotpInput } from "@/lib/ops/staff-mfa-ui-shared";
import { cn } from "@/lib/utils";

export function StaffMfaMainScreen({
  flow,
}: {
  flow: ReturnType<typeof useStaffMfaFlow>;
}) {
  const {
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
    disableConfirmOpen,
    setDisableConfirmOpen,
    continuingToOps,
    showManualSecret,
    setShowManualSecret,
    mfaActionBusy,
    manualSecret,
    description,
    showTotpForm,
    isLoading,
    isError,
    statusError,
    refetch,
    setupMutation,
    verifyMutation,
    recoveryMutation,
    regenerateMutation,
    disableMutation,
  } = flow;

  return (
    <OpsAuthScreen>
      <Card className={OPS_AUTH_CARD_CLASS}>
        <CardHeader className={OPS_AUTH_CARD_HEADER_CLASS}>
          <h1 className={OPS_AUTH_TITLE_CLASS}>Staff MFA</h1>
          <CardDescription className={OPS_AUTH_DESCRIPTION_CLASS}>
            {description}
          </CardDescription>
          <OpsDocsLink refs={OPS_INLINE_DOC_REFS.staffMfa} />
        </CardHeader>
        <CardContent className={OPS_AUTH_CARD_CONTENT_CLASS}>
          {isLoading ? (
            <div className="space-y-3" role="status" aria-live="polite">
              <span className="sr-only">Loading</span>
              <Skeleton className="h-4 w-2/5 bg-[var(--ops-hover)]" />
              <Skeleton className="h-11 w-full bg-[var(--ops-hover)]" />
              <Skeleton className="h-11 w-full bg-[var(--ops-hover)]" />
            </div>
          ) : null}

          {!isLoading && isError ? (
            <div className="space-y-3" role="alert">
              <p className="text-sm leading-snug text-[var(--ops-muted)]">
                {statusError instanceof Error
                  ? statusError.message
                  : "Could not load MFA status"}
              </p>
              <Button
                type="button"
                variant="outline"
                className={OPS_AUTH_OUTLINE_CLASS}
                onClick={() => void refetch()}
              >
                Try again
              </Button>
            </div>
          ) : null}

          {!isLoading && !isError && needsSetup && !otpauthUri ? (
            <div className="space-y-3">
              <p className="captain-type-meta leading-relaxed text-[var(--ops-muted)]">
                Works with 1Password, Google Authenticator, Authy, and similar
                apps
              </p>
              <Button
                type="button"
                className={OPS_AUTH_PRIMARY_CLASS}
                disabled={mfaActionBusy}
                onClick={() => setupMutation.mutate()}
              >
                {setupMutation.isPending
                  ? "Starting…"
                  : status === "pending"
                    ? "Show setup QR again"
                    : "Set up MFA"}
              </Button>
            </div>
          ) : null}

          {showQr && otpauthUri ? (
            <div className="space-y-3">
              <p className={cn(OPS_AUTH_LABEL_CLASS, "text-center")}>
                Scan with your authenticator app
              </p>
              <div className="flex justify-center rounded-lg border border-[var(--ops-border)] bg-white p-4">
                <QRCode value={otpauthUri} size={180} />
              </div>
              {manualSecret ? (
                <div className="space-y-2 text-center">
                  <button
                    type="button"
                    className={OPS_AUTH_TEXT_LINK_CLASS}
                    onClick={() => setShowManualSecret((v) => !v)}
                  >
                    {showManualSecret
                      ? "Hide manual entry key"
                      : "Can’t scan? Enter key manually"}
                  </button>
                  {showManualSecret ? (
                    <div className="space-y-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)] p-3">
                      <p className="select-all break-all font-mono text-xs leading-relaxed tracking-wide text-[var(--ops-fg)] sm:text-sm">
                        {manualSecret}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className={OPS_AUTH_OUTLINE_CLASS}
                        onClick={() =>
                          void copyOpsText(manualSecret, "Secret key copied")
                        }
                      >
                        Copy secret key
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {!isLoading && !isError && useRecovery ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (recoveryReady && !mfaActionBusy) {
                  recoveryMutation.mutate(recoveryCode);
                }
              }}
            >
              <div className={OPS_AUTH_FIELD_CLASS}>
                <label className={OPS_AUTH_LABEL_CLASS} htmlFor="recovery-code">
                  Recovery code
                </label>
                <Input
                  id="recovery-code"
                  value={recoveryCode}
                  onChange={(e) =>
                    setRecoveryCode(formatRecoveryCode(e.target.value))
                  }
                  placeholder="xxxx-xxxx"
                  autoComplete="off"
                  autoFocus
                  spellCheck={false}
                  className={cn(
                    OPS_AUTH_INPUT_CLASS,
                    "font-mono tracking-wide",
                  )}
                />
              </div>
              <Button
                type="submit"
                className={OPS_AUTH_PRIMARY_CLASS}
                disabled={!recoveryReady || mfaActionBusy}
              >
                {recoveryMutation.isPending ? "Checking…" : "Use recovery code"}
              </Button>
              <p className="text-center">
                <button
                  type="button"
                  className={OPS_AUTH_TEXT_LINK_CLASS}
                  disabled={mfaActionBusy}
                  onClick={() => {
                    setUseRecovery(false);
                    setRecoveryCode("");
                  }}
                >
                  Back to authenticator code
                </button>
              </p>
            </form>
          ) : null}

          {showTotpForm ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (codeReady && !mfaActionBusy) {
                  verifyMutation.mutate({ totpCode: code });
                }
              }}
            >
              <div className={OPS_AUTH_FIELD_CLASS}>
                <label className={OPS_AUTH_LABEL_CLASS} htmlFor="mfa-code">
                  6-digit code
                </label>
                <Input
                  id="mfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => {
                    if (verifyMutation.isError) {
                      verifyMutation.reset();
                    }
                    setCode(normalizeStaffMfaTotpInput(e.target.value));
                  }}
                  placeholder="000000"
                  autoFocus
                  spellCheck={false}
                  aria-invalid={verifyMutation.isError || undefined}
                  className={OPS_AUTH_OTP_INPUT_CLASS}
                />
              </div>

              <Button
                type="submit"
                className={OPS_AUTH_PRIMARY_CLASS}
                disabled={!codeReady || mfaActionBusy}
              >
                {continuingToOps
                  ? "Continuing…"
                  : verifyMutation.isPending
                    ? "Verifying…"
                    : needsSetup
                      ? "Verify and enable"
                      : "Verify and continue"}
              </Button>

              {status === "enabled" ? (
                <p className="text-center">
                  <button
                    type="button"
                    className={OPS_AUTH_TEXT_LINK_CLASS}
                    disabled={mfaActionBusy}
                    onClick={() => {
                      setUseRecovery(true);
                      setCode("");
                      if (verifyMutation.isError) {
                        verifyMutation.reset();
                      }
                    }}
                  >
                    Use a recovery code instead
                  </button>
                </p>
              ) : null}
            </form>
          ) : null}

          {!isLoading &&
          !isError &&
          status === "enabled" &&
          !useRecovery &&
          !needsSetup ? (
            <details className={OPS_AUTH_DETAILS_CLASS}>
              <summary className={OPS_AUTH_SUMMARY_CLASS}>Manage MFA</summary>
              <div className="ops-auth-details-body">
                <p className="captain-type-meta text-[var(--ops-muted)]">
                  Enter the 6-digit code above first
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className={OPS_AUTH_OUTLINE_CLASS}
                  disabled={!codeReady || mfaActionBusy}
                  onClick={() => regenerateMutation.mutate(code)}
                >
                  {regenerateMutation.isPending
                    ? "Generating…"
                    : "Regenerate recovery codes"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={OPS_AUTH_DESTRUCTIVE_OUTLINE_CLASS}
                  disabled={!codeReady || mfaActionBusy}
                  onClick={() => setDisableConfirmOpen(true)}
                >
                  Disable MFA
                </Button>
              </div>
            </details>
          ) : null}

          <OpsConfirmSheet
            open={disableConfirmOpen}
            onOpenChange={setDisableConfirmOpen}
            title="Disable MFA"
            description="You will need to scan a new authenticator QR and save fresh recovery codes before accessing ops again."
            confirmLabel="Disable MFA"
            confirmVariant="destructive"
            confirmDisabled={!codeReady || mfaActionBusy}
            busy={disableMutation.isPending}
            onConfirm={() => {
              disableMutation.mutate(code, {
                onSuccess: () => setDisableConfirmOpen(false),
              });
            }}
            summary={
              <OpsSheetSummary>
                <OpsSheetMetaList>
                  <OpsSheetMetaItem label="Requirement">
                    Enter your 6-digit code in the MFA form on this page before
                    confirming.
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="After disable">
                    Full MFA setup is required on your next ops session.
                  </OpsSheetMetaItem>
                </OpsSheetMetaList>
              </OpsSheetSummary>
            }
          />

          <p className="pt-1 text-center">
            <Link href="/bridge" className={OPS_AUTH_EXIT_LINK_CLASS}>
              Exit to Bridge
            </Link>
          </p>
        </CardContent>
      </Card>
    </OpsAuthScreen>
  );
}

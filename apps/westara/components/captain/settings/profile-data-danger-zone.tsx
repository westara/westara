"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import {
  CLEAR_BUDGET_CONFIRM_PHRASE,
  CLEAR_PORTFOLIO_CONFIRM_PHRASE,
  DELETE_ACCOUNT_CONFIRM_PHRASE,
} from "@/lib/captain/profile/data-danger-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { HouseholdOverview } from "@/lib/household/household-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type DangerAction = "budget" | "portfolio" | "account" | null;

/** Equal-width danger CTAs so the right column stays a clean stack. */
const DANGER_ACTION_CLASS =
  "profile-settings-action captain-touch h-9 shrink-0";

/**
 * A field, not a third pill. Night inputs otherwise use the same fill as
 * the outline actions under them.
 */
const DANGER_FIELD_CLASS =
  "captain-input captain-touch h-11 min-h-11 rounded-md bg-transparent px-3 text-base shadow-none sm:h-10 sm:min-h-10 sm:text-sm dark:bg-transparent";

const DANGER_PHRASE_CLASS = `${DANGER_FIELD_CLASS} font-mono tracking-wide`;

type ProfileDataDangerZoneProps = {
  email: string;
  hasPassword: boolean;
  twoFactorEnabled?: boolean;
};

/**
 * Profile danger zone: clear budget, clear portfolio, delete full account.
 * Export is only under “Your data”; confirms whisper to download there first.
 * Data wipes hidden for invited members (owner data scope).
 */
export function ProfileDataDangerZone({
  email,
  hasPassword,
  twoFactorEnabled = false,
}: ProfileDataDangerZoneProps) {
  const copy = useProfileCopy();
  const d = copy.danger;
  const router = useRouter();
  const { toastCaptainError } = useCaptainErrorToast();

  const [canClearData, setCanClearData] = useState(true);
  const [action, setAction] = useState<DangerAction>(null);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/settings/household");
        if (!res.ok) return;
        const data = (await res.json()) as { overview?: HouseholdOverview };
        const role = data.overview?.actorRole;
        if (!cancelled && role && role !== "owner") {
          setCanClearData(false);
        }
      } catch {
        // Keep clears visible; server still enforces ownership.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openAction(next: DangerAction) {
    setConfirmPhrase("");
    setConfirmEmail("");
    setCurrentPassword("");
    setTotpCode("");
    setAction(next);
  }

  async function confirmAction() {
    if (!action) return;

    await withBusy(setBusy, async () => {
      try {
        if (action === "budget") {
          await captainFetchJson("/api/settings/data/clear-budget", {
            method: "POST",
            body: JSON.stringify({ confirmPhrase }),
          });
          toast.success(d.toasts.budgetCleared);
          router.refresh();
        } else if (action === "portfolio") {
          await captainFetchJson("/api/settings/data/clear-portfolio", {
            method: "POST",
            body: JSON.stringify({ confirmPhrase }),
          });
          toast.success(d.toasts.portfolioCleared);
          router.refresh();
        } else {
          await captainFetchJson<{ redirectTo?: string }>(
            "/api/settings/account",
            {
              method: "DELETE",
              body: JSON.stringify({
                confirmEmail,
                confirmPhrase,
                ...(hasPassword ? { currentPassword } : {}),
                ...(twoFactorEnabled && totpCode.trim()
                  ? { totpCode: totpCode.trim() }
                  : {}),
              }),
            },
          );
          toast.success(d.toasts.accountDeleted);
          setAction(null);
          await signOutCaptain();
          return;
        }
        setAction(null);
      } catch (err) {
        const fallback =
          action === "budget"
            ? d.errors.clearBudget
            : action === "portfolio"
              ? d.errors.clearPortfolio
              : d.errors.deleteAccount;
        toastCaptainError(fallback, err);
      }
    });
  }

  const dialogTitle =
    action === "budget"
      ? d.confirm.budgetTitle
      : action === "portfolio"
        ? d.confirm.portfolioTitle
        : action === "account"
          ? d.confirm.accountTitle
          : "";

  const dialogDesc =
    action === "budget"
      ? d.confirm.budgetDesc
      : action === "portfolio"
        ? d.confirm.portfolioDesc
        : action === "account"
          ? d.confirm.accountDesc
          : "";

  const expectedPhrase =
    action === "budget"
      ? CLEAR_BUDGET_CONFIRM_PHRASE
      : action === "portfolio"
        ? CLEAR_PORTFOLIO_CONFIRM_PHRASE
        : action === "account"
          ? DELETE_ACCOUNT_CONFIRM_PHRASE
          : "";

  const phraseOk = confirmPhrase.trim() === expectedPhrase;
  const emailOk =
    action !== "account" ||
    confirmEmail.trim().toLowerCase() === email.trim().toLowerCase();
  const passwordOk =
    action !== "account" || !hasPassword || currentPassword.trim().length > 0;
  const totpOk =
    action !== "account" || !twoFactorEnabled || totpCode.trim().length === 6;
  const canConfirm = phraseOk && emailOk && passwordOk && totpOk && !busy;

  const confirmLabel =
    action === "budget"
      ? d.clearBudget
      : action === "portfolio"
        ? d.clearPortfolio
        : d.deleteAccount;

  return (
    <>
      <ProfileSettingsGroup
        id="profile-data-danger"
        title={d.title}
        hint={d.hint}
        hintAria={d.hintAria}
      >
        {canClearData ? (
          <>
            <ProfileSettingsRow
              label={d.clearBudgetTitle}
              description={d.clearBudgetDesc}
              tone="danger"
            >
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className={DANGER_ACTION_CLASS}
                onClick={() => openAction("budget")}
              >
                {d.clearBudget}
              </Button>
            </ProfileSettingsRow>

            <ProfileSettingsRow
              label={d.clearPortfolioTitle}
              description={d.clearPortfolioDesc}
              tone="danger"
            >
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className={DANGER_ACTION_CLASS}
                onClick={() => openAction("portfolio")}
              >
                {d.clearPortfolio}
              </Button>
            </ProfileSettingsRow>
          </>
        ) : (
          <div className="px-4 py-3.5 captain-type-meta text-muted-foreground">
            {d.invitedClearHint}
          </div>
        )}

        <ProfileSettingsRow
          label={d.deleteAccountTitle}
          description={d.deleteAccountDesc}
          tone="danger"
        >
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className={DANGER_ACTION_CLASS}
            onClick={() => openAction("account")}
          >
            {d.deleteAccount}
          </Button>
        </ProfileSettingsRow>
      </ProfileSettingsGroup>

      <AlertDialog
        open={action != null}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null);
        }}
      >
        <AlertDialogContent size="lg">
          <AlertDialogHeader className="place-items-start text-left">
            <AlertDialogTitle>{dialogTitle}</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2 text-left text-pretty">
              <span className="block">{dialogDesc}</span>
              <span className="block text-muted-foreground">
                {d.confirm.exportHint}
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3">
            {action === "account" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="profile-danger-confirm-email">
                    {d.confirm.emailLabel}
                  </Label>
                  <Input
                    id="profile-danger-confirm-email"
                    type="email"
                    autoComplete="email"
                    value={confirmEmail}
                    onChange={(e) => setConfirmEmail(e.target.value)}
                    placeholder={email}
                    aria-label={d.confirm.emailAria}
                    disabled={busy}
                    className={DANGER_FIELD_CLASS}
                  />
                </div>
                {hasPassword ? (
                  <div className="space-y-2">
                    <Label htmlFor="profile-danger-confirm-password">
                      {d.confirm.passwordLabel}
                    </Label>
                    <Input
                      id="profile-danger-confirm-password"
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      aria-label={d.confirm.passwordAria}
                      disabled={busy}
                      className={DANGER_FIELD_CLASS}
                    />
                  </div>
                ) : null}
                {twoFactorEnabled ? (
                  <div className="space-y-2">
                    <Label htmlFor="profile-danger-confirm-totp">
                      {copy.twoFactor.totpStepUp}
                    </Label>
                    <Input
                      id="profile-danger-confirm-totp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      aria-label={copy.twoFactor.totpStepUp}
                      disabled={busy}
                      maxLength={6}
                      className={DANGER_PHRASE_CLASS}
                    />
                  </div>
                ) : null}
              </>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="profile-danger-confirm-phrase">
                {d.confirm.phraseLabel(expectedPhrase)}
              </Label>
              <Input
                id="profile-danger-confirm-phrase"
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder={expectedPhrase}
                aria-label={d.confirm.phraseAria(expectedPhrase)}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                disabled={busy}
                className={DANGER_PHRASE_CLASS}
              />
            </div>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy} className="captain-touch">
              {copy.common.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="captain-touch"
              disabled={!canConfirm}
              onClick={(event) => {
                event.preventDefault();
                void confirmAction();
              }}
            >
              {busy ? d.working : confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

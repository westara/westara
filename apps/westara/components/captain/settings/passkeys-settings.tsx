"use client";

import { ChevronDown, Fingerprint, KeyRound, Plus } from "lucide-react";
import { useSession } from "next-auth/react";
import { type FormEvent, useRef, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import {
  SecurityAction,
  SecurityActionRow,
  SecurityRow,
} from "@/components/captain/settings/security-row";
import { SignInAgainDialog } from "@/components/captain/settings/sign-in-again-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLocationHash } from "@/hooks/use-location-hash";
import { usePasskeysSupported } from "@/hooks/use-passkeys-supported";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  addPasskey,
  type PasskeyProof,
  type UnusedPasskeyChallenge,
} from "@/lib/auth/passkey-client";
import { settlePasskeyOnDevice } from "@/lib/auth/passkey-device-shared";
import {
  PASSKEY_NAME_MAX_LENGTH,
  type PasskeyListItem,
  type PasskeySettingsSnapshot,
} from "@/lib/auth/passkey-shared";
import { isCaptainTwoFactorRecoveryCodeReady } from "@/lib/auth/two-factor-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const LINK_CLASS =
  "profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline";
const LIST_ID = "passkey-list";
const ADD_FORM_ID = "passkey-add-form";
const EDIT_FORM_ID = "passkey-edit-form";

function formatDay(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, { dateStyle: "medium" });
}

function failureCode(error: unknown): string {
  return error instanceof CaptainFetchError ? (error.code ?? "") : "";
}

/** Authenticator or recovery code, when two-factor is on. */
function CodeField({
  id,
  code,
  recovery,
  error,
  onChange,
}: {
  id: string;
  code: string;
  recovery: boolean;
  error: string | null;
  onChange: (code: string, recovery: boolean) => void;
}) {
  const copy = useProfileCopy().twoFactor;
  return (
    <div className="space-y-2 text-left">
      <Label htmlFor={id}>
        {recovery ? copy.recoveryCodes : copy.totpStepUp}
      </Label>
      <Input
        id={id}
        inputMode={recovery ? "text" : "numeric"}
        autoComplete={recovery ? "off" : "one-time-code"}
        value={code}
        onChange={(event) => onChange(event.target.value, recovery)}
        className="captain-input h-11 captain-touch"
        maxLength={recovery ? 40 : 6}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="captain-type-meta text-destructive"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className={LINK_CLASS}
        onClick={() => onChange("", !recovery)}
      >
        {recovery ? copy.useTotp : copy.useRecovery}
      </button>
    </div>
  );
}

/** The day the newest of them was used, or null. */
function lastUsedAt(passkeys: PasskeyListItem[]): string | null {
  return passkeys.reduce<string | null>(
    (latest, { lastUsedAt: at }) =>
      at && (!latest || Date.parse(at) > Date.parse(latest)) ? at : latest,
    null,
  );
}

/** One row among the ways to sign in. It opens to the saved passkeys. */
function PasskeyRows({
  snapshot: { passkeys, available, paused },
  supported,
  open,
  onToggle,
  onEdit,
  onAdd,
}: {
  snapshot: PasskeySettingsSnapshot;
  supported: ReturnType<typeof usePasskeysSupported>;
  open: boolean;
  onToggle: () => void;
  onEdit: (passkey: PasskeyListItem) => void;
  onAdd: () => void;
}) {
  const profileCopy = useProfileCopy();
  const copy = profileCopy.passkeys;
  const formatLocale = useFormatLocale();
  const used = (at: string | null) =>
    at
      ? formatMessage(copy.lastUsed, { when: formatDay(at, formatLocale) })
      : copy.neverUsed;
  const saved = passkeys.length > 0;
  const canAdd = available && supported !== false;
  const blocked = paused
    ? copy.paused
    : available && supported === false
      ? copy.unsupported
      : null;

  return (
    // The passkey mails and the offer on Home link here.
    <div
      id="passkeys"
      className="profile-settings-group divide-y divide-border/45"
    >
      <SecurityRow
        icon={<KeyRound />}
        title={copy.title}
        tip={copy.hint}
        tipAria={copy.hintAria}
        detail={
          blocked ??
          (saved
            ? `${copy.count(passkeys.length)} · ${used(lastUsedAt(passkeys))}`
            : copy.none)
        }
        long
        action={
          saved ? (
            <SecurityAction
              aria-expanded={open}
              aria-controls={LIST_ID}
              aria-label={`${open ? copy.close : copy.manage}: ${copy.title}`}
              onClick={onToggle}
            >
              {open ? copy.close : copy.manage}
              <ChevronDown
                className={cn(
                  "transition-transform motion-reduce:transition-none",
                  open && "rotate-180",
                )}
                aria-hidden
              />
            </SecurityAction>
          ) : canAdd ? (
            <SecurityAction
              aria-label={`${profileCopy.connectedAccounts.connect}: ${copy.title}`}
              disabled={supported == null}
              onClick={onAdd}
              data-testid="passkey-add"
            >
              {profileCopy.connectedAccounts.connect}
            </SecurityAction>
          ) : null
        }
      />
      {saved && open ? (
        <div id={LIST_ID} className="divide-y divide-border/45">
          {passkeys.map((passkey) => (
            <SecurityRow
              key={passkey.id}
              nested
              long
              icon={<Fingerprint />}
              title={passkey.name}
              detail={[
                formatMessage(copy.addedAt, {
                  when: formatDay(passkey.createdAt, formatLocale),
                }),
                used(passkey.lastUsedAt),
              ].join(" · ")}
              action={
                <SecurityAction
                  aria-label={`${copy.edit}: ${passkey.name}`}
                  onClick={() => onEdit(passkey)}
                >
                  {copy.edit}
                </SecurityAction>
              }
            />
          ))}
          {canAdd ? (
            <SecurityActionRow nested>
              <SecurityAction
                disabled={supported == null}
                onClick={onAdd}
                data-testid="passkey-add"
              >
                <Plus aria-hidden />
                {copy.add}
              </SecurityAction>
            </SecurityActionRow>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Face, fingerprint or device PIN instead of an email or a password. */
export function PasskeysSettings({
  initial,
  onChange,
}: {
  initial: PasskeySettingsSnapshot;
  /** After a passkey was added, renamed or removed here. */
  onChange?: (snapshot: PasskeySettingsSnapshot) => void;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const profileCopy = useProfileCopy();
  const copy = profileCopy.passkeys;
  const supported = usePasskeysSupported();

  const [snapshot, setSnapshot] = useState(initial);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<PasskeyListItem | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  /** What goes on once the person has shown that it is them. */
  const [waiting, setWaiting] = useState<{ next: () => void } | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [busy, setBusy] = useState(false);
  const unusedChallenge = useRef<UnusedPasskeyChallenge>(undefined);
  const [open, setOpen] = useState(false);
  // A mail or the offer on Home sent the person to their passkeys.
  const linkedHere = useLocationHash() === "#passkeys";
  const [linkSeen, setLinkSeen] = useState(false);
  if (linkedHere !== linkSeen) {
    setLinkSeen(linkedHere);
    if (linkedHere) setOpen(true);
  }

  const { passkeys, available, twoFactorEnabled } = snapshot;
  if (!available && passkeys.length === 0) return null;

  const codeReady =
    !twoFactorEnabled ||
    (recovery
      ? isCaptainTwoFactorRecoveryCodeReady(code)
      : /^\d{6}$/.test(code.trim()));
  const renamed = Boolean(name.trim()) && name.trim() !== editing?.name.trim();
  const proof: PasskeyProof = twoFactorEnabled
    ? { totpCode: code.trim(), recovery }
    : {};

  function changeCode(nextCode: string, nextRecovery: boolean) {
    setCode(nextCode);
    setRecovery(nextRecovery);
    setCodeError(null);
  }

  async function refresh() {
    try {
      const next = await captainFetchJson<PasskeySettingsSnapshot>(
        "/api/settings/passkeys",
      );
      setSnapshot(next);
      onChange?.(next);
    } catch {
      // The change itself worked. The next visit loads the list again.
    }
  }

  /**
   * The server decides. It may say no although the page still looked fresh:
   * `again` sends the same change once more after "Is it you?".
   */
  function explain(failure: string, fallback: string, again?: () => void) {
    if (failure === "RECENT_SIGN_IN_REQUIRED" && again) {
      setAddOpen(false);
      setDeleteOpen(false);
      setEditing(null);
      setWaiting({ next: again });
      return;
    }
    if (failure === "TWO_FACTOR_REQUIRED") {
      // Turned on after this list was loaded: show the field for the code.
      setSnapshot((current) => ({ ...current, twoFactorEnabled: true }));
      return;
    }
    if (failure === "INVALID_TWO_FACTOR") {
      setCodeError(copy.toasts.wrongCode);
      return;
    }
    const known: Record<string, string> = {
      PASSKEY_EXISTS: copy.toasts.exists,
      PASSKEY_LIMIT: copy.toasts.limit,
      RATE_LIMITED: copy.toasts.rateLimited,
    };
    toast.error(known[failure] ?? fallback);
  }

  function openAdd() {
    if (snapshot.recentSignIn) startAdd();
    else setWaiting({ next: startAdd });
  }

  function startAdd() {
    setName("");
    changeCode("", false);
    unusedChallenge.current = undefined;
    setCancelled(false);
    setAddOpen(true);
  }

  function openEdit(passkey: PasskeyListItem) {
    setName(passkey.name);
    setEditing(passkey);
  }

  function openDelete() {
    if (snapshot.recentSignIn) {
      startDelete();
      return;
    }
    setEditing(null);
    setWaiting({ next: startDelete });
  }

  function startDelete() {
    setEditing(editing);
    changeCode("", false);
    setDeleteOpen(true);
  }

  async function add(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !codeReady) return;
    setCancelled(false);
    await withBusy(setBusy, async () => {
      const result = await addPasskey({
        name,
        proof,
        unused: unusedChallenge.current,
      });
      unusedChallenge.current = result.unused;
      if (result.kind === "cancelled") {
        setCancelled(true);
        return;
      }
      // This device has one now, so Home does not ask for another.
      const here = result.kind === "added" || result.code === "PASSKEY_EXISTS";
      if (here && userId) settlePasskeyOnDevice(userId);
      if (result.kind === "failed") {
        explain(result.code, copy.toasts.addFailed, () => {
          setAddOpen(true);
          void add();
        });
        if (result.code === "PASSKEY_UNAVAILABLE") {
          // Turned off while this page was open.
          setAddOpen(false);
          await refresh();
        }
        return;
      }
      setAddOpen(false);
      setOpen(true);
      toast.success(copy.toasts.added);
      await refresh();
    });
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (!editing || busy || !renamed) return;
    await withBusy(setBusy, async () => {
      try {
        await captainFetchJson(`/api/settings/passkeys/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name: name.trim() }),
        });
      } catch (error) {
        explain(failureCode(error), copy.toasts.saveFailed);
        return;
      }
      setEditing(null);
      toast.success(copy.toasts.saved);
      await refresh();
    });
  }

  async function remove() {
    if (!editing || busy || !codeReady) return;
    await withBusy(setBusy, async () => {
      try {
        await captainFetchJson(`/api/settings/passkeys/${editing.id}`, {
          method: "DELETE",
          body: JSON.stringify(proof),
        });
      } catch (error) {
        explain(failureCode(error), copy.toasts.deleteFailed, () => {
          setEditing(editing);
          setDeleteOpen(true);
          void remove();
        });
        return;
      }
      setDeleteOpen(false);
      setEditing(null);
      toast.success(copy.toasts.deleted);
      await refresh();
    });
  }

  const nameField = (id: string, label: string) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={copy.namePlaceholder}
        autoComplete="off"
        maxLength={PASSKEY_NAME_MAX_LENGTH}
        className="captain-input h-11 captain-touch"
      />
    </div>
  );

  return (
    <>
      <PasskeyRows
        snapshot={snapshot}
        supported={supported}
        open={open}
        onToggle={() => setOpen(!open)}
        onEdit={openEdit}
        onAdd={openAdd}
      />

      <BudgetSheet open={addOpen} onOpenChange={setAddOpen} dismiss="drag" fit>
        <BudgetSheetHeader title={copy.addTitle} subtitle={copy.addDesc} />
        <BudgetSheetBody className="flex-none">
          <form
            id={ADD_FORM_ID}
            className="space-y-5"
            onSubmit={(event) => void add(event)}
          >
            {nameField("passkey-new-name", copy.nameOptional)}
            {twoFactorEnabled ? (
              <CodeField
                id="passkey-add-code"
                code={code}
                recovery={recovery}
                error={codeError}
                onChange={changeCode}
              />
            ) : null}
            {cancelled ? (
              <p role="status" className="captain-type-meta">
                {copy.cancelled}
              </p>
            ) : null}
          </form>
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <BudgetSheetFooterSplit
            formId={ADD_FORM_ID}
            cancelLabel={profileCopy.common.cancel}
            onCancel={() => setAddOpen(false)}
            submitLabel={copy.add}
            saving={busy}
            submitDisabled={!codeReady}
          />
        </BudgetSheetFooter>
      </BudgetSheet>

      <BudgetSheet
        open={editing != null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        dismiss="drag"
        disablePointerDismissal={deleteOpen}
        fit
      >
        <BudgetSheetHeader title={copy.editTitle} />
        <BudgetSheetBody className="flex-none">
          <form id={EDIT_FORM_ID} onSubmit={(event) => void rename(event)}>
            {nameField("passkey-name", copy.name)}
          </form>
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <CaptainDeleteButton disabled={busy} onClick={openDelete}>
            {copy.delete}
          </CaptainDeleteButton>
          <BudgetSheetFooterSplit
            formId={EDIT_FORM_ID}
            cancelLabel={profileCopy.common.cancel}
            onCancel={() => setEditing(null)}
            submitLabel={copy.save}
            saving={busy}
            submitDisabled={!renamed}
          />
        </BudgetSheetFooter>
      </BudgetSheet>

      <CaptainConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={copy.deleteTitle}
        description={
          twoFactorEnabled ? (
            <div className="space-y-3">
              <p>{copy.deleteDesc}</p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void remove();
                }}
              >
                <CodeField
                  id="passkey-delete-code"
                  code={code}
                  recovery={recovery}
                  error={codeError}
                  onChange={changeCode}
                />
              </form>
            </div>
          ) : (
            copy.deleteDesc
          )
        }
        confirmLabel={copy.deleteConfirm}
        variant="destructive"
        loading={busy}
        confirmDisabled={!codeReady}
        onConfirm={remove}
      />

      <SignInAgainDialog
        open={waiting !== null}
        onOpenChange={(next) => {
          if (!next) setWaiting(null);
        }}
        canConfirm={snapshot.canConfirm}
        onConfirmed={() => waiting?.next()}
      />
    </>
  );
}

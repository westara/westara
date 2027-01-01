"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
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
import { toast } from "@/lib/captain/toast/captain-toast";
import { patchOpsAuthFlags } from "@/lib/ops/ops-auth-flags-client";
import {
  buildOpsAuthGateRows,
  type OpsAuthGateId,
} from "@/lib/ops/ops-auth-ops-shared";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import type { OpsCockpitAuthControls } from "@/lib/ops/ops-cockpit-shared";
import { OPS_PLATFORM_RUNTIME_QUERY_KEY } from "@/lib/ops/platform-runtime-settings-query-shared";
import { cn } from "@/lib/utils";

type PendingAction =
  | "kill-challenge"
  | "open-registration"
  | "enable-google"
  | "enable-apple"
  | "kill-passkeys"
  | "disable-calm-onboarding";

const PENDING_COPY: Record<
  PendingAction,
  { title: string; description: string; confirm: string; destructive: boolean }
> = {
  "kill-challenge": {
    title: "Skip bot check",
    description:
      "Login, magic link, and register will not require Turnstile. Turn Challenge back on from this card when the incident is over.",
    confirm: "Skip challenge",
    destructive: true,
  },
  "open-registration": {
    title: "Open public sign-up",
    description:
      "Anyone who can reach /sign-up will be able to register. Close it again from this card when you want invite-only.",
    confirm: "Open registration",
    destructive: false,
  },
  "enable-google": {
    title: "Enable Google login",
    description:
      "Shows Continue with Google on /login and /sign-up. Does not turn on Apple. Google will see that this person uses Westara.",
    confirm: "Enable Google",
    destructive: false,
  },
  "enable-apple": {
    title: "Enable Apple login",
    description:
      "Shows Continue with Apple on /login and /sign-up. Does not turn on Google. Apple will see that this person uses Westara.",
    confirm: "Enable Apple",
    destructive: false,
  },
  "kill-passkeys": {
    title: "Turn off passkeys",
    description:
      "Nobody can sign in with a passkey or add one. Saved passkeys stay and work again when you turn this back on. People with two-factor need their authenticator or a recovery code until then.",
    confirm: "Turn off passkeys",
    destructive: true,
  },
  "disable-calm-onboarding": {
    title: "Turn off new sign-up",
    description:
      "New people get the earlier sign-up without the four questions, and the help and account menus return to their longer form. Accounts and answers stay. Turn it back on here at any time.",
    confirm: "Turn off new sign-up",
    destructive: true,
  },
};

function MiniSwitch({
  label,
  checked,
  disabled,
  hint,
  onToggle,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  hint?: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={hint ? `${label} · ${hint}` : label}
      disabled={disabled}
      title={hint ?? label}
      onClick={onToggle}
      className={cn(
        "captain-focus-ring inline-flex h-6 items-center gap-1 rounded-md px-0.5",
        "text-[11px] leading-none text-[var(--ops-muted)]",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <span className="truncate">{label}</span>
      {hint ? (
        <OpsMetricChip className="text-[10px]">{hint}</OpsMetricChip>
      ) : (
        <span
          aria-hidden
          className={cn(
            "inline-flex h-3.5 w-6 shrink-0 items-center rounded-full p-px",
            "transition-colors duration-captain-whisper ease-captain-calm",
            checked ? "bg-[var(--ops-accent)]" : "bg-[var(--ops-border)]",
          )}
        >
          <span
            className={cn(
              "size-2.5 rounded-full bg-[var(--ops-panel)] shadow-sm",
              "transition-transform duration-captain-whisper ease-captain-calm motion-reduce:transition-none",
              checked ? "translate-x-3" : "translate-x-0",
            )}
          />
        </span>
      )}
    </button>
  );
}

export function OpsAuthTileSwitches({
  controls,
  layout = "inline",
}: {
  controls: OpsCockpitAuthControls;
  /** `rows` is the Auth page. Cockpit keeps the compact inline switches. */
  layout?: "inline" | "rows";
}) {
  const qc = useQueryClient();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const save = useMutation({
    mutationFn: patchOpsAuthFlags,
    onSuccess: () => {
      setPending(null);
      void qc.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not update auth flags");
    },
  });

  const turnstileLocked =
    controls.turnstile.envHardOff || !controls.turnstile.configured;
  const turnstileHint = controls.turnstile.envHardOff
    ? "Env hard-off"
    : !controls.turnstile.configured
      ? "Keys unset"
      : undefined;

  const socialGateHint = !controls.social.saas
    ? "SaaS only"
    : controls.social.envHardOff
      ? "Env hard-off"
      : undefined;
  const googleHint =
    socialGateHint ??
    (!controls.social.googleSecrets ? "Keys unset" : undefined);
  const appleHint =
    socialGateHint ??
    (!controls.social.appleSecrets ? "Keys unset" : undefined);
  const socialLocked = controls.social.envHardOff || !controls.social.saas;

  const copy = pending ? PENDING_COPY[pending] : null;

  function requestToggle(id: OpsAuthGateId) {
    if (id === "turnstile") {
      if (controls.turnstile.enforced) {
        setPending("kill-challenge");
        return;
      }
      save.mutate({ turnstileEnforced: null });
      return;
    }
    if (id === "registration") {
      if (!controls.registration.open) {
        setPending("open-registration");
        return;
      }
      save.mutate({ registrationEnabled: false });
      return;
    }
    if (id === "google") {
      if (!controls.social.googleEnabled) {
        setPending("enable-google");
        return;
      }
      save.mutate({ googleLoginEnabled: false });
      return;
    }
    if (id === "passkeys") {
      if (controls.passkeys.enabled) {
        setPending("kill-passkeys");
        return;
      }
      save.mutate({ passkeysEnabled: true });
      return;
    }
    if (id === "calmOnboarding") {
      if (controls.calmOnboarding.enabled) {
        setPending("disable-calm-onboarding");
        return;
      }
      save.mutate({ calmOnboardingEnabled: true });
      return;
    }
    if (!controls.social.appleEnabled) {
      setPending("enable-apple");
      return;
    }
    save.mutate({ appleLoginEnabled: false });
  }

  return (
    <>
      {layout === "rows" ? (
        <ul className="m-0 list-none divide-y divide-[var(--ops-border)] p-0">
          {buildOpsAuthGateRows(controls).map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0"
            >
              <span className="text-sm font-medium text-[var(--ops-fg)]">
                {row.label}
              </span>
              <span className="ml-auto flex items-center gap-3">
                <StatusPill status={row.status} label={row.value} />
                <ProfileToggleSwitch
                  checked={row.checked}
                  disabled={row.disabled || save.isPending}
                  ariaLabel={`${row.label}, ${row.value}`}
                  onCheckedChange={() => requestToggle(row.id)}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <MiniSwitch
            label="Challenge"
            checked={controls.turnstile.enforced}
            disabled={save.isPending || turnstileLocked}
            hint={turnstileHint}
            onToggle={() => requestToggle("turnstile")}
          />
          <MiniSwitch
            label="Registration"
            checked={controls.registration.open}
            disabled={save.isPending || controls.registration.envHardOff}
            hint={controls.registration.envHardOff ? "Env hard-off" : undefined}
            onToggle={() => requestToggle("registration")}
          />
          <MiniSwitch
            label="Google"
            checked={controls.social.googleEnabled}
            disabled={save.isPending || socialLocked}
            hint={googleHint}
            onToggle={() => requestToggle("google")}
          />
          <MiniSwitch
            label="Apple"
            checked={controls.social.appleEnabled}
            disabled={save.isPending || socialLocked}
            hint={appleHint}
            onToggle={() => requestToggle("apple")}
          />
          <MiniSwitch
            label="Passkeys"
            checked={controls.passkeys.enabled}
            disabled={save.isPending}
            onToggle={() => requestToggle("passkeys")}
          />
          <MiniSwitch
            label="New sign-up"
            checked={controls.calmOnboarding.enabled}
            disabled={save.isPending}
            onToggle={() => requestToggle("calmOnboarding")}
          />
        </div>
      )}

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setPending(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={save.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant={copy?.destructive ? "destructive" : "default"}
              disabled={save.isPending || !pending}
              onClick={(event) => {
                event.preventDefault();
                if (pending === "kill-challenge") {
                  save.mutate({ turnstileEnforced: false });
                  return;
                }
                if (pending === "open-registration") {
                  save.mutate({ registrationEnabled: true });
                  return;
                }
                if (pending === "enable-google") {
                  save.mutate({ googleLoginEnabled: true });
                  return;
                }
                if (pending === "enable-apple") {
                  save.mutate({ appleLoginEnabled: true });
                  return;
                }
                if (pending === "kill-passkeys") {
                  save.mutate({ passkeysEnabled: false });
                  return;
                }
                if (pending === "disable-calm-onboarding") {
                  save.mutate({ calmOnboardingEnabled: false });
                }
              }}
            >
              {save.isPending ? "Saving…" : copy?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

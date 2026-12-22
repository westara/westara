"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { OPS_STRIPE_MODE_QUERY_KEY } from "@/components/ops/ops-stripe-mode-badge";
import { StatusPill } from "@/components/ops/status-pill";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type StripeAccountMode = "live" | "sandbox";

function confirmWord(mode: StripeAccountMode): "LIVE" | "SANDBOX" {
  return mode === "live" ? "LIVE" : "SANDBOX";
}

function modePill(mode: StripeAccountMode | null): {
  status: "test_mode" | "live" | "missing_required";
  label: string;
} {
  if (mode === "sandbox") return { status: "test_mode", label: "Sandbox" };
  if (mode === "live") return { status: "live", label: "Live" };
  return { status: "missing_required", label: "Not configured" };
}

export function OpsStripeModeSwitch({
  mode,
  canSwitch,
}: {
  mode: StripeAccountMode | null;
  canSwitch: boolean;
}) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<StripeAccountMode | null>(null);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const word = target ? confirmWord(target) : null;
  const confirmed = word != null && typed.trim() === word;

  async function submit() {
    if (!target || !confirmed) return;
    setPending(true);
    try {
      const response = await fetch("/api/ops/billing/stripe-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: target, confirm: word }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(body?.error ?? "Could not switch Stripe mode");
        return;
      }
      toast.success(
        target === "sandbox" ? "Stripe is sandbox" : "Stripe is live",
      );
      setTarget(null);
      setTyped("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OPS_STRIPE_MODE_QUERY_KEY }),
        queryClient.invalidateQueries({
          queryKey: ["ops-billing-integration"],
        }),
      ]);
    } finally {
      setPending(false);
    }
  }

  function choose(next: StripeAccountMode) {
    setTyped("");
    setTarget(next);
  }

  const pill = modePill(mode);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusPill status={pill.status} label={pill.label} />
      {canSwitch && mode == null ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => choose("sandbox")}
          >
            Set sandbox
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => choose("live")}
          >
            Set live
          </Button>
        </>
      ) : null}
      {canSwitch && mode != null ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => choose(mode === "live" ? "sandbox" : "live")}
        >
          {mode === "live" ? "Switch to sandbox" : "Switch to live"}
        </Button>
      ) : null}
      <AlertDialog
        open={target != null}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setTarget(null);
            setTyped("");
          }
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {target === "sandbox"
                ? "Switch Stripe to sandbox?"
                : "Switch Stripe to live?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Checkout, customer updates, and new webhooks use this mode as soon
              as the switch is saved. Type {word} to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={typed}
            autoComplete="off"
            spellCheck={false}
            aria-label={`Type ${word ?? ""} to confirm`}
            onChange={(event) => setTyped(event.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              disabled={!confirmed || pending}
              onClick={() => void submit()}
            >
              {pending ? "Switching…" : "Switch mode"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { FeedbackAlertPrefView } from "@/lib/ops/feedback-staff-alerts-shared";
import { isFeedbackAlertConfirmToken } from "@/lib/ops/feedback-staff-alerts-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { cn } from "@/lib/utils";

const ALERT_PREFS_QUERY_KEY = ["ops", "feedback-alerts"] as const;
const confirmTokensPosted = new Set<string>();

type AlertPrefSaveResult = {
  pref: FeedbackAlertPrefView;
  confirmSent: boolean | null;
  confirmError: string | null;
};

type FeedbackAlertPrefsProps = {
  confirmToken: string | null;
};

function alertSummary(pref: FeedbackAlertPrefView | undefined): string {
  if (!pref) return "Alerts";
  const parts = [pref.emailEnabled ? "Email on" : "Email off"];
  if (pref.whatsappState === "confirmed" && pref.whatsappAvailable) {
    parts.push("WhatsApp on");
  } else if (pref.whatsappState === "pending") {
    parts.push("WhatsApp waiting");
  } else if (pref.whatsappState === "expired") {
    parts.push("WhatsApp expired");
  } else if (pref.whatsappState === "confirmed") {
    parts.push("WhatsApp saved");
  }
  return `Alerts · ${parts.join(" · ")}`;
}

function whatsappStatus(pref: FeedbackAlertPrefView): string | null {
  if (pref.whatsappState === "pending") {
    return "Waiting for confirmation. Open the WhatsApp link while you are signed in here.";
  }
  if (pref.whatsappState === "expired") {
    return "That confirmation expired. Save to send a new one.";
  }
  if (pref.whatsappState === "confirmed") {
    return pref.whatsappAvailable
      ? "Confirmed"
      : "Saved. WhatsApp is not set up, so nothing will send.";
  }
  if (!pref.whatsappAvailable) {
    return "WhatsApp is not set up on this deployment";
  }
  return null;
}

export function FeedbackAlertPrefs({ confirmToken }: FeedbackAlertPrefsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const emailId = useId();
  const whatsappId = useId();
  const numberId = useId();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [openedToken, setOpenedToken] = useState<string | null>(null);
  if (confirmToken && confirmToken !== openedToken) {
    setOpenedToken(confirmToken);
    setOpen(true);
  }
  const [draft, setDraft] = useState<{
    emailEnabled: boolean;
    whatsappOn: boolean;
    e164: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ALERT_PREFS_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<FeedbackAlertPrefView>("/api/ops/feedback-alerts"),
  });

  const pref = query.data;
  const emailEnabled = draft?.emailEnabled ?? pref?.emailEnabled ?? false;
  const whatsappOn =
    draft?.whatsappOn ??
    (pref?.whatsappState === "confirmed" || pref?.whatsappState === "pending");
  const e164 = draft?.e164 ?? pref?.whatsappE164 ?? "";

  function editDraft(
    patch: Partial<{
      emailEnabled: boolean;
      whatsappOn: boolean;
      e164: string;
    }>,
  ) {
    setDraft({ emailEnabled, whatsappOn, e164, ...patch });
  }

  useEffect(() => {
    if (!confirmToken || confirmTokensPosted.has(confirmToken)) return;
    confirmTokensPosted.add(confirmToken);

    const stripToken = () => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("wa");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    };

    if (!isFeedbackAlertConfirmToken(confirmToken)) {
      stripToken();
      return;
    }

    void (async () => {
      try {
        const result = await fetchOpsJson<{ pref: FeedbackAlertPrefView }>(
          "/api/ops/feedback-alerts/whatsapp/confirm",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: confirmToken }),
          },
        );
        queryClient.setQueryData(ALERT_PREFS_QUERY_KEY, result.pref);
        toast.success("WhatsApp alerts confirmed");
      } catch (err) {
        confirmTokensPosted.delete(confirmToken);
        toast.error(
          err instanceof Error ? err.message : "Could not confirm WhatsApp",
        );
      } finally {
        stripToken();
      }
    })();
  }, [confirmToken, pathname, queryClient, router, searchParams]);

  const numberLocked =
    !pref?.whatsappAvailable &&
    pref?.whatsappState !== "confirmed" &&
    pref?.whatsappState !== "pending";
  const showNumber = whatsappOn && Boolean(pref?.whatsappAvailable);
  const showResend =
    pref?.whatsappState === "pending" &&
    pref.whatsappAvailable &&
    e164.trim() === (pref.whatsappE164 ?? "");
  const statusLine = pref ? whatsappStatus(pref) : null;

  async function save(resendConfirmation: boolean) {
    setSaving(true);
    try {
      const result = await fetchOpsJson<AlertPrefSaveResult>(
        "/api/ops/feedback-alerts",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            emailEnabled,
            whatsappEnabled: whatsappOn,
            whatsappE164: whatsappOn ? e164 : "",
            resendConfirmation,
          }),
        },
      );
      queryClient.setQueryData(ALERT_PREFS_QUERY_KEY, result.pref);
      setDraft(null);
      if (result.confirmError) {
        toast.error(result.confirmError);
      } else if (result.confirmSent) {
        toast.success("Confirmation sent on WhatsApp");
      } else {
        toast.success("Alerts saved");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save alerts");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="ops-feedback-alert-prefs">
      <button
        type="button"
        className="captain-focus-ring inline-flex min-h-11 items-center gap-1.5 text-sm text-[var(--ops-muted)] hover:text-[var(--ops-fg)] sm:min-h-9"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {alertSummary(pref)}
        <ChevronDown
          className={cn("size-3.5", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open ? (
        <div id={panelId} className="mt-3 max-w-md">
          <p className="mb-3 text-sm text-[var(--ops-muted)]">
            Extra pings. The inbox list stays on.
          </p>
          {query.isError ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-[var(--ops-muted)]">
                Could not load alert settings
              </p>
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-8"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void save(false);
              }}
            >
              <label
                htmlFor={emailId}
                className="flex min-h-11 items-center gap-3 text-sm text-[var(--ops-fg)]"
              >
                <input
                  id={emailId}
                  type="checkbox"
                  className="size-4 rounded border-input"
                  checked={emailEnabled}
                  disabled={!pref || saving}
                  onChange={(event) =>
                    editDraft({ emailEnabled: event.target.checked })
                  }
                />
                <span>
                  Email{" "}
                  <span className="text-[var(--ops-muted)]">
                    {pref?.loginEmail ?? "your login address"}
                  </span>
                </span>
              </label>
              {pref && !pref.emailAvailable ? (
                <p className="text-sm text-[var(--ops-muted)]">
                  Mail is not set up, so this waits until it is
                </p>
              ) : null}

              <label
                htmlFor={whatsappId}
                className="flex min-h-11 items-center gap-3 text-sm text-[var(--ops-fg)]"
              >
                <input
                  id={whatsappId}
                  type="checkbox"
                  className="size-4 rounded border-input"
                  checked={whatsappOn}
                  disabled={!pref || saving || numberLocked}
                  onChange={(event) =>
                    editDraft({ whatsappOn: event.target.checked })
                  }
                />
                <span>WhatsApp</span>
              </label>
              {!pref ? (
                <p className="text-sm text-[var(--ops-muted)]">
                  Loading alerts
                </p>
              ) : null}
              {statusLine ? (
                <p className="text-sm text-[var(--ops-muted)]">{statusLine}</p>
              ) : null}

              {showNumber ? (
                <div className="space-y-1">
                  <label
                    htmlFor={numberId}
                    className="text-sm font-medium text-[var(--ops-fg)]"
                  >
                    Mobile number
                  </label>
                  <Input
                    id={numberId}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+49…"
                    value={e164}
                    disabled={saving}
                    className="h-11 md:h-8"
                    onChange={(event) =>
                      editDraft({ e164: event.target.value })
                    }
                  />
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  className="h-11 md:h-8"
                  disabled={!pref || saving}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
                {showResend ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 md:h-8"
                    disabled={saving}
                    onClick={() => void save(true)}
                  >
                    Resend confirmation
                  </Button>
                ) : null}
              </div>
            </form>
          )}
        </div>
      ) : null}
    </div>
  );
}

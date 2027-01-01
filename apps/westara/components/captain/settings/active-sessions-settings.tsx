"use client";

import { Laptop, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import {
  SecurityAction,
  SecurityActionRow,
  SecurityRow,
} from "@/components/captain/settings/security-row";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatSessionPlace } from "@/lib/auth/captain-session-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";

type SessionRow = {
  id: string;
  deviceLabel: string;
  city: string | null;
  country: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

type SessionList = {
  sessions: SessionRow[];
};

function formatWhen(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** The label is "browser · system". iPhone and iPad both say iOS. */
const HANDHELD = /\b(iOS|Android)\b/;

export function ActiveSessionsSettings() {
  const copy = useProfileCopy().sessions;
  const formatLocale = useFormatLocale();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await captainFetchJson<SessionList>(
        "/api/settings/sessions",
      );
      setSessions(data.sessions);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await captainFetchJson<SessionList>(
          "/api/settings/sessions",
        );
        if (cancelled) return;
        setSessions(data.sessions);
        setLoadFailed(false);
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function revokeOne() {
    if (!revokeId) return;
    setRevoking(true);
    try {
      await captainFetchJson(`/api/settings/sessions/${revokeId}/revoke`, {
        method: "POST",
      });
      toast.success(copy.revoked);
      setRevokeId(null);
      await load();
    } catch {
      toast.error(copy.revokeFailed);
    } finally {
      setRevoking(false);
    }
  }

  /** A signed-in session is enough, the same as signing out one device. */
  async function revokeOthers() {
    setRevokingOthers(true);
    try {
      await captainFetchJson("/api/settings/sessions/revoke-others", {
        method: "POST",
      });
      toast.success(copy.othersRevoked);
      setOthersOpen(false);
      await load();
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: string }).code)
          : "";
      toast.error(
        code === "RATE_LIMITED" ? copy.rateLimited : copy.revokeOthersFailed,
      );
    } finally {
      setRevokingOthers(false);
    }
  }

  return (
    <ProfileSettingsGroup
      id="active-sessions"
      title={copy.title}
      hint={copy.hint}
      hintAria={copy.hintAria}
    >
      {loading ? (
        <ProfileSettingsRow label={copy.title} description={copy.loading}>
          <span />
        </ProfileSettingsRow>
      ) : null}
      {!loading && loadFailed ? (
        <ProfileSettingsRow label={copy.title} description={copy.loadFailed}>
          <span />
        </ProfileSettingsRow>
      ) : null}
      {!loading && !loadFailed && sessions.length === 0 ? (
        <ProfileSettingsRow label={copy.title} description={copy.empty}>
          <span />
        </ProfileSettingsRow>
      ) : null}
      {!loading && !loadFailed
        ? sessions.map((session) => {
            const place = formatSessionPlace({
              city: session.city,
              country: session.country,
              unknownLabel: copy.unknownPlace,
            });
            const description = [
              `${copy.placeLabel}: ${place}`,
              formatMessage(copy.signedIn, {
                when: formatWhen(session.createdAt, formatLocale),
              }),
              formatMessage(copy.lastActive, {
                when: formatWhen(session.lastSeenAt, formatLocale),
              }),
            ].join(" · ");
            return (
              <SecurityRow
                key={session.id}
                icon={
                  HANDHELD.test(session.deviceLabel) ? (
                    <Smartphone />
                  ) : (
                    <Laptop />
                  )
                }
                title={session.deviceLabel}
                badge={
                  session.current ? (
                    <CaptainStatusPill
                      tone="ok"
                      label={copy.thisDevice}
                      compact
                    />
                  ) : null
                }
                detail={description}
                long
                action={
                  session.current ? null : (
                    <SecurityAction
                      aria-label={`${copy.revoke}: ${session.deviceLabel}`}
                      onClick={() => setRevokeId(session.id)}
                    >
                      {copy.revoke}
                    </SecurityAction>
                  )
                }
              />
            );
          })
        : null}
      {!loading && !loadFailed ? (
        <SecurityActionRow>
          <SecurityAction
            // Longer than a phone is wide in some languages.
            className="h-auto min-h-11 max-w-full py-1.5 whitespace-normal sm:h-auto sm:min-h-9"
            onClick={() => setOthersOpen(true)}
          >
            {copy.revokeOthers}
          </SecurityAction>
        </SecurityActionRow>
      ) : null}

      <CaptainConfirmDialog
        open={revokeId != null}
        onOpenChange={(open) => {
          if (!open) setRevokeId(null);
        }}
        title={copy.revokeTitle}
        description={copy.revokeDesc}
        confirmLabel={copy.revokeConfirm}
        cancelLabel={copy.revokeCancel}
        variant="destructive"
        loading={revoking}
        onConfirm={revokeOne}
      />

      <CaptainConfirmDialog
        open={othersOpen}
        onOpenChange={setOthersOpen}
        title={copy.revokeOthersTitle}
        description={copy.revokeOthersDesc}
        confirmLabel={copy.revokeOthersConfirm}
        cancelLabel={copy.revokeCancel}
        variant="destructive"
        loading={revokingOthers}
        onConfirm={revokeOthers}
      />
    </ProfileSettingsGroup>
  );
}

"use client";

import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import {
  CaptainStatusPill,
  type CaptainStatusTone,
} from "@/components/captain/status-pill";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIntegrationsCopy } from "@/hooks/use-integrations-copy";
import type {
  DataStatusRow,
  DataStatusState,
} from "@/lib/captain/integrations/data-status-shared";

const STATE_TONE: Record<DataStatusState, CaptainStatusTone> = {
  live: "ok",
  delayed: "warn",
  down: "error",
  noPrice: "idle",
  error: "error",
  notConnected: "idle",
};

type DataStatusPanelProps = {
  rows: readonly DataStatusRow[];
};

/** Datenstand: five feeds, a state each, a last-updated line. No counts or names. */
export function DataStatusPanel({ rows }: DataStatusPanelProps) {
  const copy = useIntegrationsCopy();
  const formatLocale = useFormatLocale();
  const text = copy.dataStatus;

  function stateLabel(row: DataStatusRow): string {
    if (row.id === "fx" && row.state === "live") return text.states.reference;
    return text.states[row.state];
  }

  function updatedLine(row: DataStatusRow): string {
    if (row.state === "notConnected") return text.notConnectedHint;
    if (row.id === "fx" && row.referenceDate) {
      const day = new Date(`${row.referenceDate}T00:00:00Z`);
      const formatted = Number.isNaN(day.getTime())
        ? row.referenceDate
        : day.toLocaleDateString(formatLocale, {
            year: "numeric",
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          });
      return text.referenceLine(formatted);
    }
    if (!row.updatedAt) return text.neverUpdated;
    return text.updatedLine(copy.formatDateTime(row.updatedAt));
  }

  return (
    <section id="datenstand" className="scroll-mt-28 space-y-6">
      <ProfileSettingsGroup
        id="datenstand-status"
        title={text.title}
        hint={text.intro}
        hintAria={text.intro}
      >
        {rows.map((row) => (
          <ProfileSettingsRow
            key={row.id}
            label={text.rows[row.id]}
            description={updatedLine(row)}
          >
            <CaptainStatusPill
              tone={STATE_TONE[row.state]}
              label={stateLabel(row)}
            />
          </ProfileSettingsRow>
        ))}
      </ProfileSettingsGroup>
    </section>
  );
}

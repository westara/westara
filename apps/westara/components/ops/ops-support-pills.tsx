"use client";

import { OpsSupportAccentPill } from "@/components/ops/ops-support-status-mark";
import { StatusPill } from "@/components/ops/status-pill";
import {
  type OpsSupportSeverity,
  type OpsSupportSlaInput,
  opsSupportSeverityPillStatus,
  opsSupportSlaChip,
  opsSupportSlaPillStatus,
} from "@/lib/ops/ops-support-queue-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";

export function OpsSupportSlaPill({
  ticket,
  now,
}: {
  ticket: OpsSupportSlaInput;
  now: Date;
}) {
  const chip = opsSupportSlaChip(ticket, now);
  const due = formatOpsWhen(ticket.slaDueAt);
  let title = `First reply due ${due}. Berlin working days.`;
  if (ticket.status === "closed") {
    title = "Closed. The first-reply clock has stopped.";
  } else if (ticket.status === "spam") {
    title = "Marked as spam.";
  } else if (chip.tone === "waiting") {
    title = "Waiting on the captain. The first-reply clock is paused.";
  } else if (chip.tone === "replied" && ticket.firstReplyAt) {
    title = `First reply ${formatOpsWhen(ticket.firstReplyAt)}.`;
  }
  if (chip.tone === "waiting") {
    return <OpsSupportAccentPill label={chip.label} title={title} />;
  }
  return (
    <StatusPill
      status={opsSupportSlaPillStatus(chip.tone)}
      label={chip.label}
      title={title}
    />
  );
}

export function OpsSupportSeverityPill({
  severity,
}: {
  severity: OpsSupportSeverity;
}) {
  return (
    <StatusPill
      status={opsSupportSeverityPillStatus(severity)}
      label={severity}
      title={`Severity ${severity}`}
    />
  );
}

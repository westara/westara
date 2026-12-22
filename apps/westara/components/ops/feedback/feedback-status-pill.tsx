"use client";

import { StatusPill } from "@/components/ops/status-pill";
import {
  OPS_FEEDBACK_STATUS_HINTS,
  OPS_FEEDBACK_STATUS_LABELS,
  type OpsFeedbackPriority,
  type OpsFeedbackStatus,
} from "@/lib/ops/feedback-inbox-shared";
import { opsFeedbackPillKey } from "@/lib/ops/ops-status-tone";

export function FeedbackStatusPill({ status }: { status: OpsFeedbackStatus }) {
  const label = OPS_FEEDBACK_STATUS_LABELS[status];
  const hint = OPS_FEEDBACK_STATUS_HINTS[status];
  return (
    <StatusPill
      status={opsFeedbackPillKey(status)}
      label={label}
      title={hint}
      aria-label={`${label}. ${hint}`}
    />
  );
}

/** Visible when the sender asked for a reply. Hidden for a normal note. */
export function FeedbackPriorityMark({
  priority,
}: {
  priority: OpsFeedbackPriority;
}) {
  if (priority !== "high") return null;
  return (
    <span data-testid="ops-feedback-priority">
      <StatusPill
        status="priority"
        label="Priority"
        title="Reply requested"
        aria-label="Priority. Reply requested"
      />
    </span>
  );
}

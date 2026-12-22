"use client";

export function OpsSupportShortcutCard({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="Keyboard shortcuts"
      className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-3 text-sm"
    >
      <p className="font-medium text-[var(--ops-fg)]">Shortcuts</p>
      <ul className="mt-2 space-y-1 text-[var(--ops-muted)]">
        <li>j / k move between tickets on a wide screen</li>
        <li>r focuses the reply</li>
        <li>e marks the ticket resolved</li>
        <li>/ focuses search</li>
        <li>? opens this help</li>
        <li>Esc closes it</li>
      </ul>
      <button
        type="button"
        className="captain-focus-ring mt-3 min-h-11 rounded-md text-sm font-medium text-[var(--ops-fg)] sm:min-h-9"
        onClick={onClose}
      >
        Close
      </button>
    </div>
  );
}

export function setOpsSupportHelpOpen(open: boolean) {
  if (open) document.body.dataset.opsSupportHelp = "open";
  else delete document.body.dataset.opsSupportHelp;
}

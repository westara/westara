"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  WHATS_NEW_COMMENT_MAX,
  type WhatsNewSheetModel,
  type WhatsNewUpdateModel,
  type WhatsNewVoteValue,
} from "@/lib/captain/whats-new/whats-new-sheet-shared";
import { cn } from "@/lib/utils";

type WhatsNewReleaseHostProps = {
  release: WhatsNewSheetModel | null;
};

type Draft = {
  value: WhatsNewVoteValue | null;
  comment: string;
  saving: boolean;
  error: boolean;
  saved: boolean;
};

/** Release id whose dismiss POST failed. The next mount skips it and retries once. */
const WHATS_NEW_DISMISSED_KEY = "westara.whatsNew.dismissed";

function readLocalDismissedReleaseId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(WHATS_NEW_DISMISSED_KEY);
  } catch {
    return null;
  }
}

function rememberLocalDismiss(releaseId: string) {
  try {
    window.localStorage.setItem(WHATS_NEW_DISMISSED_KEY, releaseId);
  } catch {
    // Storage can be blocked. The sheet is already closed.
  }
}

function forgetLocalDismiss(releaseId: string) {
  try {
    if (window.localStorage.getItem(WHATS_NEW_DISMISSED_KEY) === releaseId) {
      window.localStorage.removeItem(WHATS_NEW_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage failures. The server already recorded the dismiss.
  }
}

async function persistDismiss(releaseId: string): Promise<void> {
  try {
    const response = await fetch("/api/whats-new/dismiss", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ releaseId }),
    });
    if (!response.ok) {
      rememberLocalDismiss(releaseId);
      return;
    }
    forgetLocalDismiss(releaseId);
  } catch {
    rememberLocalDismiss(releaseId);
  }
}

function subscribeDismissedStore(): () => void {
  return () => {};
}

function draftFromUpdate(update: WhatsNewUpdateModel): Draft {
  return {
    value: update.saved?.value ?? null,
    comment: update.saved?.comment ?? "",
    saving: false,
    error: false,
    saved: false,
  };
}

export function WhatsNewReleaseHost({ release }: WhatsNewReleaseHostProps) {
  const releaseId = release?.releaseId ?? null;
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const retriedId = useRef<string | null>(null);
  // Server snapshot stays false so hydration matches. The client render then
  // sees a failed dismiss and keeps the sheet closed for this mount.
  const clientReady = useSyncExternalStore(
    subscribeDismissedStore,
    () => true,
    () => false,
  );
  if (
    clientReady &&
    releaseId &&
    blockedId !== releaseId &&
    readLocalDismissedReleaseId() === releaseId
  ) {
    setBlockedId(releaseId);
  }

  useEffect(() => {
    if (!releaseId || blockedId !== releaseId) return;
    if (retriedId.current === releaseId) return;
    retriedId.current = releaseId;
    void persistDismiss(releaseId);
  }, [blockedId, releaseId]);

  if (
    !release ||
    dismissedId === release.releaseId ||
    blockedId === release.releaseId
  ) {
    return null;
  }
  return (
    <WhatsNewReleaseSheet
      release={release}
      onDismissed={() => setDismissedId(release.releaseId)}
    />
  );
}

function WhatsNewReleaseSheet({
  release,
  onDismissed,
}: {
  release: WhatsNewSheetModel;
  onDismissed: () => void;
}) {
  const isMobile = useIsMobile();
  const t = useTranslations("whatsNew");
  const [open, setOpen] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    const initial: Record<string, Draft> = {};
    for (const update of release.updates) {
      initial[update.id] = draftFromUpdate(update);
    }
    return initial;
  });
  const previousFocus = useRef<HTMLElement | null>(null);
  const closed = useRef(false);
  const voteRequest = useRef<Record<string, number>>({});

  useLayoutEffect(() => {
    const node = document.activeElement;
    if (node instanceof HTMLElement && node !== document.body) {
      previousFocus.current = node;
    }
    return () => {
      const target = previousFocus.current;
      if (target?.isConnected) target.focus();
    };
  }, []);

  function closeNow() {
    if (closed.current) return;
    closed.current = true;
    setOpen(false);
    onDismissed();
    void persistDismiss(release.releaseId);
  }

  function patchDraft(updateId: string, patch: Partial<Draft>) {
    setDrafts((current) => {
      const previous = current[updateId];
      if (!previous) return current;
      return { ...current, [updateId]: { ...previous, ...patch } };
    });
  }

  async function saveVote(updateId: string, value: WhatsNewVoteValue) {
    const comment = drafts[updateId]?.comment ?? "";
    const seq = (voteRequest.current[updateId] ?? 0) + 1;
    voteRequest.current[updateId] = seq;
    patchDraft(updateId, {
      value,
      saving: true,
      error: false,
      saved: false,
    });
    try {
      const response = await fetch("/api/whats-new/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseId: release.releaseId,
          updateId,
          value,
          comment,
        }),
      });
      if (voteRequest.current[updateId] !== seq) return;
      if (!response.ok) {
        patchDraft(updateId, { saving: false, error: true, saved: false });
        return;
      }
      patchDraft(updateId, { saving: false, error: false, saved: true });
    } catch {
      if (voteRequest.current[updateId] !== seq) return;
      patchDraft(updateId, { saving: false, error: true, saved: false });
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) closeNow();
      }}
    >
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        closeLabel={t("close")}
        dismiss={isMobile ? "drag" : "overlay"}
        data-testid="whats-new-sheet"
        className={cn(
          "captain-sheet flex max-h-[85dvh] flex-col gap-0 overflow-hidden",
          !isMobile && "sm:max-w-md",
        )}
      >
        <div className={cn("px-4 pr-14 pb-3", isMobile ? "pt-7" : "pt-4")}>
          <SheetTitle className="font-semibold">{t("title")}</SheetTitle>
          <SheetDescription className="mt-1">
            {t("description")}
          </SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <p className="captain-type-meta text-muted-foreground">
            <time dateTime={release.date}>{release.dateLabel}</time>
          </p>
          <h2 className="mt-1 text-base font-semibold leading-snug text-foreground">
            {release.headline}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {release.summary}
          </p>
          {release.areas.length > 0 || release.plans.length > 0 ? (
            <ul className="mt-2 flex list-none flex-wrap gap-1.5 p-0">
              {release.areas.map((item) => (
                <li
                  key={`area-${item.id}`}
                  className="rounded-full border border-border px-2 py-0.5 text-sm text-muted-foreground"
                >
                  {item.label}
                </li>
              ))}
              {release.plans.map((item) => (
                <li
                  key={`plan-${item.id}`}
                  className="rounded-full border border-border px-2 py-0.5 text-sm text-muted-foreground"
                >
                  {item.label}
                </li>
              ))}
            </ul>
          ) : null}
          {release.updates.length > 0 ? (
            <ol className="m-0 mt-4 list-none space-y-4 p-0">
              {release.updates.map((update, index) => {
                const previous = release.updates[index - 1];
                const showGroup =
                  !previous || previous.groupId !== update.groupId;
                const draft = drafts[update.id] ?? draftFromUpdate(update);
                return (
                  <li
                    key={update.id}
                    className="border-t border-border/60 pt-4"
                  >
                    {showGroup ? (
                      <p className="mb-2 text-base font-semibold text-foreground">
                        {update.groupLabel}
                      </p>
                    ) : null}
                    <p className="text-base leading-snug text-foreground">
                      {update.text}
                    </p>
                    {update.plans.length > 0 ? (
                      <ul className="mt-2 flex list-none flex-wrap gap-1.5 p-0">
                        {update.plans.map((plan) => (
                          <li
                            key={plan.id}
                            className="rounded-full border border-border px-2 py-0.5 text-sm text-muted-foreground"
                          >
                            {plan.label}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <VoteControls
                      update={update}
                      draft={draft}
                      onVote={(value) => {
                        if (draft.value === value) return;
                        void saveVote(update.id, value);
                      }}
                      onComment={(comment) =>
                        patchDraft(update.id, { comment })
                      }
                      onSave={() => {
                        if (!draft.value || draft.saving) return;
                        void saveVote(update.id, draft.value);
                      }}
                    />
                  </li>
                );
              })}
            </ol>
          ) : null}
          {release.footnote ? (
            <p className="captain-type-meta mt-4 text-muted-foreground">
              {release.footnote}
            </p>
          ) : null}
        </div>
        <div className="border-t border-border/60 px-4 py-3">
          <Button
            type="button"
            variant="gold"
            data-testid="whats-new-done"
            className="captain-touch h-11 w-full"
            onClick={() => closeNow()}
          >
            {t("done")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function VoteControls({
  update,
  draft,
  onVote,
  onComment,
  onSave,
}: {
  update: WhatsNewUpdateModel;
  draft: Draft;
  onVote: (value: WhatsNewVoteValue) => void;
  onComment: (comment: string) => void;
  onSave: () => void;
}) {
  const t = useTranslations("whatsNew");
  const commentId = useId();
  const remainingId = `${commentId}-remaining`;
  const errorId = `${commentId}-error`;
  const remaining = WHATS_NEW_COMMENT_MAX - draft.comment.length;
  const describedBy = draft.error ? `${remainingId} ${errorId}` : remainingId;
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid={`whats-new-up-${update.id}`}
          aria-pressed={draft.value === "up"}
          className={cn(
            "captain-touch inline-flex h-11 items-center gap-2 rounded-full border px-3 text-sm font-medium",
            draft.value === "up"
              ? "border-[var(--captain-gold)] text-foreground"
              : "border-border text-muted-foreground",
          )}
          onClick={() => onVote("up")}
        >
          <ThumbsUp className="size-4" aria-hidden="true" />
          {t("helpful")}
        </button>
        <button
          type="button"
          data-testid={`whats-new-down-${update.id}`}
          aria-pressed={draft.value === "down"}
          className={cn(
            "captain-touch inline-flex h-11 items-center gap-2 rounded-full border px-3 text-sm font-medium",
            draft.value === "down"
              ? "border-[var(--captain-gold)] text-foreground"
              : "border-border text-muted-foreground",
          )}
          onClick={() => onVote("down")}
        >
          <ThumbsDown className="size-4" aria-hidden="true" />
          {t("notHelpful")}
        </button>
      </div>
      <p
        role="status"
        aria-live="polite"
        data-testid={`whats-new-status-${update.id}`}
        className={cn(
          "captain-type-meta text-muted-foreground",
          draft.saved ? "mt-2" : "sr-only",
        )}
      >
        {draft.saved ? t("voteSaved") : ""}
      </p>
      {draft.value != null ? (
        <>
          <label
            htmlFor={commentId}
            className="captain-type-meta mt-3 block text-muted-foreground"
          >
            {t("commentLabel")}
          </label>
          <textarea
            id={commentId}
            value={draft.comment}
            maxLength={WHATS_NEW_COMMENT_MAX}
            rows={2}
            placeholder={t("commentPlaceholder")}
            aria-invalid={draft.error || undefined}
            aria-describedby={describedBy}
            className="captain-input mt-1 min-h-11 w-full px-3 py-2 text-base"
            onChange={(event) => onComment(event.target.value)}
          />
          <p
            id={remainingId}
            data-testid={`whats-new-remaining-${update.id}`}
            className="captain-type-meta mt-1 text-muted-foreground"
          >
            {t("commentRemaining", { count: remaining })}
          </p>
          {draft.error ? (
            <p
              id={errorId}
              role="alert"
              className="mt-2 text-sm text-destructive"
            >
              {t("voteError")}
            </p>
          ) : null}
          <button
            type="button"
            data-testid={`whats-new-send-${update.id}`}
            className="captain-touch mt-2 inline-flex h-11 items-center rounded-full border border-border bg-background px-3 dark:bg-[var(--surface-2)] text-sm font-medium text-foreground"
            disabled={draft.saving}
            onClick={onSave}
          >
            {draft.error ? t("retry") : t("sendComment")}
          </button>
        </>
      ) : null}
    </div>
  );
}

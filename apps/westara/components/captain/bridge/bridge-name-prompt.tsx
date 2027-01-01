"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  DISPLAY_NAME_MAX_LENGTH,
  useSaveDisplayName,
} from "@/hooks/use-save-display-name";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { setNamePromptVisible } from "@/lib/captain/profile/name-prompt-visible-shared";

/** Answered in this visit: a cached page must not ask again. */
let answered = false;

/**
 * One quiet question for someone who signed up by email. The server decides
 * when it shows; a saved name or a no ends it on every device.
 */
export function BridgeNamePrompt() {
  const t = useTranslations("notices.namePrompt");
  const router = useRouter();
  const inputId = useId();
  const saveDisplayName = useSaveDisplayName();
  const { toastCaptainError } = useCaptainErrorToast();
  const [closed, setClosed] = useState(() => answered);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (closed) return;
    setNamePromptVisible(true);
    return () => setNamePromptVisible(false);
  }, [closed]);

  if (closed) return null;

  function close() {
    answered = true;
    setClosed(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    try {
      await saveDisplayName(name);
      close();
      router.refresh();
    } catch (error) {
      toastCaptainError(t("failed"), error);
    } finally {
      setSaving(false);
    }
  }

  function decline() {
    close();
    // A failed write only means the question returns on the next visit.
    void captainFetchJson("/api/settings/name-prompt", {
      method: "DELETE",
    }).catch(() => undefined);
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="flex items-start gap-2 rounded-xl border border-border/80 bg-card py-1.5 pr-1.5 pl-4"
      data-testid="name-prompt"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 pb-1.5 sm:pb-0">
        <label
          htmlFor={inputId}
          className="min-w-[12rem] flex-1 py-2 text-sm leading-snug text-card-foreground"
        >
          {t("label")}
        </label>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Input
            id={inputId}
            name="displayName"
            autoComplete="given-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            className="captain-input h-10 min-w-0 flex-1 sm:w-48"
          />
          <Button
            type="submit"
            variant="outline"
            className="captain-touch h-10"
            disabled={saving || !name.trim()}
          >
            {t("save")}
          </Button>
        </div>
      </div>
      <button
        type="button"
        className="captain-touch captain-focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        aria-label={t("decline")}
        onClick={decline}
      >
        <X className="size-4" aria-hidden />
      </button>
    </form>
  );
}

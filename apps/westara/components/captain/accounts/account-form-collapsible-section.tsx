"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";

export function AccountFormCollapsibleSection({
  title,
  open,
  onToggle,
  panelId,
  toggleShow,
  toggleHide,
  summary,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  panelId: string;
  toggleShow: string;
  toggleHide: string;
  summary: string | null;
  children: ReactNode;
}) {
  return (
    <div className="accounts-hub-section space-y-3 border-t border-border/40 pt-5">
      <button
        type="button"
        className={cn(
          "captain-touch captain-focus-ring flex min-h-11 w-full items-center gap-2 rounded-md py-2 text-left",
          "text-muted-foreground transition-colors hover:text-foreground",
        )}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <ChevronDown
          className={cn(
            "size-4 shrink-0 transition-transform duration-[var(--duration-captain-whisper)] ease-captain-calm",
            open ? "rotate-0" : "-rotate-90",
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 text-pretty">
          <span className="text-base font-medium text-foreground/90 sm:text-sm">
            {title}
          </span>
          <span className="captain-type-meta text-muted-foreground">
            {" "}
            · {open ? toggleHide : toggleShow}
          </span>
        </span>
      </button>
      {open || !summary ? null : (
        <p className={cn("pl-6", FIELD_HINT)}>{summary}</p>
      )}
      {open ? (
        <div id={panelId} className="space-y-4">
          {children}
        </div>
      ) : null}
    </div>
  );
}

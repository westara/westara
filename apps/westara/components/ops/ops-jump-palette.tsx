"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import type { OpsNavItemDef } from "@/lib/ops/ops-nav-shared";
import { OPS_NAV_GROUP_LABELS } from "@/lib/ops/ops-nav-shared";
import { cn } from "@/lib/utils";

type OpsJumpPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly OpsNavItemDef[];
};

/**
 * Minimal console jump palette (⌘K) — navigate Ops sections only.
 * Intentionally separate from product CommandPalette (no captain domain).
 *
 * Panel mounts only while open so query / selection reset without setState
 * in an effect (fresh state on each open).
 */
export function OpsJumpPalette({
  open,
  onOpenChange,
  items,
}: OpsJumpPaletteProps) {
  // Body scroll lock only — no React state here.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return <OpsJumpPalettePanel onOpenChange={onOpenChange} items={items} />;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function OpsJumpPalettePanel({
  onOpenChange,
  items,
}: {
  onOpenChange: (open: boolean) => void;
  items: readonly OpsNavItemDef[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const baseId = useId();
  const [query, setQuery] = useState("");
  const jumpSearch = useCaptainSearchQuery(query, { onDraft: setQuery });
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = jumpSearch.deferredQuery.trim().toLowerCase();
    if (!q) return [...items];
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q) ||
        OPS_NAV_GROUP_LABELS[item.group].toLowerCase().includes(q),
    );
  }, [items, jumpSearch.deferredQuery]);

  // Clamp when the list shrinks (filter / permission set) so Enter never no-ops.
  const safeActiveIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const activeOptionId =
    filtered.length > 0 ? `${baseId}-opt-${safeActiveIndex}` : undefined;

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(t);
  }, []);

  const go = useCallback(
    (href: string) => {
      onOpenChange(false);
      router.push(href);
    },
    [onOpenChange, router],
  );

  // Keyboard navigation + Tab focus trap within dialog.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
        return;
      }

      if (event.key === "Tab") {
        const root = dialogRef.current;
        if (!root) return;
        const focusables = Array.from(
          root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => !el.hasAttribute("disabled") && el.tabIndex !== -1);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (active === first || !root.contains(active)) {
            event.preventDefault();
            last?.focus();
          }
        } else if (active === last || !root.contains(active)) {
          event.preventDefault();
          first?.focus();
        }
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((i) =>
          filtered.length === 0 ? 0 : Math.min(i + 1, filtered.length - 1),
        );
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (event.key === "Enter") {
        const idx =
          filtered.length === 0
            ? 0
            : Math.min(activeIndex, filtered.length - 1);
        const item = filtered[idx];
        if (item) {
          event.preventDefault();
          go(item.href);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, activeIndex, go, onOpenChange]);

  // Keep active option scrolled into view.
  useEffect(() => {
    if (!activeOptionId) return;
    document
      .getElementById(activeOptionId)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeOptionId]);

  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-[var(--ops-overlay)] backdrop-blur-[2px]"
        aria-label="Close jump palette"
        tabIndex={-1}
        onClick={() => onOpenChange(false)}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Jump to Ops section"
        className="absolute left-1/2 top-[min(20vh,8rem)] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-elevated"
      >
        <div className="flex items-center gap-2 border-b border-[var(--ops-border)] px-3 py-2.5">
          <Search
            className="size-4 shrink-0 text-[var(--ops-muted)]"
            aria-hidden
          />
          <label htmlFor={`${baseId}-query`} className="sr-only">
            Jump to Ops section
          </label>
          <input
            ref={inputRef}
            id={`${baseId}-query`}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to…"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            autoComplete="off"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            className="captain-search-input captain-focus-ring h-9 min-w-0 flex-1 rounded-md bg-transparent px-1 text-base text-[var(--ops-fg)] outline-none placeholder:text-[var(--ops-muted)] focus-visible:ring-1 focus-visible:ring-[var(--ops-accent)] md:text-sm"
            {...jumpSearch.compositionProps}
          />
          <kbd className="hidden rounded border border-[var(--ops-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ops-muted)] sm:inline">
            esc
          </kbd>
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Ops sections"
          aria-busy={jumpSearch.hintPending || undefined}
          className="max-h-[min(50vh,20rem)] overflow-y-auto overscroll-contain p-1.5"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[var(--ops-muted)]">
              No matching section
            </p>
          ) : (
            filtered.map((item, index) => {
              const active = index === safeActiveIndex;
              const optionId = `${baseId}-opt-${index}`;
              return (
                <button
                  key={item.href}
                  id={optionId}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={cn(
                    "captain-focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors",
                    active
                      ? "bg-[var(--ops-active)] text-[var(--ops-fg)]"
                      : "text-[var(--ops-muted)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]",
                  )}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => go(item.href)}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-[var(--ops-fg)]">
                      {item.label}
                    </span>
                    <span className="block truncate text-xs text-[var(--ops-muted)]">
                      {item.hint}
                    </span>
                  </span>
                  {active ? (
                    <CornerDownLeft
                      className="size-3.5 shrink-0 text-[var(--ops-muted)]"
                      aria-hidden
                    />
                  ) : (
                    <span className="shrink-0 text-[10px] uppercase tracking-wide text-[var(--ops-muted)]">
                      {OPS_NAV_GROUP_LABELS[item.group]}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-[var(--ops-border)] px-3 py-2 text-[10px] text-[var(--ops-muted)]">
          <span>↑↓ navigate · ↵ open</span>
          <span className="font-mono">⌘K</span>
        </div>
      </div>
    </div>
  );
}

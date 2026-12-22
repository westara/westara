"use client";

import { X } from "lucide-react";
import {
  type CompositionEvent,
  type FocusEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Input } from "@/components/ui/input";
import {
  detectPlatformShortcutFlavor,
  platformSearchShortcutLabel,
} from "@/lib/captain/core/platform-shortcut-shared";
import { CAPTAIN_SEARCH_INPUT_PROPS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

const PANEL_GAP_PX = 6;
const PANEL_MIN_WIDTH_PX = 352;
const PANEL_GUTTER_PX = 12;

type AnchorBox = {
  top: number;
  left: number;
  width: number;
};

function measureAnchor(host: HTMLElement): AnchorBox {
  const rect = host.getBoundingClientRect();
  const available = Math.max(
    0,
    window.innerWidth - rect.left - PANEL_GUTTER_PX,
  );
  const width = Math.min(
    Math.max(rect.width, Math.min(PANEL_MIN_WIDTH_PX, available)),
    available,
  );
  return { top: rect.bottom, left: rect.left, width };
}

function useAnchorBox(host: HTMLElement): AnchorBox | null {
  const [box, setBox] = useState<AnchorBox | null>(null);

  useLayoutEffect(() => {
    const apply = () => {
      const next = measureAnchor(host);
      setBox((prev) =>
        prev &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.width === next.width
          ? prev
          : next,
      );
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(host);
    if (host.parentElement) observer.observe(host.parentElement);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [host]);

  return box;
}

/**
 * Results under the Übersicht command field. The field stays in the bar;
 * this panel only holds the list.
 */
export function CaptainBarSearchPanel({
  host,
  onClose,
  children,
}: {
  host: HTMLElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useAnchorBox(host);
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (host.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      onClose();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [host, onClose]);

  if (!box || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      id="captain-bar-search-panel"
      data-testid="captain-bar-search-panel"
      className="captain-bar-search-panel captain-command-palette"
      style={{
        top: box.top + PANEL_GAP_PX,
        left: box.left,
        width: box.width,
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

type CaptainBarSearchFieldProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  open: boolean;
  placeholder: string;
  ariaLabel: string;
  clearLabel: string;
  shortcutApple: string;
  shortcutOther: string;
  listboxId: string;
  activeOptionId?: string;
  onQueryChange: (value: string) => void;
  onClear: () => void;
  onFocus: () => void;
  onBlur: (event: FocusEvent<HTMLInputElement>) => void;
  onCompositionStart: () => void;
  onCompositionEnd: (event: CompositionEvent<HTMLInputElement>) => void;
};

/**
 * The Übersicht header command field. No magnifying glass — a short hint
 * (“Search”) and the shortcut chip are the affordance. Same 2.25rem rhythm
 * as the bar icons.
 */
export function CaptainBarSearchField({
  inputRef,
  query,
  open,
  placeholder,
  ariaLabel,
  clearLabel,
  shortcutApple,
  shortcutOther,
  listboxId,
  activeOptionId,
  onQueryChange,
  onClear,
  onFocus,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
}: CaptainBarSearchFieldProps) {
  const flavor = useSyncExternalStore(
    () => () => {},
    detectPlatformShortcutFlavor,
    () => "unknown" as const,
  );
  const shortcut =
    flavor === "unknown"
      ? null
      : platformSearchShortcutLabel(flavor, shortcutApple, shortcutOther);
  const hasQuery = query.trim().length > 0;

  return (
    <div className="captain-bar-search__control relative">
      <Input
        ref={inputRef}
        type="search"
        role="combobox"
        value={query}
        placeholder={placeholder}
        data-testid="captain-bar-search"
        data-open={open ? "true" : "false"}
        data-has-query={hasQuery ? "true" : "false"}
        className={cn(
          "captain-bar-search__input captain-input",
          "h-9 min-h-9 w-full text-sm shadow-none",
          "focus-visible:ring-0",
        )}
        {...CAPTAIN_SEARCH_INPUT_PROPS}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open ? activeOptionId : undefined}
        aria-autocomplete="list"
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      {hasQuery ? (
        <button
          type="button"
          className="captain-bar-search__clear captain-focus-ring"
          onClick={onClear}
          aria-label={clearLabel}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : shortcut ? (
        <kbd className="captain-bar-search__kbd captain-type-meta font-mono">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}

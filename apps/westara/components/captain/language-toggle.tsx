"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  PROFILE_POPUP_CONTENT_CLASS,
  PROFILE_POPUP_ITEM_CLASS,
  PROFILE_POPUP_TRIGGER_CLASS,
} from "@/components/captain/settings/profile-popup-shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { APP_REQUEST_LOCALE_OPTIONS } from "@/lib/i18n/app-request-locale-shared";
import {
  CAPTAIN_LOCALE_LABELS,
  CAPTAIN_LOCALES,
  type CaptainLocale,
  isCaptainLocale,
} from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type LanguageToggleProps = {
  className?: string;
  id?: string;
  /**
   * `default` — Profile popup (native names + check). Segmented chips wrap.
   * `marketing` — compact code trigger, full marketing catalog.
   */
  variant?: "default" | "marketing";
  /** A globe before the name, to be found without reading the language. */
  globe?: boolean;
};

/**
 * Language control.
 * Product surfaces use the full product catalog; auth chrome offers all marketing locales.
 */
export function LanguageToggle({
  className,
  id,
  variant = "default",
  globe = false,
}: LanguageToggleProps) {
  const t = useTranslations("profile.language");
  const { locale, appLocale, selectLocale, pending } = useCaptainLocale();
  const ariaLabel = t("ariaLabel");

  if (variant === "marketing") {
    return (
      <LocaleMenu
        className={className}
        options={APP_REQUEST_LOCALE_OPTIONS}
        value={appLocale}
        pending={pending}
        onSelect={(next) => {
          void selectLocale(next);
        }}
        ariaLabel={ariaLabel}
        trigger="code"
        globe={globe}
      />
    );
  }

  return (
    <ProductLocalePopup
      id={id}
      className={className}
      locale={locale}
      pending={pending}
      ariaLabel={ariaLabel}
      globe={globe}
      onSelect={(next) => {
        void selectLocale(next);
      }}
    />
  );
}

function LanguageGlobe() {
  return (
    <Globe
      className="size-4 shrink-0 text-muted-foreground"
      strokeWidth={1.5}
      aria-hidden
    />
  );
}

function ProductLocalePopup({
  id,
  className,
  locale,
  pending,
  ariaLabel,
  globe,
  onSelect,
}: {
  id?: string;
  className?: string;
  locale: CaptainLocale;
  pending: boolean;
  ariaLabel: string;
  globe: boolean;
  onSelect: (next: CaptainLocale) => void;
}) {
  const current = CAPTAIN_LOCALE_LABELS[locale];

  return (
    <div className={cn("inline-flex w-full min-w-0 sm:w-[14rem]", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={id}
          disabled={pending}
          aria-busy={pending || undefined}
          aria-label={`${ariaLabel}: ${current.label}`}
          className={PROFILE_POPUP_TRIGGER_CLASS}
        >
          {globe ? <LanguageGlobe /> : null}
          <span className="min-w-0 truncate" translate="no">
            {current.label}
          </span>
          <ChevronDown
            className="size-3.5 shrink-0 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={PROFILE_POPUP_CONTENT_CLASS}
        >
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(next) => {
              if (isCaptainLocale(next)) onSelect(next);
            }}
          >
            {CAPTAIN_LOCALES.map((mode) => (
              <DropdownMenuRadioItem
                key={mode}
                value={mode}
                className={PROFILE_POPUP_ITEM_CLASS}
              >
                <span translate="no">{CAPTAIN_LOCALE_LABELS[mode].label}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

type LocaleMenuOption<T extends string = string> = {
  code: T;
  nativeLabel: string;
  shortCode: string;
};

type LocaleMenuProps<T extends string> = {
  options: readonly LocaleMenuOption<T>[];
  value: T;
  pending: boolean;
  onSelect: (next: T) => void;
  ariaLabel: string;
  className?: string;
  id?: string;
  /** Compact chrome trigger (auth header). */
  trigger: "code";
  globe: boolean;
};

function selectedOptionIndex<T extends string>(
  options: readonly LocaleMenuOption<T>[],
  value: T,
): number {
  const index = options.findIndex((option) => option.code === value);
  return index >= 0 ? index : 0;
}

/**
 * Compact code trigger + native-name list (auth chrome).
 * Keyboard: ArrowUp/Down/Home/End, type-ahead, Enter/Space, Escape.
 * Press-down feedback; menu grows from the trigger; close is immediate.
 */
function LocaleMenu<T extends string>({
  options,
  value,
  pending,
  onSelect,
  ariaLabel,
  className,
  id,
  globe,
}: LocaleMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    selectedOptionIndex(options, value),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const current = options.find((option) => option.code === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const selected = optionRefs.current[selectedOptionIndex(options, value)];
    selected?.scrollIntoView({ block: "nearest" });
  }, [open, options, value]);

  function focusOption(index: number) {
    setActiveIndex(index);
    requestAnimationFrame(() => {
      optionRefs.current[index]?.focus();
    });
  }

  function openMenu(startIndex?: number) {
    const index = startIndex ?? selectedOptionIndex(options, value);
    setOpen(true);
    focusOption(index);
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (
      event.key === "ArrowDown" ||
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();
      openMenu();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(options.length - 1);
    }
  }

  function moveActive(delta: number) {
    const count = options.length;
    const next = (activeIndex + delta + count) % count;
    focusOption(next);
  }

  function focusByQuery(query: string) {
    const q = query.toLowerCase();
    const from = activeIndex + 1;
    const ordered = options
      .map((option, index) => ({ option, index }))
      .slice(from)
      .concat(
        options.slice(0, from).map((option, index) => ({ option, index })),
      );
    const match = ordered.find(
      ({ option }) =>
        option.nativeLabel.toLowerCase().startsWith(q) ||
        option.shortCode.toLowerCase().startsWith(q),
    );
    if (match) focusOption(match.index);
  }

  function onListKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(options.length - 1);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (
      event.key.length === 1 &&
      event.key !== " " &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      event.preventDefault();
      focusByQuery(event.key);
    }
  }

  function choose(next: T) {
    setOpen(false);
    onSelect(next);
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }

  if (!current) return null;

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-flex shrink-0", className)}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={cn(
          "marketing-header-icon-btn captain-touch captain-focus-ring",
          "min-w-[2.125rem] px-1.5 text-xs font-semibold tracking-wide",
          globe && "marketing-header-icon-btn--wide w-auto gap-1.5 px-2.5",
        )}
        aria-label={`${ariaLabel}: ${current.nativeLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          openMenu();
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        {globe ? <LanguageGlobe /> : null}
        {current.shortCode}
      </button>
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          tabIndex={-1}
          className={cn(
            "captain-locale-menu absolute right-0 top-[calc(100%+0.35rem)] z-[240]",
            "max-h-[min(18rem,70dvh)] min-w-[10.5rem] overflow-y-auto overscroll-contain",
            "rounded-lg border border-border/80 bg-card p-1 text-card-foreground shadow-lg",
          )}
          onKeyDown={onListKeyDown}
        >
          {options.map((option, index) => {
            const selected = option.code === value;
            return (
              <button
                key={option.code}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={activeIndex === index ? 0 : -1}
                className={cn(
                  "captain-focus-ring flex w-full items-center gap-2.5 rounded-md",
                  "min-h-11 px-3 py-2 text-left text-sm sm:min-h-10",
                  "hover:bg-muted/60 active:bg-muted/80",
                  selected
                    ? "bg-muted/40 font-medium text-card-foreground"
                    : "text-card-foreground/90",
                )}
                onClick={() => choose(option.code)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    choose(option.code);
                  }
                }}
              >
                <span
                  className="flex size-4 shrink-0 items-center justify-center"
                  aria-hidden
                >
                  {selected ? (
                    <Check
                      className="size-3.5 text-[var(--captain-gold-dim)]"
                      strokeWidth={2.25}
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1" translate="no">
                  {option.nativeLabel}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

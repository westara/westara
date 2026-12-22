"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";
import type { WatchlistPanelState } from "./use-watchlist-panel";

type WatchlistAddFormProps = Pick<
  WatchlistPanelState,
  | "copy"
  | "rows"
  | "addFormVisibleMobile"
  | "setAddOpen"
  | "handleAdd"
  | "symbolInputRef"
  | "symbol"
  | "setSymbol"
  | "assetClass"
  | "setAssetClass"
  | "notes"
  | "setNotes"
  | "saving"
>;

/** Mobile add toggle + add-symbol form (moved verbatim from WatchlistPanel). */
export function WatchlistAddForm({
  copy,
  rows,
  addFormVisibleMobile,
  setAddOpen,
  handleAdd,
  symbolInputRef,
  symbol,
  setSymbol,
  assetClass,
  setAssetClass,
  notes,
  setNotes,
  saving,
}: WatchlistAddFormProps) {
  return (
    <>
      {rows.length > 0 && !addFormVisibleMobile ? (
        <div className="radar-form-panel md:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(
              "captain-touch w-full gap-1.5 text-sm",
              CAPTAIN_TOOLBAR_CONTROL_CLASS,
            )}
            onClick={() => setAddOpen(true)}
            aria-label={copy.watchlist.addToggleAria}
            aria-expanded={false}
          >
            <Plus className="size-4" aria-hidden />
            {copy.watchlist.addToggle}
          </Button>
        </div>
      ) : null}

      <form
        onSubmit={handleAdd}
        className={cn(
          "radar-form-panel flex flex-col gap-3 sm:flex-row sm:items-end",
          rows.length > 0 && !addFormVisibleMobile && "max-md:hidden",
        )}
      >
        {rows.length > 0 ? (
          <div className="flex items-center justify-between gap-2 md:hidden">
            <p className="captain-type-label text-muted-foreground">
              {copy.watchlist.addToggle}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-touch size-10 p-0 text-muted-foreground"
              onClick={() => setAddOpen(false)}
              aria-label={copy.watchlist.hideAddAria}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        ) : null}
        <div className="flex-1 space-y-1">
          <label
            htmlFor="watchlist-symbol"
            className="captain-type-label text-muted-foreground"
          >
            {copy.watchlist.symbol}
          </label>
          <Input
            ref={symbolInputRef}
            id="watchlist-symbol"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder={copy.watchlist.symbolPlaceholder}
            className="captain-input h-10 font-mono uppercase"
            maxLength={24}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="watchlist-class"
            className="captain-type-label text-muted-foreground"
          >
            {copy.watchlist.assetClass}
          </label>
          <select
            id="watchlist-class"
            value={assetClass}
            onChange={(e) => setAssetClass(e.target.value)}
            className="captain-select h-10 w-full sm:w-36"
          >
            {copy.watchlist.assetClassOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1 space-y-1">
          <label
            htmlFor="watchlist-notes"
            className="captain-type-label text-muted-foreground"
          >
            {copy.watchlist.notes}
          </label>
          <Input
            id="watchlist-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={copy.watchlist.notesOptional}
            className="captain-input h-10"
            maxLength={200}
          />
        </div>
        <Button
          variant="gold"
          type="submit"
          size="sm"
          disabled={saving || !symbol.trim()}
          className={cn(
            "captain-touch w-full gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:w-auto",
            CAPTAIN_TOOLBAR_CONTROL_CLASS,
          )}
        >
          <Plus className="size-4" aria-hidden />
          {copy.watchlist.add}
        </Button>
      </form>
    </>
  );
}

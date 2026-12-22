"use client";

import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";

type LogbookTableBulkBarProps = {
  selectedCount: number;
  bulkDeleting: boolean;
  onBulkEditSelected: () => void;
  onClearSelection: () => void;
  onRequestBulkDelete: () => void;
};

export function LogbookTableBulkBar({
  selectedCount,
  bulkDeleting,
  onBulkEditSelected,
  onClearSelection,
  onRequestBulkDelete,
}: LogbookTableBulkBarProps) {
  const logbookCopy = useLogbookCopy();
  const formatLocale = useFormatLocale();

  if (selectedCount === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card/40 px-2 py-1.5">
      <span className="px-1 captain-type-meta font-mono tabular-nums text-muted-foreground">
        {logbookCopy.bulkBar.selected(selectedCount, formatLocale)}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onBulkEditSelected}
      >
        <Pencil className="size-3.5" aria-hidden />
        {logbookCopy.bulkBar.editIdentifiers}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClearSelection}
      >
        {logbookCopy.bulkBar.clear}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="captain-button-destructive gap-1.5"
        disabled={bulkDeleting}
        onClick={onRequestBulkDelete}
      >
        <Trash2 className="size-3.5" aria-hidden />
        {logbookCopy.bulkBar.deleteSelected}
      </Button>
    </div>
  );
}

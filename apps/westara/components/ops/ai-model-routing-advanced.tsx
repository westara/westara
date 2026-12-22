"use client";

import { ChevronDown, Link2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  isValidXaiModelIdFormat,
  type PlatformAiCatalogExtra,
  type PlatformAiRouting,
} from "@/lib/ops/platform-ai-routing-shared";
import { cn } from "@/lib/utils";

export function AiModelRoutingAdvanced({
  draft,
  open,
  onOpenChange,
  hasContent,
  onUpdate,
}: {
  draft: PlatformAiRouting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasContent: boolean;
  onUpdate: (updater: (prev: PlatformAiRouting) => PlatformAiRouting) => void;
}) {
  const [newAliasFrom, setNewAliasFrom] = useState("");
  const [newAliasTo, setNewAliasTo] = useState("");
  const [newExtraId, setNewExtraId] = useState("");
  const [newExtraLabel, setNewExtraLabel] = useState("");

  function addAlias() {
    const from = newAliasFrom.trim();
    const to = newAliasTo.trim();
    if (!isValidXaiModelIdFormat(from) || !isValidXaiModelIdFormat(to)) {
      toast.error("Invalid alias", {
        description: "Use model ids like grok-4.5 or my-legacy-id.",
      });
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      aliases: { ...prev.aliases, [from]: to },
    }));
    setNewAliasFrom("");
    setNewAliasTo("");
    onOpenChange(true);
  }

  function addCatalogExtra() {
    const id = newExtraId.trim();
    const label = newExtraLabel.trim() || id;
    if (!isValidXaiModelIdFormat(id)) {
      toast.error("Invalid model id", {
        description: "Letters, numbers, dots, hyphens, underscores only.",
      });
      return;
    }
    onUpdate((prev) => {
      if (prev.catalogExtras.some((e) => e.id === id)) return prev;
      const extra: PlatformAiCatalogExtra = { id, label };
      return {
        ...prev,
        catalogExtras: [...prev.catalogExtras, extra],
      };
    });
    setNewExtraId("");
    setNewExtraLabel("");
    onOpenChange(true);
  }

  return (
    <div className="rounded-lg border border-[var(--ops-border)]">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <Link2 className="size-3.5 text-[var(--ops-muted)]" aria-hidden />
          Aliases, catalog extras & notes
          {hasContent ? <StatusPill status="set" label="Set" /> : null}
        </span>
        <ChevronDown
          className={cn(
            "size-4 text-[var(--ops-muted)] transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-[var(--ops-border)] px-3 py-3">
          <div className="space-y-2">
            <h4 className="text-xs font-medium text-[var(--ops-fg)]">
              Legacy aliases
            </h4>
            <p className="text-[11px] text-[var(--ops-muted)]">
              Map retired names → live API ids (merged with built-ins like
              grok-4-heavy).
            </p>
            {Object.keys(draft.aliases).length > 0 ? (
              <ul className="space-y-1.5">
                {Object.entries(draft.aliases).map(([from, to]) => (
                  <li
                    key={from}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--ops-border)] px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-mono">
                      {from} <span className="text-[var(--ops-muted)]">→</span>{" "}
                      {to}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2"
                      onClick={() =>
                        onUpdate((prev) => {
                          const aliases = { ...prev.aliases };
                          delete aliases[from];
                          return { ...prev, aliases };
                        })
                      }
                    >
                      <Trash2 className="size-3" aria-hidden />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--ops-muted)]">
                No custom aliases.
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="alias-from" className="text-xs">
                  From
                </Label>
                <Input
                  id="alias-from"
                  value={newAliasFrom}
                  onChange={(e) => setNewAliasFrom(e.target.value)}
                  placeholder="legacy-id"
                  className="font-mono text-xs"
                  spellCheck={false}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="alias-to" className="text-xs">
                  To
                </Label>
                <Input
                  id="alias-to"
                  value={newAliasTo}
                  onChange={(e) => setNewAliasTo(e.target.value)}
                  placeholder="grok-4.5"
                  className="font-mono text-xs"
                  spellCheck={false}
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={addAlias}
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </Button>
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--ops-border)] pt-3">
            <h4 className="text-xs font-medium text-[var(--ops-fg)]">
              Catalog extras
            </h4>
            <p className="text-[11px] text-[var(--ops-muted)]">
              Future models for the picker — no code deploy.
            </p>
            {draft.catalogExtras.length > 0 ? (
              <ul className="space-y-1.5">
                {draft.catalogExtras.map((extra) => (
                  <li
                    key={extra.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--ops-border)] px-2.5 py-1.5 text-xs"
                  >
                    <span>
                      <span className="font-medium">{extra.label}</span>{" "}
                      <code className="font-mono text-[var(--ops-muted)]">
                        {extra.id}
                      </code>
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2"
                      onClick={() =>
                        onUpdate((prev) => ({
                          ...prev,
                          catalogExtras: prev.catalogExtras.filter(
                            (e) => e.id !== extra.id,
                          ),
                        }))
                      }
                    >
                      <Trash2 className="size-3" aria-hidden />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="extra-id" className="text-xs">
                  Model id
                </Label>
                <Input
                  id="extra-id"
                  value={newExtraId}
                  onChange={(e) => setNewExtraId(e.target.value)}
                  placeholder="grok-5"
                  className="font-mono text-xs"
                  spellCheck={false}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="extra-label" className="text-xs">
                  Label
                </Label>
                <Input
                  id="extra-label"
                  value={newExtraLabel}
                  onChange={(e) => setNewExtraLabel(e.target.value)}
                  placeholder="Grok 5"
                  className="text-xs"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={addCatalogExtra}
              >
                <Plus className="size-3.5" aria-hidden />
                Add
              </Button>
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--ops-border)] pt-3">
            <Label htmlFor="routing-notes" className="text-xs font-medium">
              Operator notes
            </Label>
            <Textarea
              id="routing-notes"
              value={draft.notes ?? ""}
              onChange={(e) =>
                onUpdate((prev) => ({
                  ...prev,
                  notes: e.target.value.slice(0, 2000) || null,
                }))
              }
              rows={2}
              placeholder="e.g. Pulse set to non-reasoning after 2026-07 xAI rename…"
              className="text-sm"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

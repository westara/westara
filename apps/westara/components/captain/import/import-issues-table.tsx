"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useImportCopy } from "@/hooks/use-import-copy";
import type { ImportValidationError } from "@/lib/captain/core/types";
import { cn } from "@/lib/utils";

type ImportIssuesTableProps = {
  errors: ImportValidationError[];
  warnings: string[];
  /** Hide the green "parser is clean" card when the file is blocked for another reason. */
  showClean?: boolean;
};

type IssueFilter = "all" | "blocking" | "warning";

export function ImportIssuesTable({
  errors,
  warnings,
  showClean = true,
}: ImportIssuesTableProps) {
  const copy = useImportCopy();
  const [filter, setFilter] = useState<IssueFilter>("all");

  const rows = useMemo(() => {
    const warningRows: ImportValidationError[] = warnings.map((message) => ({
      tab: copy.issues.workbookTab,
      row: 0,
      message,
      severity: "warning" as const,
    }));
    return [...errors, ...warningRows].filter((row) => {
      if (filter === "all") return true;
      if (filter === "blocking") return row.severity === "blocking";
      return row.severity === "warning" || row.severity === "info";
    });
  }, [copy.issues.workbookTab, errors, filter, warnings]);

  const severityBadge = (severity: ImportValidationError["severity"]) => {
    switch (severity) {
      case "blocking":
        return (
          <Badge
            variant="outline"
            className="border-[var(--captain-crimson)]/40 text-[var(--captain-crimson)]"
          >
            {copy.issues.severity.blocking}
          </Badge>
        );
      case "info":
        return <Badge variant="secondary">{copy.issues.severity.info}</Badge>;
      default:
        return (
          <Badge
            variant="outline"
            className="border-[var(--captain-gold)]/40 text-[var(--captain-gold)]"
          >
            {copy.issues.severity.warning}
          </Badge>
        );
    }
  };

  if (errors.length === 0 && warnings.length === 0) {
    if (!showClean) return null;
    return (
      <div className="rounded-xl border border-[hsl(142_76%_36%)]/25 bg-[hsl(142_76%_36%)]/5 px-4 py-3 text-sm text-[hsl(142_76%_50%)]">
        {copy.issues.clean}
      </div>
    );
  }

  return (
    <div id="import-issues" className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {copy.issues.filterOptions.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={filter === option.value ? "default" : "outline"}
            className={cn(
              "captain-touch capitalize",
              filter === option.value &&
                "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
            )}
            onClick={() => setFilter(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>

      <div className="fleet-table-shell max-h-64 overflow-auto rounded-xl">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-card/95 captain-type-label text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">
                {copy.issues.table.severity}
              </th>
              <th className="px-3 py-2 font-semibold">
                {copy.issues.table.sheet}
              </th>
              <th className="px-3 py-2 font-semibold">
                {copy.issues.table.row}
              </th>
              <th className="px-3 py-2 font-semibold">
                {copy.issues.table.issue}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-3 py-6 text-center text-muted-foreground"
                >
                  {copy.issues.emptyFilter}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={`${row.tab}-${row.row}-${row.field ?? ""}-${row.message}`}
                  className="border-t border-border/40"
                >
                  <td className="px-3 py-2 align-top">
                    {severityBadge(row.severity)}
                  </td>
                  <td className="px-3 py-2 align-top font-medium">{row.tab}</td>
                  <td className="px-3 py-2 align-top font-mono text-xs tabular-nums">
                    {row.row > 0 ? row.row : "—"}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <p>{row.message}</p>
                    {row.detail ? (
                      <p className="mt-1 captain-type-meta font-mono text-muted-foreground">
                        {row.detail}
                      </p>
                    ) : null}
                    {row.fix ? (
                      <p className="mt-1 captain-type-meta text-muted-foreground">
                        {copy.issues.fixPrefix(row.fix)}
                      </p>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

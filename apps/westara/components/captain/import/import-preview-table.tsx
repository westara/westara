"use client";

import { Label } from "@/components/ui/label";
import { useImportCopy } from "@/hooks/use-import-copy";
import {
  autoDetectColumnMapping,
  type CsvColumnMapping,
  type CsvColumnRole,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import { cn } from "@/lib/utils";

type ImportPreviewTableProps = {
  headers: string[];
  mapping: CsvColumnMapping;
  onMappingChange: (mapping: CsvColumnMapping) => void;
  sampleRows?: Record<string, string>[];
  className?: string;
};

export function ImportPreviewTable({
  headers,
  mapping,
  onMappingChange,
  sampleRows = [],
  className,
}: ImportPreviewTableProps) {
  const copy = useImportCopy();
  const detected = autoDetectColumnMapping(headers);

  const updateRole = (role: CsvColumnRole, header: string) => {
    const next = { ...mapping, [role]: header || undefined };
    if (!header) delete next[role];
    onMappingChange(next);
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div>
        <p className="text-sm font-medium">{copy.columnMapper.title}</p>
        <p className="captain-type-meta text-muted-foreground">
          {copy.columnMapper.description}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {copy.columnMapper.roles.map(({ role, label }) => (
          <div key={role} className="space-y-1.5">
            <Label htmlFor={`map-${role}`}>{label}</Label>
            <select
              id={`map-${role}`}
              className="captain-touch h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={mapping[role] ?? detected[role] ?? ""}
              onChange={(event) => updateRole(role, event.target.value)}
            >
              <option value="">{copy.columnMapper.notMapped}</option>
              {headers.map((header) => (
                <option key={header} value={header}>
                  {header}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {sampleRows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border/60">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-muted/40">
              <tr>
                {headers.map((header) => (
                  <th key={header} className="px-2 py-2 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sampleRows.slice(0, 5).map((row) => (
                <tr
                  key={headers.map((header) => row[header] ?? "").join("|")}
                  className="border-t border-border/40"
                >
                  {headers.map((header) => (
                    <td key={header} className="px-2 py-1.5 tabular-nums">
                      {row[header] ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

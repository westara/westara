/**
 * Canonical Lucide icons for data transfer menu actions.
 *
 * - Import → data into Westara (bank CSV, year-end history, broker files)
 * - Export → data out of Westara (CSV / PDF / full account download)
 *
 * lucide-react@1.21 has `Import` but no `Export` icon. Use `FileOutput` as the
 * export twin so menus stay a clear matched pair (never Upload/Download swap).
 * Drop zones may still use Upload as a file-pick affordance.
 */
import { FileOutput, Import } from "lucide-react";

export const CaptainExportIcon = FileOutput;
export const CaptainImportIcon = Import;

/** Attachment name for the Datenexport (DSGVO) download. */
export function captainDataExportFilename(now = new Date()): string {
  return `westara-datenexport-${now.toISOString().slice(0, 10)}.zip`;
}

/**
 * Same pre-load gate as the marketing loader: GPC, Do Not Track, opt-out marker.
 * Storage errors do not count as opt-out.
 */
export function umamiMeasurementAllowed(signals: {
  globalPrivacyControl: boolean;
  doNotTrack: string | number | null | undefined;
  optOutMarker: string | null;
}): boolean {
  if (signals.globalPrivacyControl) return false;
  const dnt = signals.doNotTrack;
  if (dnt === "1" || dnt === 1 || dnt === "yes") return false;
  if (signals.optOutMarker != null && signals.optOutMarker !== "") return false;
  return true;
}

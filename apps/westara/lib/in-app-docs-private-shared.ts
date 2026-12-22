/** Public build: every bundled in-app doc is in the ops catalog. */

export type PrivateInAppDoc = { id: string; repoPath: string };

export function privateInAppDocs(): PrivateInAppDoc[] {
  return [];
}

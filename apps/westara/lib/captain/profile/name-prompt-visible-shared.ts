/**
 * Whether the name question is on screen. Home shows one quiet line at a time,
 * so the passkey offer waits until this one is answered.
 */
let visible = false;
const listeners = new Set<() => void>();

export function setNamePromptVisible(next: boolean): void {
  if (visible === next) return;
  visible = next;
  for (const listener of listeners) listener();
}

export const readNamePromptVisible = (): boolean => visible;
export const readNamePromptVisibleServer = (): boolean => false;

export function subscribeNamePromptVisible(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

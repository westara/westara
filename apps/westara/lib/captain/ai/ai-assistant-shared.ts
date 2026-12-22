/** Client-safe AI assistant types. */

export type AiChatMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  /**
   * Written server-side on every stored message since P0: true when the thread
   * had a turn whose scope included other people's data (sticky per thread).
   * Missing (thread from before P0) counts as true — fail closed. The member's
   * own xAI key is never used for such a thread.
   */
  householdScope?: boolean;
};

export type AiConversationContextCache = {
  systemContext: string;
  contextFingerprint: string;
  contextMode: string;
  contextYear: number | null;
  contextMonth: number | null;
};

export type AiConversationSummary = {
  id: string;
  title: string | null;
  messages: AiChatMessage[];
  updatedAt: string;
  contextCache?: AiConversationContextCache | null;
};

export const ASK_WESTARA_DISCLOSURE_STORAGE_KEY = "westara-ask-disclosure-v1";

export function readAskWestaraDisclosureAck(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(ASK_WESTARA_DISCLOSURE_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function writeAskWestaraDisclosureAck(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASK_WESTARA_DISCLOSURE_STORAGE_KEY, "1");
  } catch {
    /* private mode */
  }
}

/** @deprecated UI uses the shared short line (`aiShared.*`) — EN fallback only. */
export const AI_DISCLAIMER = "Not financial advice";

export const AI_MAX_MESSAGES_PER_REQUEST = 40;
export const AI_MAX_MESSAGE_CHARS = 8_000;
export const AI_MAX_TOTAL_CHARS = 48_000;

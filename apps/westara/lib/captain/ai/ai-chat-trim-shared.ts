/** Trim long chat histories before sending to Grok — flat input token growth. */

export const AI_CHAT_KEEP_RECENT_MESSAGES = 12;
export const AI_CHAT_SUMMARY_MAX_CHARS = 1_200;

export type TrimChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export function trimChatMessagesForModel<T extends TrimChatMessage>(
  messages: T[],
): T[] {
  if (messages.length <= AI_CHAT_KEEP_RECENT_MESSAGES) {
    return messages;
  }

  const older = messages.slice(0, -AI_CHAT_KEEP_RECENT_MESSAGES);
  const recent = messages.slice(-AI_CHAT_KEEP_RECENT_MESSAGES);
  const summaryParts: string[] = [];
  let chars = 0;

  for (const message of older) {
    const line = `${message.role}: ${message.content.trim()}`;
    if (!line.trim()) continue;
    if (chars + line.length > AI_CHAT_SUMMARY_MAX_CHARS) break;
    summaryParts.push(line);
    chars += line.length;
  }

  if (summaryParts.length === 0) {
    return recent;
  }

  const summaryMessage = {
    role: "user" as const,
    content: `[Earlier conversation summary — ${older.length} messages omitted]\n${summaryParts.join("\n")}`,
  };

  return [summaryMessage as T, ...recent];
}

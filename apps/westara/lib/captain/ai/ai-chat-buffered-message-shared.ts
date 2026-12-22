import type { CaptainLocale } from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

export function askBufferedTurnInterruptedMessage(
  locale: CaptainLocale,
): string {
  const messages = productMessagesForLocale(locale);
  const text = messages.aiChat.bufferedTurnInterrupted;
  return typeof text === "string" && text.trim()
    ? text
    : productMessagesForLocale("en").aiChat.bufferedTurnInterrupted;
}

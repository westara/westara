import "server-only";

import { createXai } from "@ai-sdk/xai";
import {
  type LanguageModel,
  type LanguageModelMiddleware,
  wrapLanguageModel,
} from "ai";

import { redactXaiPrompt } from "@/lib/captain/ai/xai-prompt-redact-shared";

/**
 * Redacts IBANs in the whole prompt (system, messages, tool calls and
 * results) and forces `providerOptions.xai.store = false` on every call, after any
 * per-call options. The xAI Responses API otherwise stores each request and
 * response for 30 days (docs.x.ai "Generate Text"). Westara never uses
 * `previous_response_id`, so no call needs server-side state.
 */
export const xaiNoStoreMiddleware: LanguageModelMiddleware = {
  specificationVersion: "v4",
  transformParams: async ({ params }) => ({
    ...params,
    // Legal L-66: no valid IBAN leaves the app in any message part.
    prompt: redactXaiPrompt(params.prompt),
    providerOptions: {
      ...params.providerOptions,
      xai: { ...params.providerOptions?.xai, store: false },
    },
  }),
};

/**
 * xAI / Grok vendor adapter — the only app module that constructs the xAI provider.
 * Domain services and API routes call this instead of importing `@ai-sdk/xai` directly.
 * Returns Responses API models (same endpoint as `xai(modelId)`) with
 * {@link xaiNoStoreMiddleware} applied.
 */
export function createCaptainXaiProvider(
  apiKey: string,
): (modelId: string) => LanguageModel {
  const provider = createXai({ apiKey });
  return (modelId: string) =>
    wrapLanguageModel({
      model: provider.responses(modelId),
      middleware: xaiNoStoreMiddleware,
    });
}

import { APICallError, LoadAPIKeyError } from "ai";

import { classifyAiClientError } from "@/lib/captain/ai/ai-client-error-shared";
import {
  classifyXaiErrorMessage,
  xaiErrorGuidance,
} from "@/lib/captain/integrations/xai-integration-shared";

/** Safe, actionable client message for AI stream failures (no secrets). */
export function formatAiStreamError(error: unknown): string {
  return xaiErrorGuidance(classifyAiStreamError(error)).message;
}

export function classifyAiStreamError(error: unknown) {
  if (error == null) return classifyXaiErrorMessage("");

  if (typeof error === "string") {
    return classifyAiClientError(error);
  }

  if (LoadAPIKeyError.isInstance(error)) {
    return classifyXaiErrorMessage("No xAI API key configured");
  }

  if (APICallError.isInstance(error)) {
    const data = error.data as { code?: string; error?: string } | undefined;
    const body = error.responseBody ?? "";
    if (
      error.statusCode === 410 ||
      body.includes("Live search is deprecated") ||
      error.message === "Gone"
    ) {
      return classifyXaiErrorMessage("Live search is deprecated");
    }
    if (data?.code === "permission-denied") {
      return classifyXaiErrorMessage("permission-denied: no credits");
    }
    if (error.statusCode === 401) {
      return classifyXaiErrorMessage("Incorrect API key");
    }
    if (error.statusCode === 403) {
      return classifyXaiErrorMessage(
        data?.error ?? "permission-denied: forbidden",
      );
    }
    if (error.message) {
      return classifyAiClientError(error.message);
    }
  }

  if (error instanceof Error && error.message) {
    return classifyAiClientError(error.message);
  }

  return classifyXaiErrorMessage("");
}

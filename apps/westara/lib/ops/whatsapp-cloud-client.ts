import "server-only";

import { logger } from "@/lib/logger";
import {
  buildWhatsAppCloudRequest,
  readWhatsAppCloudConfig,
  type WhatsAppCloudConfig,
  type WhatsAppTemplateMessage,
} from "@/lib/ops/whatsapp-cloud-shared";

/** Sole caller of the WhatsApp Cloud API. */

export function getWhatsAppCloudConfig(): WhatsAppCloudConfig | null {
  return readWhatsAppCloudConfig(process.env);
}

export async function sendWhatsAppTemplate(
  message: WhatsAppTemplateMessage,
): Promise<{ ok: true } | { ok: false; configured: boolean; error: string }> {
  const config = getWhatsAppCloudConfig();
  if (!config) {
    return {
      ok: false,
      configured: false,
      error: "WhatsApp is not set up on this deployment",
    };
  }

  const request = buildWhatsAppCloudRequest(config, message);
  if (!request) {
    return {
      ok: false,
      configured: true,
      error: "WhatsApp message was rejected before send",
    };
  }

  try {
    const response = await fetch(request.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      const body = await response.text();
      logger.warn("whatsapp.send_failed", {
        status: response.status,
        template: message.templateName,
        body: body.slice(0, 300),
      });
      return {
        ok: false,
        configured: true,
        error: "WhatsApp did not accept the message",
      };
    }
    return { ok: true };
  } catch (err) {
    logger.warn("whatsapp.send_error", {
      template: message.templateName,
      error: err instanceof Error ? err.message : "unknown",
    });
    return {
      ok: false,
      configured: true,
      error: "WhatsApp could not be reached",
    };
  }
}

/**
 * WhatsApp Cloud API request shape. No token, no network.
 * The template itself is approved in WhatsApp Manager.
 * The URL button prefix (app origin + path) is part of that template.
 * This payload only sends the dynamic suffix.
 */

const TEMPLATE_NAME = /^[a-z0-9_]{1,64}$/;
const LANGUAGE_CODE = /^[a-z]{2}(?:_[A-Z]{2})?$/;
const GRAPH_VERSION = /^v\d+\.\d+$/;
const PHONE_NUMBER_ID = /^\d{6,20}$/;
const URL_SUFFIX = /^[A-Za-z0-9_-]{8,128}$/;

export type WhatsAppCloudConfig = {
  accessToken: string;
  phoneNumberId: string;
  graphVersion: string;
  alertTemplate: string;
  alertTemplateLang: string;
  confirmTemplate: string;
  confirmTemplateLang: string;
};

export type WhatsAppCloudEnv = {
  [key: string]: string | undefined;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_GRAPH_VERSION?: string;
  WHATSAPP_ALERT_TEMPLATE?: string;
  WHATSAPP_ALERT_TEMPLATE_LANG?: string;
  WHATSAPP_CONFIRM_TEMPLATE?: string;
  WHATSAPP_CONFIRM_TEMPLATE_LANG?: string;
};

export type WhatsAppTemplateMessage = {
  toDigits: string;
  templateName: string;
  languageCode: string;
  bodyParameters: string[];
  urlButtonSuffix: string;
};

function clean(value: string | undefined): string {
  return value?.trim() ?? "";
}

/** Meta template parameters reject newlines and long space runs. */
export function sanitizeWhatsAppTemplateParam(value: string, max = 80): string {
  const cleaned = value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {5,}/g, "    ")
    .trim()
    .slice(0, max);
  return cleaned || "—";
}

export function readWhatsAppCloudConfig(
  env: WhatsAppCloudEnv,
): WhatsAppCloudConfig | null {
  const accessToken = clean(env.WHATSAPP_ACCESS_TOKEN);
  const phoneNumberId = clean(env.WHATSAPP_PHONE_NUMBER_ID);
  const alertTemplate = clean(env.WHATSAPP_ALERT_TEMPLATE);
  const confirmTemplate = clean(env.WHATSAPP_CONFIRM_TEMPLATE);
  if (
    !accessToken ||
    accessToken.length > 4096 ||
    /\s/.test(accessToken) ||
    !PHONE_NUMBER_ID.test(phoneNumberId) ||
    !TEMPLATE_NAME.test(alertTemplate) ||
    !TEMPLATE_NAME.test(confirmTemplate)
  ) {
    return null;
  }

  const graphVersion = clean(env.WHATSAPP_GRAPH_VERSION) || "v23.0";
  const alertTemplateLang = clean(env.WHATSAPP_ALERT_TEMPLATE_LANG) || "en";
  const confirmTemplateLang = clean(env.WHATSAPP_CONFIRM_TEMPLATE_LANG) || "en";
  if (
    !GRAPH_VERSION.test(graphVersion) ||
    !LANGUAGE_CODE.test(alertTemplateLang) ||
    !LANGUAGE_CODE.test(confirmTemplateLang)
  ) {
    return null;
  }

  return {
    accessToken,
    phoneNumberId,
    graphVersion,
    alertTemplate,
    alertTemplateLang,
    confirmTemplate,
    confirmTemplateLang,
  };
}

export function buildWhatsAppCloudRequest(
  config: Pick<WhatsAppCloudConfig, "phoneNumberId" | "graphVersion">,
  message: WhatsAppTemplateMessage,
): { url: string; body: Record<string, unknown> } | null {
  if (!/^\d{8,15}$/.test(message.toDigits)) return null;
  if (!TEMPLATE_NAME.test(message.templateName)) return null;
  if (!LANGUAGE_CODE.test(message.languageCode)) return null;
  if (!URL_SUFFIX.test(message.urlButtonSuffix)) return null;

  const components: Record<string, unknown>[] = [];
  if (message.bodyParameters.length > 0) {
    components.push({
      type: "body",
      parameters: message.bodyParameters.map((text) => ({
        type: "text",
        text: sanitizeWhatsAppTemplateParam(text),
      })),
    });
  }
  components.push({
    type: "button",
    sub_type: "url",
    index: "0",
    parameters: [{ type: "text", text: message.urlButtonSuffix }],
  });

  return {
    url: `https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`,
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: message.toDigits,
      type: "template",
      template: {
        name: message.templateName,
        language: { code: message.languageCode },
        components,
      },
    },
  };
}

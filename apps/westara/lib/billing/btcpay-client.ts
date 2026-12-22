import "server-only";

import { unwrapBtcpayPaymentMethodsPayload } from "@/lib/billing/btcpay-shared";
import { requireBtcpayConfig } from "@/lib/billing/config";
import { logger } from "@/lib/logger";

/**
 * BTCPay Server Greenfield vendor adapter — sole module that talks to BTCPay HTTP API.
 * Domain/capability code must not fetch BTCPay URLs directly.
 */

export type BtcpayCreateInvoiceInput = {
  amount: string;
  currency: string;
  orderId?: string;
  metadata?: Record<string, string | number | boolean | null>;
  redirectUrl?: string;
  notificationUrl?: string;
};

export type BtcpayInvoice = {
  id: string;
  checkoutLink: string | null;
  status: string;
  amount: string | null;
  currency: string | null;
  metadata: Record<string, unknown> | null;
};

export class BtcpayClientError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "BtcpayClientError";
  }
}

async function btcpayFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const { baseUrl, storeId, apiKey } = requireBtcpayConfig();
  const url = path.startsWith("http")
    ? path
    : `${baseUrl}/api/v1/stores/${storeId}${path.startsWith("/") ? path : `/${path}`}`;

  return fetch(url, {
    ...init,
    headers: {
      Authorization: `token ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

function mapInvoice(raw: Record<string, unknown>): BtcpayInvoice {
  const checkoutLink =
    typeof raw.checkoutLink === "string"
      ? raw.checkoutLink
      : typeof raw.checkoutLink === "object" &&
          raw.checkoutLink &&
          "link" in (raw.checkoutLink as object)
        ? String((raw.checkoutLink as { link?: string }).link ?? "")
        : null;

  return {
    id: String(raw.id ?? ""),
    checkoutLink: checkoutLink || null,
    status: String(raw.status ?? "New"),
    amount: raw.amount != null ? String(raw.amount) : null,
    currency: raw.currency != null ? String(raw.currency) : null,
    metadata:
      raw.metadata && typeof raw.metadata === "object"
        ? (raw.metadata as Record<string, unknown>)
        : null,
  };
}

export async function createBtcpayInvoice(
  input: BtcpayCreateInvoiceInput,
): Promise<BtcpayInvoice> {
  const body: Record<string, unknown> = {
    amount: input.amount,
    currency: input.currency,
    metadata: {
      ...(input.orderId ? { orderId: input.orderId } : {}),
      ...(input.metadata ?? {}),
    },
    checkout: {
      lazyPaymentMethods: false,
      ...(input.redirectUrl
        ? {
            redirectURL: input.redirectUrl,
            redirectAutomatically: true,
          }
        : {}),
    },
  };
  if (input.notificationUrl) {
    body.notificationURL = input.notificationUrl;
  }

  const res = await btcpayFetch("/invoices", {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    logger.error("btcpay.invoice.create_failed", {
      status: res.status,
      body: text.slice(0, 400),
    });
    throw new BtcpayClientError(
      res.status === 401 || res.status === 403
        ? "BTCPAY_AUTH_FAILED"
        : "BTCPAY_CREATE_INVOICE_FAILED",
      res.status,
    );
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const invoice = mapInvoice(raw);
  if (!invoice.id) {
    throw new BtcpayClientError("BTCPAY_CREATE_INVOICE_FAILED");
  }
  return invoice;
}

/**
 * Greenfield payment methods for an invoice (BIP21 / Lightning URIs).
 * Used by the in-app pay surface — never expose the raw payload to UI.
 */
export async function listBtcpayInvoicePaymentMethods(
  invoiceId: string,
): Promise<Record<string, unknown>[]> {
  const id = invoiceId.trim();
  if (!id) return [];

  const res = await btcpayFetch(
    `/invoices/${encodeURIComponent(id)}/payment-methods`,
    { method: "GET" },
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    logger.warn("btcpay.invoice.payment_methods_failed", {
      status: res.status,
      invoiceId: id,
      body: text.slice(0, 200),
    });
    throw new BtcpayClientError("BTCPAY_PAYMENT_METHODS_FAILED", res.status);
  }

  const raw: unknown = await res.json();
  const rows = unwrapBtcpayPaymentMethodsPayload(raw);
  return rows.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item),
  );
}

/** Activate a lazy Greenfield payment method so destination/QR exist. */
export async function activateBtcpayInvoicePaymentMethod(
  invoiceId: string,
  paymentMethodId: string,
): Promise<boolean> {
  const id = invoiceId.trim();
  const methodId = paymentMethodId.trim();
  if (!id || !methodId) return false;

  const res = await btcpayFetch(
    `/invoices/${encodeURIComponent(id)}/payment-methods/${encodeURIComponent(methodId)}/activate`,
    { method: "POST" },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    logger.warn("btcpay.invoice.activate_method_failed", {
      status: res.status,
      invoiceId: id,
      paymentMethodId: methodId,
      body: text.slice(0, 200),
    });
    return false;
  }
  return true;
}

export async function getBtcpayInvoice(
  invoiceId: string,
): Promise<BtcpayInvoice | null> {
  const id = invoiceId.trim();
  if (!id) return null;

  const res = await btcpayFetch(`/invoices/${encodeURIComponent(id)}`, {
    method: "GET",
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    logger.error("btcpay.invoice.get_failed", {
      status: res.status,
      invoiceId: id,
      body: text.slice(0, 400),
    });
    throw new BtcpayClientError("BTCPAY_GET_INVOICE_FAILED", res.status);
  }

  const raw = (await res.json()) as Record<string, unknown>;
  return mapInvoice(raw);
}

/**
 * Best-effort invalidate an orphan remote invoice (e.g. lost the open-invoice race).
 * Does not throw — callers log and continue with the winning local invoice.
 */
export async function markBtcpayInvoiceInvalid(
  invoiceId: string,
): Promise<boolean> {
  const id = invoiceId.trim();
  if (!id) return false;

  try {
    const res = await btcpayFetch(
      `/invoices/${encodeURIComponent(id)}/status`,
      {
        method: "POST",
        body: JSON.stringify({ status: "Invalid" }),
      },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      logger.warn("btcpay.invoice.invalidate_failed", {
        status: res.status,
        invoiceId: id,
        body: text.slice(0, 200),
      });
      return false;
    }
    return true;
  } catch (error) {
    logger.warn("btcpay.invoice.invalidate_error", {
      invoiceId: id,
      error: error instanceof Error ? error.message : "unknown",
    });
    return false;
  }
}

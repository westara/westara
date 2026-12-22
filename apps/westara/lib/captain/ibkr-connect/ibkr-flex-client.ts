import "server-only";

import { createHash } from "node:crypto";
import { ibkrFlexSendPaceWaitMs } from "@/lib/captain/ibkr-connect/ibkr-flex-pace-shared";
import {
  IBKR_FLEX_PINNED_HOST,
  ibkrFlexRedirectDecision,
  isPinnedIbkrFlexUrl,
} from "@/lib/captain/ibkr-connect/ibkr-flex-url-shared";
import {
  isIbkrFlexErrorXml,
  isIbkrFlexStatementXml,
  mapIbkrFlexVendorError,
  parseIbkrFlexSendResponse,
} from "@/lib/captain/ibkr-connect/ibkr-flex-xml-shared";
import { logger } from "@/lib/logger";

export { IBKR_FLEX_PINNED_HOST, isPinnedIbkrFlexUrl };

const FLEX_ORIGIN = `https://${IBKR_FLEX_PINNED_HOST}`;
const FLEX_BASE = `${FLEX_ORIGIN}/AccountManagement/FlexWebService`;
const FLEX_VERSION = "3";
const USER_AGENT = "Westara/1 Node.js/20";
const FLEX_MAX_REDIRECTS = 5;
const FLEX_FETCH_TIMEOUT_MS = 20_000;

const sendPaceByToken = new Map<string, number[]>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function paceIbkrFlexSendRequest(token: string): Promise<void> {
  const key = createHash("sha256").update(token).digest("hex");
  const paced = ibkrFlexSendPaceWaitMs({
    nowMs: Date.now(),
    recentSendMs: sendPaceByToken.get(key) ?? [],
  });
  if (paced.waitMs > 0) await sleep(paced.waitMs);
  sendPaceByToken.set(key, paced.nextStamps);
}

function redactFlexUrl(url: string): string {
  return url.replace(/([?&]t=)[^&]*/gi, "$1REDACTED");
}

async function flexGet(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop <= FLEX_MAX_REDIRECTS; hop += 1) {
    if (!isPinnedIbkrFlexUrl(current)) {
      throw new Error("FLEX_HOST_REJECTED");
    }
    let response: Response;
    try {
      response = await fetch(current, {
        method: "GET",
        headers: {
          Accept: "application/xml,text/xml,*/*",
          "User-Agent": USER_AGENT,
        },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(FLEX_FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      if (
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError")
      ) {
        logger.warn("ibkr_connect.flex_timeout", {
          path: redactFlexUrl(current),
        });
        throw new Error("STATEMENT_NOT_READY");
      }
      throw err;
    }
    const decision = ibkrFlexRedirectDecision({
      requestUrl: current,
      status: response.status,
      location: response.headers.get("location"),
    });
    if (decision.kind === "follow") {
      current = decision.url;
      continue;
    }
    if (decision.kind === "reject") {
      logger.warn("ibkr_connect.flex_redirect_rejected", {
        status: response.status,
        path: redactFlexUrl(current),
      });
      throw new Error("FLEX_HOST_REJECTED");
    }
    const text = await response.text();
    if (!response.ok) {
      logger.warn("ibkr_connect.flex_http", {
        status: response.status,
        path: redactFlexUrl(current),
      });
      if (response.status === 429) throw new Error("RATE_LIMITED");
      throw new Error("TOKEN_INVALID");
    }
    return text;
  }
  throw new Error("FLEX_HOST_REJECTED");
}

function sendRequestUrl(input: {
  token: string;
  queryId: string;
  periodDays?: number;
  fd?: string;
  td?: string;
}): string {
  const params = new URLSearchParams({
    t: input.token,
    q: input.queryId,
    v: FLEX_VERSION,
  });
  if (input.fd && input.td) {
    params.set("fd", input.fd);
    params.set("td", input.td);
  } else if (input.periodDays != null) {
    params.set("p", String(input.periodDays));
  }
  return `${FLEX_BASE}/SendRequest?${params.toString()}`;
}

function getStatementUrl(token: string, referenceCode: string): string {
  const params = new URLSearchParams({
    t: token,
    q: referenceCode,
    v: FLEX_VERSION,
  });
  return `${FLEX_BASE}/GetStatement?${params.toString()}`;
}

export async function sendIbkrFlexRequest(input: {
  token: string;
  queryId: string;
  periodDays?: number;
  fd?: string;
  td?: string;
}): Promise<string> {
  await paceIbkrFlexSendRequest(input.token);
  const xml = await flexGet(sendRequestUrl(input));
  const parsed = parseIbkrFlexSendResponse(xml);
  if (!parsed.ok) {
    throw new Error(
      mapIbkrFlexVendorError(parsed.errorCode, parsed.errorMessage),
    );
  }
  if (!parsed.referenceCode) throw new Error("TOKEN_INVALID");
  return parsed.referenceCode;
}

export async function getIbkrFlexStatement(input: {
  token: string;
  referenceCode: string;
  attempts?: number;
}): Promise<string> {
  const attempts = input.attempts ?? 8;
  let last = "";
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, Math.min(8000, 800 * 2 ** (i - 1)));
      });
    }
    last = await flexGet(getStatementUrl(input.token, input.referenceCode));
    if (isIbkrFlexStatementXml(last) && !isIbkrFlexErrorXml(last)) {
      return last;
    }
    if (isIbkrFlexErrorXml(last)) {
      const parsed = parseIbkrFlexSendResponse(last);
      const code = mapIbkrFlexVendorError(
        parsed.errorCode,
        parsed.errorMessage,
      );
      if (code === "STATEMENT_NOT_READY") continue;
      throw new Error(code);
    }
  }
  throw new Error("STATEMENT_NOT_READY");
}

export async function fetchIbkrFlexStatement(input: {
  token: string;
  queryId: string;
  periodDays?: number;
  fd?: string;
  td?: string;
}): Promise<string> {
  const referenceCode = await sendIbkrFlexRequest(input);
  return getIbkrFlexStatement({
    token: input.token,
    referenceCode,
  });
}

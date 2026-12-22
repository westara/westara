/**
 * Minimal Flex XML helpers — no extra parser dependency.
 * Attribute-heavy IBKR tags + SendRequest element text.
 */

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function parseXmlAttributes(
  openTagInner: string,
): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null = re.exec(openTagInner);
  while (match) {
    const key = match[1] ?? "";
    const raw = match[2] ?? match[3] ?? "";
    if (key) attrs[key] = decodeXmlEntities(raw);
    match = re.exec(openTagInner);
  }
  return attrs;
}

export function findXmlTagAttrs(
  xml: string,
  tag: string,
): Record<string, string>[] {
  const re = new RegExp(`<${tag}\\b([^>]*)\\/?>`, "gi");
  const out: Record<string, string>[] = [];
  let match: RegExpExecArray | null = re.exec(xml);
  while (match) {
    out.push(parseXmlAttributes(match[1] ?? ""));
    match = re.exec(xml);
  }
  return out;
}

export function xmlElementText(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*>([^<]*)</${tag}>`, "i");
  const hit = xml.match(re);
  if (!hit?.[1]) return null;
  const value = decodeXmlEntities(hit[1].trim());
  return value.length > 0 ? value : null;
}

export type IbkrFlexSendResponse = {
  ok: boolean;
  referenceCode: string | null;
  url: string | null;
  errorCode: string | null;
  errorMessage: string | null;
};

export function parseIbkrFlexSendResponse(xml: string): IbkrFlexSendResponse {
  const status = (xmlElementText(xml, "Status") ?? "").trim().toLowerCase();
  const referenceCode = xmlElementText(xml, "ReferenceCode");
  const url = xmlElementText(xml, "Url");
  const errorCode = xmlElementText(xml, "ErrorCode");
  const errorMessage = xmlElementText(xml, "ErrorMessage");
  return {
    ok: status === "success" && Boolean(referenceCode),
    referenceCode,
    url,
    errorCode,
    errorMessage,
  };
}

export function isIbkrFlexStatementXml(xml: string): boolean {
  const sample = xml.slice(0, 4000).toLowerCase();
  return (
    sample.includes("<flexqueryresponse") ||
    sample.includes("<flexstatement") ||
    sample.includes("<trades") ||
    sample.includes("<cashtransactions")
  );
}

export function isIbkrFlexErrorXml(xml: string): boolean {
  const status = (xmlElementText(xml, "Status") ?? "").trim().toLowerCase();
  if (status === "fail") return true;
  const code = xmlElementText(xml, "ErrorCode");
  return Boolean(code);
}

export function mapIbkrFlexVendorError(
  errorCode: string | null | undefined,
  errorMessage: string | null | undefined,
): string {
  const code = (errorCode ?? "").trim();
  const message = (errorMessage ?? "").toLowerCase();
  if (code === "1012" || message.includes("token has expired")) {
    return "TOKEN_EXPIRED";
  }
  if (
    code === "1015" ||
    (message.includes("token") && message.includes("invalid"))
  ) {
    return "TOKEN_INVALID";
  }
  if (
    message.includes("in progress") ||
    message.includes("not yet ready") ||
    code === "1019"
  ) {
    return "STATEMENT_NOT_READY";
  }
  if (message.includes("query") || code === "1005" || code === "1014") {
    return "QUERY_NOT_FOUND";
  }
  return "TOKEN_INVALID";
}

import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { receiveTradingViewWebhook } from "@/lib/captain/tradingview/tradingview-service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ token: string }> };

/** TradingView alert intake. The path token is the only credential. */
export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const { token } = await context.params;
  const response = await receiveTradingViewWebhook(request, token);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

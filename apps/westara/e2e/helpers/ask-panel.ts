import type { BrowserContext, Locator, Page } from "@playwright/test";

import { setGermanLocale } from "./locale";
import { gotoCaptain } from "./navigation";

/**
 * Ask panel (P4) E2E helpers. `/api/ai/chat` is answered in the page by a
 * patched `fetch` that streams a synthetic UI-message stream (household
 * „Mara“ + „Tom“, invented round amounts). No model call, no real data.
 */

export type AskTheme = "light" | "dark";

/** Synthetic answer in the P4 format (mock `ANSWER_MD`, Design 08.10.2026). */
export const ASK_SAMPLE_ANSWER = [
  "**+1.798,45 € sind im September übrig geblieben.** Einnahmen 4.872,80 €, Ausgaben 3.074,35 €.",
  "",
  "### Einnahmen",
  "- Gehälter Mara und Tom: **4.600,00 €** [1]",
  "- Kindergeld: **255,00 €** [1]",
  "- Dividenden und Zinsen: **17,80 €** [3]",
  "",
  "### Ausgaben",
  "- Wohnen: **1.150,00 €**, größter Posten [1]",
  "- Lebensmittel: **741,90 €**, **+21,90 €** über dem Plan [2]",
  "- Kleidung: **112,75 €**, **+22,75 €** über dem Plan [2]",
  "",
  "Quellen: [Ausgaben · September](/budget/spend?year=2026&month=9) · [Budget · September](/budget?year=2026&month=9) · [Depot](/fleet)",
  "",
  "### Plan",
  "- **96,1 %** des September-Plans genutzt [2]",
].join("\n");

export const ASK_SAMPLE_QUESTION = "Wie viel ist im September übrig geblieben?";

export type AskChatMock =
  | { mode: "answer"; text?: string }
  | { mode: "progress" }
  | { mode: "error" };

export async function prepareAskContext(
  context: BrowserContext,
  page: Page,
  theme: AskTheme,
): Promise<void> {
  await setGermanLocale(context);
  await context.addCookies([
    {
      name: "captain-theme-preference",
      value: theme,
      domain: "localhost",
      path: "/",
    },
  ]);
  await page.addInitScript(
    ({ theme: t, sample }) => {
      try {
        window.localStorage.setItem("captain-theme", t);
        // First-use card acknowledged: the shots show the steady state.
        window.localStorage.setItem("westara-ask-disclosure-v1", "1");
      } catch {}
      const w = window as unknown as {
        __askMock?: { mode: string; text?: string };
      };
      const realFetch = window.fetch.bind(window);
      const enc = new TextEncoder();
      const sse = (event: unknown) =>
        enc.encode(
          `data: ${typeof event === "string" ? event : JSON.stringify(event)}\n\n`,
        );
      window.fetch = async (input, init) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        const mock = w.__askMock;
        if (!mock || !url.includes("/api/ai/chat")) {
          return realFetch(input, init);
        }
        if (mock.mode === "error") {
          return new Response("Internal Server Error", { status: 500 });
        }
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const wait = (ms: number) =>
              new Promise((resolve) => setTimeout(resolve, ms));
            controller.enqueue(sse({ type: "start", messageId: "ask-e2e-1" }));
            controller.enqueue(sse({ type: "start-step" }));
            const tool = (id: string, name: string, done: boolean) => {
              controller.enqueue(
                sse({
                  type: "tool-input-available",
                  toolCallId: id,
                  toolName: name,
                  input: {},
                }),
              );
              if (done) {
                controller.enqueue(
                  sse({
                    type: "tool-output-available",
                    toolCallId: id,
                    output: { ok: true },
                  }),
                );
              }
            };
            if (mock.mode === "progress") {
              tool("c1", "query_actuals", true);
              tool("c2", "query_budget_variance", false);
              // Hang: the shot catches the running step.
              return;
            }
            tool("c1", "query_actuals", true);
            controller.enqueue(sse({ type: "finish-step" }));
            controller.enqueue(sse({ type: "start-step" }));
            const text = mock.text ?? sample;
            controller.enqueue(sse({ type: "text-start", id: "t1" }));
            for (const chunk of text.match(/[\s\S]{1,120}/g) ?? []) {
              controller.enqueue(
                sse({ type: "text-delta", id: "t1", delta: chunk }),
              );
              await wait(10);
            }
            controller.enqueue(sse({ type: "text-end", id: "t1" }));
            controller.enqueue(sse({ type: "finish-step" }));
            controller.enqueue(
              sse({ type: "finish", messageMetadata: { aiGenerated: true } }),
            );
            controller.enqueue(sse("[DONE]"));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            "content-type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
            "x-ai-generated": "true",
          },
        });
      };
    },
    { theme, sample: ASK_SAMPLE_ANSWER },
  );
}

export async function setAskChatMock(
  page: Page,
  mock: AskChatMock | null,
): Promise<void> {
  await page.evaluate((m) => {
    (window as unknown as { __askMock?: unknown }).__askMock = m ?? undefined;
  }, mock);
}

export function askSheet(page: Page): Locator {
  return page.getByTestId("ask-westara-sheet");
}

/** Open the Ask panel from /bridge via the shell's open event. */
export async function openAskPanel(page: Page, path = "/bridge") {
  await gotoCaptain(page, path);
  await page.waitForLoadState("networkidle").catch(() => {});
  const sheet = askSheet(page);
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("captain:open-ai", { detail: {} }));
  });
  if (!(await sheet.isVisible().catch(() => false))) {
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("captain:open-ai", { detail: {} }));
    });
  }
  await sheet.waitFor({ state: "visible", timeout: 15_000 });
  // Let the sheet's enter motion settle.
  await page.waitForTimeout(450);
  return sheet;
}

export async function askQuestion(page: Page, text = ASK_SAMPLE_QUESTION) {
  const input = page.locator("#captain-ai-message");
  await input.fill(text);
  await input.press("Enter");
}

/**
 * WCAG AA text contrast inside the sheet (port of the mock's `contrast.js`):
 * composited background stack, text colour over it, 4.5:1 (3:1 for large).
 */
export async function askContrastFailures(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sheet = document.querySelector(
      '[data-testid="ask-westara-sheet"]',
    ) as HTMLElement | null;
    if (!sheet) return ["sheet missing"];
    const cv = document.createElement("canvas");
    cv.width = 1;
    cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return ["no canvas"];
    const rgba = (s: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = s;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, (d[3] ?? 0) / 255];
    };
    const over = (t: number[], u: number[]) =>
      [0, 1, 2]
        .map((i) => (t[i] ?? 0) * (t[3] ?? 1) + (u[i] ?? 0) * (1 - (t[3] ?? 1)))
        .concat(1);
    const lum = (c: number[]) => {
      const f = (v: number) => {
        const u = v / 255;
        return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * f(c[0] ?? 0) + 0.7152 * f(c[1] ?? 0) + 0.0722 * f(c[2] ?? 0)
      );
    };
    const ratio = (a: number[], b: number[]) => {
      const p = lum(a);
      const q = lum(b);
      return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
    };
    const failures: string[] = [];
    for (const el of sheet.querySelectorAll<HTMLElement>("*")) {
      if (!el.offsetParent || el.closest(".sr-only,[hidden]")) continue;
      const hasText = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent?.trim(),
      );
      if (!hasText) continue;
      const cs = getComputedStyle(el);
      if (Number(cs.opacity) < 1) continue;
      const stack: number[][] = [];
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const c = rgba(getComputedStyle(n).backgroundColor);
        if ((c[3] ?? 0) > 0) stack.push(c);
        if ((c[3] ?? 0) === 1) break;
      }
      let bg = [255, 255, 255, 1];
      for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i] ?? bg, bg);
      const fg = over(rgba(cs.color), bg);
      const size = Number.parseFloat(cs.fontSize);
      const weight = Number(cs.fontWeight);
      const big = size >= 24 || (size >= 18.66 && weight >= 700);
      const r = ratio(fg, bg);
      if (r < (big ? 3 : 4.5)) {
        failures.push(
          `${el.className || el.tagName} "${el.textContent?.trim().slice(0, 30)}" ${r.toFixed(2)}:1`,
        );
      }
    }
    return failures;
  });
}

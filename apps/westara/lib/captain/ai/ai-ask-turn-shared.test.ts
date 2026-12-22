import { describe, expect, it } from "vitest";

import {
  askBooksNotVisibleLine,
  askChatPrepareStep,
  createAskEmptyTextFallbackStream,
  shrinkAskToolPayloadJson,
} from "@/lib/captain/ai/ai-ask-turn-shared";

async function readChunks(
  chunks: Array<{ type: string; id?: string; delta?: string }>,
  fallback: string,
) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const reader = stream
    .pipeThrough(createAskEmptyTextFallbackStream(fallback))
    .getReader();
  const out: Array<{ type: string; id?: string; delta?: string }> = [];
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    out.push(next.value);
  }
  return out;
}

describe("askChatPrepareStep", () => {
  it("leaves tools on until the last step", () => {
    expect(askChatPrepareStep(0, 3)).toBeUndefined();
    expect(askChatPrepareStep(1, 3)).toBeUndefined();
    expect(askChatPrepareStep(2, 3)).toEqual({ toolChoice: "none" });
  });
});

describe("askBooksNotVisibleLine", () => {
  it("uses the book sentence, not a blank", () => {
    expect(askBooksNotVisibleLine("en")).toBe(
      "I can't see that in your books yet.",
    );
    expect(askBooksNotVisibleLine("de")).toContain("Büchern");
  });
});

describe("createAskEmptyTextFallbackStream", () => {
  it("writes a line before finish when the model sent no text", async () => {
    const out = await readChunks(
      [{ type: "start" }, { type: "finish" }],
      "I can't see that in your books yet.",
    );
    expect(out.map((chunk) => chunk.type)).toEqual([
      "start",
      "text-start",
      "text-delta",
      "text-end",
      "finish",
    ]);
    expect(out.find((chunk) => chunk.type === "text-delta")?.delta).toBe(
      "I can't see that in your books yet.",
    );
  });

  it("keeps a real answer and a failed stream as they are", async () => {
    const answer = await readChunks(
      [
        { type: "text-delta", id: "m", delta: "Cash is up." },
        { type: "finish" },
      ],
      "fallback",
    );
    expect(answer).toHaveLength(2);

    const failed = await readChunks(
      [{ type: "error" }, { type: "finish" }],
      "fallback",
    );
    expect(failed.map((chunk) => chunk.type)).toEqual(["error", "finish"]);
  });
});

describe("shrinkAskToolPayloadJson", () => {
  it("returns short payloads unchanged", () => {
    const payload = { ok: true, tool: "query_cash", output: { accounts: 1 } };
    expect(shrinkAskToolPayloadJson(payload, 500)).toBe(
      JSON.stringify(payload),
    );
  });

  it("drops trailing rows until the JSON fits", () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      id: `row-${index}`,
      payee: "A very long payee name that should not all be sent",
      amount: index * 100,
    }));
    const payload = { ok: true, tool: "query_actuals", output: { rows } };
    const json = shrinkAskToolPayloadJson(payload, 400);
    expect(json.length).toBeLessThanOrEqual(400);
    const parsed = JSON.parse(json) as {
      truncated?: boolean;
      output?: { rows?: unknown[] };
    };
    expect(parsed.truncated).toBe(true);
    expect(parsed.output?.rows?.length ?? 0).toBeLessThan(rows.length);
  });
});

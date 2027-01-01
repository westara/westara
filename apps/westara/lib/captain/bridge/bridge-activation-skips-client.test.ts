/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BRIDGE_ACTIVATION_SKIPPED_KEY } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  activationStorageKeyForUser,
  bindActivationServerSkips,
  getActivationClientState,
  peekActivationSkipGeneration,
  setActivationStorageUserId,
  skipActivationStep,
  unskipActivationStep,
} from "@/lib/captain/bridge/bridge-activation-client-shared";

const sent: unknown[] = [];
let answer: () => Promise<Response>;

const skipped = () => Object.keys(getActivationClientState().skipped);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  sent.length = 0;
  answer = async () => new Response("{}");
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return answer();
  });
  setActivationStorageUserId("captain-skips");
});

afterEach(() => {
  setActivationStorageUserId(null);
  vi.unstubAllGlobals();
});

describe("„Später“ across devices", () => {
  it("sends each skip and each way back, in order", async () => {
    skipActivationStep("plan-budget");
    unskipActivationStep("plan-budget");
    skipActivationStep("fetch-activity");
    await settle();
    expect(sent).toEqual([
      { action: "skip", stepId: "plan-budget" },
      { action: "unskip", stepId: "plan-budget" },
      { action: "skip", stepId: "fetch-activity" },
    ]);
    expect(skipped()).toEqual(["fetch-activity"]);
  });

  it("takes over what another device stored", () => {
    bindActivationServerSkips(
      ["plan-budget", "not-a-step"],
      peekActivationSkipGeneration(),
    );
    expect(skipped()).toEqual(["plan-budget"]);
    bindActivationServerSkips([], peekActivationSkipGeneration());
    expect(skipped()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("does not let an older answer undo a fresh skip", async () => {
    let finish: (response: Response) => void = () => {};
    answer = () => new Promise((resolve) => (finish = resolve));
    const before = peekActivationSkipGeneration();
    skipActivationStep("plan-budget");
    // On its way: the server cannot know of it yet.
    bindActivationServerSkips([], before);
    expect(skipped()).toEqual(["plan-budget"]);
    finish(new Response("{}"));
    await settle();
    // Stored by now, but this answer left before that.
    bindActivationServerSkips([], before);
    expect(skipped()).toEqual(["plan-budget"]);
    bindActivationServerSkips(["plan-budget"], peekActivationSkipGeneration());
    expect(skipped()).toEqual(["plan-budget"]);
  });

  it("hands this browser's older list over once, when nothing is stored", async () => {
    answer = async () => {
      throw new Error("offline");
    };
    skipActivationStep("plan-budget");
    await settle();
    sent.length = 0;
    answer = async () => new Response("{}");
    bindActivationServerSkips(null, peekActivationSkipGeneration());
    await settle();
    expect(sent).toEqual([{ action: "adopt-skips", stepIds: ["plan-budget"] }]);
    expect(skipped()).toEqual(["plan-budget"]);
  });

  it("sends the older list before the first change, so none of it is lost", async () => {
    localStorage.setItem(
      activationStorageKeyForUser(
        BRIDGE_ACTIVATION_SKIPPED_KEY,
        "captain-skips",
      ),
      JSON.stringify({ "plan-budget": true, "btc-watch": true }),
    );
    // Pressed before the first answer: nobody knows yet what is stored.
    skipActivationStep("fetch-activity");
    await settle();
    expect(sent).toEqual([
      {
        action: "adopt-skips",
        stepIds: ["plan-budget", "btc-watch", "fetch-activity"],
      },
      { action: "skip", stepId: "fetch-activity" },
    ]);
    // Stored now: from here on the change alone is enough.
    sent.length = 0;
    unskipActivationStep("btc-watch");
    await settle();
    expect(sent).toEqual([{ action: "unskip", stepId: "btc-watch" }]);
  });

  it("keeps the older list for the next press when the server refused it", async () => {
    localStorage.setItem(
      activationStorageKeyForUser(
        BRIDGE_ACTIVATION_SKIPPED_KEY,
        "captain-skips",
      ),
      JSON.stringify({ "plan-budget": true, "btc-watch": true }),
    );
    answer = async () => new Response("{}", { status: 500 });
    bindActivationServerSkips(null, peekActivationSkipGeneration());
    await settle();
    sent.length = 0;
    answer = async () => new Response("{}");
    unskipActivationStep("btc-watch");
    await settle();
    expect(sent).toEqual([
      { action: "adopt-skips", stepIds: ["plan-budget"] },
      { action: "unskip", stepId: "btc-watch" },
    ]);
  });

  it("waits for a running write even when the browser stores no mark", async () => {
    let finish: (response: Response) => void = () => {};
    answer = () => new Promise((resolve) => (finish = resolve));
    skipActivationStep("plan-budget");
    // Blocked storage, or a write slower than the mark lasts.
    sessionStorage.clear();
    bindActivationServerSkips([], peekActivationSkipGeneration());
    expect(skipped()).toEqual(["plan-budget"]);
    finish(new Response("{}"));
    await settle();
  });
});

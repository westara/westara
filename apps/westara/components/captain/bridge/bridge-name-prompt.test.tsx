/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  fetch: vi.fn(),
  refresh: vi.fn(),
  failed: vi.fn(),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: mocks.failed }),
}));
vi.mock("@/hooks/use-save-display-name", () => ({
  DISPLAY_NAME_MAX_LENGTH: 80,
  useSaveDisplayName: () => mocks.save,
}));
vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson: mocks.fetch,
}));

let root: Root;
let Prompt: () => ReturnType<typeof createElement> | null;
const card = () => document.querySelector<HTMLFormElement>("form");

async function render() {
  await act(async () => root.render(createElement(Prompt)));
}
async function type(value: string) {
  await act(async () => {
    const input = document.querySelector("input") as HTMLInputElement;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = () =>
  act(async () => {
    card()?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.save.mockResolvedValue(undefined);
  mocks.fetch.mockResolvedValue({ ok: true });
  // "Answered" lives as long as the page, so every test gets a fresh one.
  vi.resetModules();
  Prompt = (await import("@/components/captain/bridge/bridge-name-prompt"))
    .BridgeNamePrompt as typeof Prompt;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("BridgeNamePrompt", () => {
  it("saves the name and goes away", async () => {
    await type("Mia");
    await submit();
    expect(mocks.save).toHaveBeenCalledWith("Mia");
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(card()).toBeNull();
  });

  it("does not save an empty name", async () => {
    await type("   ");
    await submit();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(card()).not.toBeNull();
  });

  it("keeps what was typed when saving fails", async () => {
    mocks.save.mockRejectedValue(new Error("offline"));
    await type("Mia");
    await submit();
    expect(mocks.failed).toHaveBeenCalledOnce();
    expect(document.querySelector("input")?.value).toBe("Mia");
  });

  it("stores a no and stays away on a cached page", async () => {
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="decline"]')
        ?.click(),
    );
    expect(mocks.fetch).toHaveBeenCalledWith("/api/settings/name-prompt", {
      method: "DELETE",
    });
    expect(card()).toBeNull();
    await act(async () => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await render();
    expect(card()).toBeNull();
  });
});

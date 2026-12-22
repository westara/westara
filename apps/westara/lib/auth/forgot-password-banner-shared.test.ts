import { afterEach, describe, expect, it, vi } from "vitest";

import {
  bindForgotPasswordBannerUserIdSilent,
  clearForgotPasswordBannerFlags,
  FORGOT_PASSWORD_BANNER_STORAGE_KEY,
  forgotPasswordBannerStorageKey,
  readForgotPasswordBannerVisible,
  writeForgotPasswordBanner,
} from "./forgot-password-banner-shared";

function stubSessionStorage() {
  const store = new Map<string, string>();
  const storage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  vi.stubGlobal("window", {
    sessionStorage: storage,
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  return store;
}

describe("forgot-password banner storage", () => {
  afterEach(() => {
    bindForgotPasswordBannerUserIdSilent(null);
    vi.unstubAllGlobals();
  });

  it("stores the flag on a key that includes the user id", () => {
    const store = stubSessionStorage();
    bindForgotPasswordBannerUserIdSilent("user-a");
    writeForgotPasswordBanner("show");
    expect(store.get(forgotPasswordBannerStorageKey("user-a"))).toBe("show");
    expect(store.has(FORGOT_PASSWORD_BANNER_STORAGE_KEY)).toBe(false);
    expect(readForgotPasswordBannerVisible()).toBe(true);
  });

  it("does not show one user's flag to another user", () => {
    stubSessionStorage();
    bindForgotPasswordBannerUserIdSilent("user-a");
    writeForgotPasswordBanner("show");
    bindForgotPasswordBannerUserIdSilent("user-b");
    expect(readForgotPasswordBannerVisible()).toBe(false);
  });

  it("never reads the legacy unscoped key", () => {
    const store = stubSessionStorage();
    store.set(FORGOT_PASSWORD_BANNER_STORAGE_KEY, "show");
    bindForgotPasswordBannerUserIdSilent("user-a");
    expect(readForgotPasswordBannerVisible()).toBe(false);
  });

  it("hides the banner until a user id is bound", () => {
    stubSessionStorage();
    bindForgotPasswordBannerUserIdSilent(null);
    writeForgotPasswordBanner("show");
    expect(readForgotPasswordBannerVisible()).toBe(false);
  });

  it("clears the legacy key and every per-user key", () => {
    const store = stubSessionStorage();
    store.set(FORGOT_PASSWORD_BANNER_STORAGE_KEY, "show");
    store.set(forgotPasswordBannerStorageKey("user-a"), "show");
    store.set(forgotPasswordBannerStorageKey("user-b"), "dismiss");
    store.set("westara.other", "keep");
    clearForgotPasswordBannerFlags();
    expect(store.get("westara.other")).toBe("keep");
    expect(store.size).toBe(1);
    bindForgotPasswordBannerUserIdSilent("user-a");
    expect(readForgotPasswordBannerVisible()).toBe(false);
  });
});

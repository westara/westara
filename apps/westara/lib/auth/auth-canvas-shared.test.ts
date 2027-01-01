/**
 * @vitest-environment happy-dom
 */
import { globSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  AUTH_CANVAS_ATTRIBUTE,
  AUTH_CANVAS_PATHS,
  AUTH_CANVAS_SCRIPT,
} from "@/lib/auth/auth-canvas-shared";

const APP = resolve(__dirname, "../..");
const root = document.documentElement;

function openPage(path: string) {
  window.history.replaceState(null, "", path);
  new Function(AUTH_CANVAS_SCRIPT)();
}

afterEach(() => {
  root.removeAttribute(AUTH_CANVAS_ATTRIBUTE);
  window.history.replaceState(null, "", "/");
});

describe("sign-in background before the first element", () => {
  it.each(AUTH_CANVAS_PATHS)("%s has it from the <head> on", (path) => {
    openPage(`${path}?callbackUrl=%2Fbridge`);
    expect(root.hasAttribute(AUTH_CANVAS_ATTRIBUTE)).toBe(true);
  });

  it.each(["/", "/bridge", "/login-help", "/ops/login", "/kuendigen"])(
    "%s keeps the app's colour",
    (path) => {
      openPage(path);
      expect(root.hasAttribute(AUTH_CANVAS_ATTRIBUTE)).toBe(false);
    },
  );

  it("lets go once the page has been read", () => {
    openPage("/login");
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(root.hasAttribute(AUTH_CANVAS_ATTRIBUTE)).toBe(false);
  });

  it("knows every page that shows the sign-in frame", () => {
    const screens = globSync("components/auth/*-screen.tsx", { cwd: APP })
      .filter((file) =>
        readFileSync(join(APP, file), "utf8").includes("<AuthStage"),
      )
      .map((file) => `@/${file.replace(/\.tsx$/, "")}`);
    const paths = globSync("app/(auth)/**/page.tsx", { cwd: APP })
      .filter((file) => {
        const source = readFileSync(join(APP, file), "utf8");
        return screens.some((screen) => source.includes(`"${screen}"`));
      })
      .map((file) => dirname(file).replace("app/(auth)", ""));
    expect(paths.sort()).toEqual([...AUTH_CANVAS_PATHS]);
  });
});

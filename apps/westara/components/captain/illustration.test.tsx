import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Illustration } from "./illustration";

describe("Illustration", () => {
  it("is decorative, with a light and dark file", () => {
    const html = renderToStaticMarkup(<Illustration name="no-bank" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("/illustrations/empty/no-bank-light.svg#art");
    expect(html).toContain("/illustrations/empty/no-bank-dark.svg#art");
    expect(html).toContain('data-illustration="no-bank"');
  });
});

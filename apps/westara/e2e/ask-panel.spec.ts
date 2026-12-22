import {
  askContrastFailures,
  askQuestion,
  askSheet,
  openAskPanel,
  prepareAskContext,
  setAskChatMock,
} from "./helpers/ask-panel";
import { expect, test } from "./test";

/**
 * Ask panel (P4): compact disclaimer line under the composer, keyboard and
 * dismiss behaviour, KI chip, AA contrast. Chat replies are synthetic.
 */

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

const SHORT_LINE =
  "KI-generiert aus den Daten dieser Ansicht, kann Fehler enthalten. Keine Anlage-, Steuer-, Rechts- oder Versicherungsberatung – du entscheidest selbst.";

for (const viewport of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    test(`compact line under the composer ${viewport.width}×${viewport.height} ${theme}`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize(viewport);
      await prepareAskContext(context, page, theme);
      const sheet = await openAskPanel(page);

      const pill = sheet.locator("form.ask-pill");
      const line = sheet.locator('[data-slot="ai-compact-note"]');
      await expect(pill).toBeInViewport({ ratio: 1 });
      await expect(line).toBeInViewport({ ratio: 1 });
      await expect(line).toContainText("keine Beratung");
      await expect(
        line.getByRole("button", { name: "Mehr erfahren" }),
      ).toBeVisible();
      await expect(sheet.locator('[data-slot="ai-compact-note"]')).toHaveCount(
        1,
      );

      const pillBox = await pill.boundingBox();
      const lineBox = await line.boundingBox();
      expect(pillBox && lineBox).toBeTruthy();
      if (pillBox && lineBox) {
        expect(lineBox.y).toBeGreaterThanOrEqual(
          pillBox.y + pillBox.height - 1,
        );
        expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(viewport.height);
      }

      const metrics = await line.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          fontSize: Number.parseFloat(cs.fontSize),
          lineHeight: Number.parseFloat(cs.lineHeight),
          height: el.getBoundingClientRect().height,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          textOverflow: cs.textOverflow,
        };
      });
      expect(metrics.fontSize).toBeGreaterThanOrEqual(12);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
      expect(metrics.textOverflow).not.toBe("ellipsis");
      if (viewport.width === 320) {
        expect(metrics.height).toBeLessThanOrEqual(metrics.lineHeight * 2 + 1);
      }

      expect(await askContrastFailures(page)).toEqual([]);
    });
  }
}

test("„Mehr erfahren“: Tab reaches it, Enter opens, Esc and outside click close", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepareAskContext(context, page, "light");
  const sheet = await openAskPanel(page);
  const more = sheet.locator('[data-slot="ai-compact-note-more"]');
  const popover = page.locator('[data-slot="ai-compact-note-popover"]');

  await page.locator("#captain-ai-message").focus();
  let reached = false;
  for (let i = 0; i < 30 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await more.evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);

  await page.keyboard.press("Enter");
  await expect(popover).toBeVisible();
  await expect(popover).toHaveText(SHORT_LINE);
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(more).toBeFocused();

  await more.click();
  await expect(popover).toBeVisible();
  await sheet.locator(".ask-greet").click();
  await expect(popover).toBeHidden();
  await expect(sheet).toBeVisible();
});

test("answer: one compact line, KI chip on click and focus, marked as AI", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareAskContext(context, page, "light");
  const sheet = await openAskPanel(page);
  await setAskChatMock(page, { mode: "answer" });
  await askQuestion(page);

  const answer = sheet.getByTestId("ask-westara-answer");
  await expect(answer).toBeVisible({ timeout: 15_000 });
  await expect(answer).toHaveAttribute("data-ai-generated", "true");
  await expect(answer.locator(".ask-lead")).toContainText("+1.798,45 €");
  // Premium answers use Inter + tabular-nums (not mono) — see .ask-md .ask-num.
  await expect(answer.locator(".ask-num").first()).toHaveCSS(
    "font-variant-numeric",
    "tabular-nums",
  );
  await expect(answer.locator(".ask-num").first()).toHaveCSS(
    "font-weight",
    "650",
  );
  await expect(answer.locator("a.ask-src")).toHaveCount(3);
  await expect(answer.locator("h3")).toHaveCount(3);
  await expect(sheet.locator(".ask-followup").first()).toBeVisible();
  await expect(sheet.locator('[data-slot="ai-compact-note"]')).toHaveCount(1);

  const chip = answer.locator('[data-slot="ai-generated-tag"]');
  await chip.click();
  const chipPopover = page.getByText(SHORT_LINE).last();
  await expect(chipPopover).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chipPopover).toBeHidden();
  await sheet.locator("#captain-ai-message").focus();
  await page.keyboard.press("Shift+Tab");
  await chip.focus();
  await expect(page.getByText(SHORT_LINE).last()).toBeVisible();

  expect(await askContrastFailures(page)).toEqual([]);
  await setAskChatMock(page, null);
});

test("error: calm tile with retry, composer and compact line stay", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareAskContext(context, page, "dark");
  const sheet = await openAskPanel(page);
  await setAskChatMock(page, { mode: "error" });
  await askQuestion(page);
  const tile = sheet.locator(".ask-err");
  await expect(tile).toBeVisible({ timeout: 15_000 });
  await expect(sheet.locator('[data-slot="ai-compact-note"]')).toBeInViewport();
  await expect(askSheet(page).locator("form.ask-pill")).toBeInViewport();
  await setAskChatMock(page, null);
});

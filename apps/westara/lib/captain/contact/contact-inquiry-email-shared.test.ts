import { describe, expect, it } from "vitest";

import {
  buildContactConfirmationEmail,
  buildContactReplyEmail,
  buildContactStaffAlertEmail,
} from "./contact-inquiry-email-shared";

const ORIGIN = "https://app.westara.io";

describe("contact inquiry mail", () => {
  it("confirms in German du, English you, and Russian вы", () => {
    const de = buildContactConfirmationEmail({
      assetOrigin: ORIGIN,
      locale: "de",
      message: "Der Import bleibt stehen.",
    });
    expect(de.subject).toBe("Wir haben deine Nachricht erhalten");
    expect(de.html).toContain("Deine Nachricht");
    expect(de.text).toContain("Der Import bleibt stehen.");

    const en = buildContactConfirmationEmail({
      assetOrigin: ORIGIN,
      locale: "en",
      message: "Import stopped.",
    });
    expect(en.subject).toBe("We received your message");
    expect(en.html).toContain("Your message");

    const ru = buildContactConfirmationEmail({
      assetOrigin: ORIGIN,
      locale: "ru",
      message: "Импорт остановился.",
    });
    expect(ru.subject).toBe("Мы получили ваше сообщение");
    expect(ru.html).toContain("Ваше сообщение");
  });

  it("frames an ops reply and links the staff alert into the inbox", () => {
    const reply = buildContactReplyEmail({
      assetOrigin: ORIGIN,
      locale: "de",
      name: "Ada",
      reply: "Wir schauen uns das an.",
      original: "Der Import bleibt stehen.",
    });
    expect(reply.subject).toBe("Re: deine Nachricht an Westara");
    expect(reply.html).toContain("Hallo Ada");
    expect(reply.html).toContain("Wir schauen uns das an.");

    const alert = buildContactStaffAlertEmail({
      assetOrigin: ORIGIN,
      inquiryId: "11111111-2222-4333-8444-555555555555",
      name: "Ada",
      email: "ada@example.com",
      topic: "bug",
      where: "import",
      plan: "solo",
      locale: "de",
      message: "Der Import bleibt stehen.",
      hasScreenshot: true,
    });
    expect(alert?.subject).toBe("Website contact · Bug");
    expect(alert?.html).toContain(
      "/ops/contact?id=11111111-2222-4333-8444-555555555555",
    );
    expect(alert?.text).toContain("Includes a screenshot.");
    expect(
      buildContactStaffAlertEmail({
        assetOrigin: "app.westara.io",
        inquiryId: "11111111-2222-4333-8444-555555555555",
        name: "Ada",
        email: "ada@example.com",
        topic: "question",
        where: null,
        plan: null,
        locale: "en",
        message: "Hi",
        hasScreenshot: false,
      }),
    ).toBeNull();
  });
});

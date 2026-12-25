import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildSelfHostMail,
  getOrCreateSelfHostInstanceId,
  resetSelfHostSessionInstanceId,
  SELF_HOST_FEEDBACK_EMAIL,
  SELF_HOST_INSTANCE_ID_STORAGE_KEY,
  SELF_HOST_QR_MAX_MAILTO_LENGTH,
} from "./self-host-mail-shared";

const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

type SelfHostMessages = {
  mail: {
    subject: string;
    labelTopic: string;
    labelVersion: string;
    labelInstanceId: string;
    labelLanguage: string;
    reminder: string;
  };
};

function loadMessages(locale: string): {
  mail: SelfHostMessages["mail"];
  topic: string;
} {
  const file = path.join(process.cwd(), "messages", `${locale}.json`);
  const json = JSON.parse(readFileSync(file, "utf8")) as {
    feedback: { selfHostMail: SelfHostMessages; topics: { bug: string } };
  };
  return {
    mail: json.feedback.selfHostMail.mail,
    topic: json.feedback.topics.bug,
  };
}

function build(locale: string, message = "Hello\nworld") {
  const { mail, topic } = loadMessages(locale);
  return {
    mail,
    topic,
    result: buildSelfHostMail({
      labels: {
        subjectTemplate: mail.subject,
        labelTopic: mail.labelTopic,
        labelVersion: mail.labelVersion,
        labelInstanceId: mail.labelInstanceId,
        labelLanguage: mail.labelLanguage,
        reminder: mail.reminder,
      },
      topic,
      message,
      version: "1.2.3",
      instanceId: "iid-1",
      language: locale,
      locale,
    }),
  };
}

describe("buildSelfHostMail", () => {
  it("matches the EN copy template exactly", () => {
    const { result } = build("en");
    expect(result.to).toBe("feedback@westara.io");
    expect(result.subject).toBe("Westara feedback (self-hosted): Bug");
    expect(result.body).toBe(
      [
        "Hello\nworld",
        "",
        "Topic: Bug",
        "Westara version: 1.2.3",
        "Instance ID: iid-1",
        "Language: en",
        "",
        "Please do not include account numbers, balances, passwords or other people's data.",
      ].join("\n"),
    );
  });

  it("matches the DE copy template exactly", () => {
    const { result } = build("de");
    expect(result.subject).toBe("Westara-Feedback (eigener Server): Fehler");
    expect(result.body.split("\n").slice(3)).toEqual([
      "Thema: Fehler",
      "Westara-Version: 1.2.3",
      "Installations-ID: iid-1",
      "Sprache: de",
      "",
      "Bitte gib keine Kontonummern, Beträge, Passwörter oder Daten anderer Personen an.",
    ]);
  });

  it("puts a space before the colon in French", () => {
    const { result } = build("fr");
    expect(result.body).toContain("Version de Westara : 1.2.3");
    expect(result.body).toContain("ID d'installation : iid-1");
    expect(result.body).toContain("Langue : fr");
  });

  it.each(LOCALES)("%s: body carries all four plain-text details", (locale) => {
    const { mail, topic, result } = build(locale, "msg");
    const sep = locale === "fr" ? " : " : ": ";
    const lines = result.body.split("\n");
    expect(lines[0]).toBe("msg");
    expect(lines[1]).toBe("");
    expect(lines[2]).toBe(`${mail.labelTopic}${sep}${topic}`);
    expect(lines[3]).toBe(`${mail.labelVersion}${sep}1.2.3`);
    expect(lines[4]).toBe(`${mail.labelInstanceId}${sep}iid-1`);
    expect(lines[5]).toBe(`${mail.labelLanguage}${sep}${locale}`);
    expect(lines[6]).toBe("");
    expect(lines[7]).toBe(mail.reminder);
    expect(result.subject).toContain(topic);
    expect(result.subject).not.toContain("{topic}");
  });

  it("encodes subject and body in the mailto, newlines as %0A", () => {
    const { result } = build("en");
    expect(
      result.mailto.startsWith("mailto:feedback@westara.io?subject="),
    ).toBe(true);
    const url = new URL(result.mailto);
    expect(url.searchParams.get("subject")).toBe(result.subject);
    expect(url.searchParams.get("body")).toBe(result.body);
    expect(result.mailto).toContain("%0A");
    expect(result.mailto).not.toContain("\n");
    expect(result.mailto).not.toContain(" ");
  });

  it("copy text is subject, blank line, body", () => {
    const { result } = build("en");
    expect(result.copyText).toBe(`${result.subject}\n\n${result.body}`);
  });

  it("flags a mailto that is too long for a scannable QR", () => {
    expect(build("en", "short").result.qrTooLong).toBe(false);
    const long = build("en", "x".repeat(SELF_HOST_QR_MAX_MAILTO_LENGTH));
    expect(long.result.qrTooLong).toBe(true);
  });

  it("keeps braces in the user's message untouched", () => {
    const { result } = build("en", "use {topic} and {email}");
    expect(result.body.startsWith("use {topic} and {email}\n")).toBe(true);
  });

  it("uses the fixed feedback address", () => {
    expect(SELF_HOST_FEEDBACK_EMAIL).toBe("feedback@westara.io");
  });
});

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    map,
  };
}

describe("getOrCreateSelfHostInstanceId", () => {
  beforeEach(() => {
    resetSelfHostSessionInstanceId();
  });

  it("creates a random UUID once and persists it", () => {
    const storage = memoryStorage();
    const first = getOrCreateSelfHostInstanceId(storage);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(storage.map.get(SELF_HOST_INSTANCE_ID_STORAGE_KEY)).toBe(first);
    expect(getOrCreateSelfHostInstanceId(storage)).toBe(first);
  });

  it("reuses a stored ID", () => {
    const storage = memoryStorage({
      [SELF_HOST_INSTANCE_ID_STORAGE_KEY]: "stored-id",
    });
    expect(getOrCreateSelfHostInstanceId(storage)).toBe("stored-id");
  });

  it("differs between installs", () => {
    expect(getOrCreateSelfHostInstanceId(memoryStorage())).not.toBe(
      getOrCreateSelfHostInstanceId(memoryStorage()),
    );
  });

  it("falls back to one ID per session when storage throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const a = getOrCreateSelfHostInstanceId(broken);
    expect(a).toBeTruthy();
    expect(getOrCreateSelfHostInstanceId(broken)).toBe(a);
  });

  it("falls back to the session ID without any storage", () => {
    vi.stubGlobal("localStorage", undefined);
    const a = getOrCreateSelfHostInstanceId();
    expect(getOrCreateSelfHostInstanceId()).toBe(a);
    vi.unstubAllGlobals();
  });
});

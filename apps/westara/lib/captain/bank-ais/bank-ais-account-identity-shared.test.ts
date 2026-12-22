import { describe, expect, it } from "vitest";

import {
  aisAccountInstitutionNameFromCatalog,
  aisConnectionInstitutionNameNeedsCatalog,
  aisIdentityNeedsProviderDetails,
  aisOwnerInitials,
  bankAisHolderLooksJoint,
  bankAisHolderRelation,
  bankAisHoldersAllowAutoLink,
  bankAisHoldersLikelySamePerson,
  bankAisHoldersSameName,
  bankAisInferSelfHolderKeys,
  buildAisAccountIdentityPatch,
  buildAisCaptainAccountName,
  formatAisHolderHeading,
  formatBankAisRemoteHeading,
  formatBankAisRemoteLabel,
  groupBankAisRemotesByHolder,
  institutionLogoDisplayUrl,
  normalizeAisIban,
  refreshAisCaptainAccountName,
  sanitizeInstitutionLogoUrl,
  usableAisDisplayName,
  usableAisOwnerLabel,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";

describe("normalizeAisIban", () => {
  it("strips spaces and uppercases", () => {
    expect(normalizeAisIban("de89 3704 0044 0532 0130 00")).toBe(
      "DE89370400440532013000",
    );
  });

  it("returns null for empty", () => {
    expect(normalizeAisIban("  ")).toBeNull();
    expect(normalizeAisIban(null)).toBeNull();
  });
});

describe("buildAisAccountIdentityPatch", () => {
  it("fills empty institution and last4, never compact IBAN", () => {
    expect(
      buildAisAccountIdentityPatch(
        { institutionName: null, iban: null },
        {
          institutionName: "Volksbank",
          iban: "DE89 3704 0044 0532 0130 00",
        },
      ),
    ).toEqual({
      institutionName: "Volksbank",
      ibanLast4: "3000",
    });
  });

  it("never overwrites existing fields", () => {
    expect(
      buildAisAccountIdentityPatch(
        {
          institutionName: "Mine",
          iban: "DE89370400440532013000",
        },
        {
          institutionName: "Other Bank",
          iban: "DE00500105175407324931",
        },
      ),
    ).toBeNull();
  });

  it("fills only missing half", () => {
    expect(
      buildAisAccountIdentityPatch(
        { institutionName: "Keep", iban: null },
        {
          institutionName: "Ignore",
          iban: "DE89370400440532013000",
        },
      ),
    ).toEqual({ ibanLast4: "3000" });
  });

  it("does not write last4 when last4 is already stored", () => {
    expect(
      buildAisAccountIdentityPatch(
        { institutionName: "Keep", iban: null, ibanLast4: "3000" },
        { iban: "DE89370400440532013000" },
      ),
    ).toBeNull();
  });

  it("returns null when source empty", () => {
    expect(
      buildAisAccountIdentityPatch(
        { institutionName: null, iban: null },
        { institutionName: null, iban: null },
      ),
    ).toBeNull();
  });

  it("fills empty Inhaber and never overwrites it", () => {
    expect(
      buildAisAccountIdentityPatch(
        { institutionName: "Keep", iban: null, ownerLabel: null },
        { ownerLabel: "  Max Beispiel  " },
      ),
    ).toEqual({ ownerLabel: "Max Beispiel" });
    expect(
      buildAisAccountIdentityPatch(
        { ownerLabel: "Partner" },
        { ownerLabel: "Max Beispiel" },
      ),
    ).toBeNull();
  });
});

describe("aisConnectionInstitutionNameNeedsCatalog", () => {
  it("follows a legal rename on the same catalog id", () => {
    expect(
      aisConnectionInstitutionNameNeedsCatalog(
        "Musterbank eG",
        "VR RegionalBank eG",
      ),
    ).toBe(true);
  });

  it("skips when the catalog name is already stored or empty", () => {
    expect(
      aisConnectionInstitutionNameNeedsCatalog(
        "VR RegionalBank eG",
        "  VR RegionalBank eG  ",
      ),
    ).toBe(false);
    expect(
      aisConnectionInstitutionNameNeedsCatalog("Musterbank eG", "  "),
    ).toBe(false);
  });

  it("fills an empty connection snapshot", () => {
    expect(
      aisConnectionInstitutionNameNeedsCatalog(null, "VR RegionalBank eG"),
    ).toBe(true);
  });
});

describe("aisAccountInstitutionNameFromCatalog", () => {
  it("fills empty and follows the previous connection snapshot", () => {
    expect(
      aisAccountInstitutionNameFromCatalog({
        accountName: null,
        previousConnectionNames: ["Musterbank eG"],
        catalogName: "VR RegionalBank eG",
      }),
    ).toBe("VR RegionalBank eG");
    expect(
      aisAccountInstitutionNameFromCatalog({
        accountName: "Musterbank eG",
        previousConnectionNames: ["Musterbank eG"],
        catalogName: "VR RegionalBank eG",
      }),
    ).toBe("VR RegionalBank eG");
  });

  it("leaves a captain-typed Bank field and a name already on catalog", () => {
    expect(
      aisAccountInstitutionNameFromCatalog({
        accountName: "VR Bank",
        previousConnectionNames: ["Musterbank eG"],
        catalogName: "VR RegionalBank eG",
      }),
    ).toBeNull();
    expect(
      aisAccountInstitutionNameFromCatalog({
        accountName: "VR RegionalBank eG",
        previousConnectionNames: ["Musterbank eG"],
        catalogName: "VR RegionalBank eG",
      }),
    ).toBeNull();
  });
});

describe("aisIdentityNeedsProviderDetails", () => {
  it("does not fetch when prefetch already supplies missing fields", () => {
    expect(
      aisIdentityNeedsProviderDetails({
        hasProviderAccount: true,
        fullIban: "DE89370400440532013000",
        holderName: "Max Beispiel",
        accountIban: null,
        accountOwnerLabel: null,
      }),
    ).toBe(false);
  });

  it("fetches only when a still-needed field is missing after prefetch", () => {
    expect(
      aisIdentityNeedsProviderDetails({
        hasProviderAccount: true,
        fullIban: "DE89370400440532013000",
        holderName: null,
        accountIban: "DE89370400440532013000",
        accountOwnerLabel: null,
      }),
    ).toBe(true);
    expect(
      aisIdentityNeedsProviderDetails({
        hasProviderAccount: true,
        fullIban: null,
        holderName: null,
        accountIban: "DE89370400440532013000",
        accountOwnerLabel: "Partner",
      }),
    ).toBe(false);
    expect(
      aisIdentityNeedsProviderDetails({
        hasProviderAccount: true,
        fullIban: null,
        holderName: "Max Beispiel",
        accountIban: null,
        accountIbanLast4: "3000",
        accountOwnerLabel: "Max Beispiel",
      }),
    ).toBe(false);
  });
});

describe("usableAisOwnerLabel", () => {
  it("trims and caps holder names", () => {
    expect(usableAisOwnerLabel("  Nina Beispiel  ")).toBe("Nina Beispiel");
    expect(usableAisOwnerLabel("DE89370400440532013000")).toBeNull();
    expect(usableAisOwnerLabel("enc:book:v1:abc")).toBeNull();
    expect(usableAisOwnerLabel("   ")).toBeNull();
  });
});

describe("usableAisDisplayName", () => {
  it("keeps bank product names", () => {
    expect(usableAisDisplayName("Giro")).toBe("Giro");
    expect(usableAisDisplayName("  VR-NetWorld  ")).toBe("VR-NetWorld");
  });

  it("rejects IBAN and numeric account numbers", () => {
    expect(usableAisDisplayName("DE89370400440532013000")).toBeNull();
    expect(usableAisDisplayName("32013000")).toBeNull();
    expect(usableAisDisplayName("  ")).toBeNull();
  });
});

describe("buildAisCaptainAccountName", () => {
  it("keeps a product name when the bank sent no IBAN", () => {
    expect(
      buildAisCaptainAccountName({
        displayName: "Depot",
        institutionName: "Musterbank eG",
        ownerLabel: "Nina Beispiel",
      }),
    ).toBe("Depot");
  });

  it("always adds one short tail of initials and last4", () => {
    expect(aisOwnerInitials("Max Beispiel")).toBe("MB");
    expect(aisOwnerInitials("Erika Mustermann")).toBe("EM");
    expect(aisOwnerInitials("Anna Berger / Max Beispiel")).toBeNull();
    expect(
      buildAisCaptainAccountName({
        displayName: "Kontokorrent",
        institutionName: "Musterbank eG",
        iban: "DE52123456780000000042",
        ownerLabel: "Max Beispiel",
      }),
    ).toBe("Kontokorrent · MB 0042");
    expect(
      buildAisCaptainAccountName({
        displayName: "Kreditkartenkonto",
        iban: "DE52123456780000000042",
        ownerLabel: "Anna Berger / Max Beispiel",
      }),
    ).toBe("Kreditkartenkonto · 0042");
  });

  it("suffixes last4 when there is no holder", () => {
    expect(
      buildAisCaptainAccountName({
        displayName: "Giro",
        institutionName: "Musterbank eG",
        iban: "DE52123456780000000043",
      }),
    ).toBe("Giro · 0043");
  });

  it("disambiguates when the compact name is already taken", () => {
    expect(
      buildAisCaptainAccountName({
        displayName: "Giro",
        institutionName: "Musterbank eG",
        iban: "DE52123456780000000042",
        ownerLabel: "Max Beispiel",
        takenNames: ["Giro · MB 0042"],
      }),
    ).toBe("Giro · MB 0042 · 2");
  });

  it("labels a remote with product, kind, and masked IBAN", () => {
    expect(
      formatBankAisRemoteLabel({
        displayName: "Tagesgeld",
        kindLabel: "Sparen",
        ibanMasked: "DE52••••0043",
        institutionName: "VR Bank",
      }),
    ).toBe("Tagesgeld · Sparen · DE52••••0043");
  });

  it("title-cases an ALL CAPS bank Inhaber for the group heading", () => {
    expect(formatAisHolderHeading("PAUL ZIMMER")).toBe("Paul Zimmer");
    expect(formatAisHolderHeading("Nina Beispiel")).toBe("Nina Beispiel");
    expect(formatAisHolderHeading("ANNA BERGER / MAX BEISPIEL")).toBe(
      "Anna Berger / Max Beispiel",
    );
  });

  it("splits heading so kind is not swallowed by a Giro product name", () => {
    expect(
      formatBankAisRemoteHeading({
        displayName: "Giro",
        kindLabel: "Girokonto",
        ibanMasked: "LT21••••5518",
        holderName: "Anna Berger",
      }),
    ).toEqual({
      title: "Giro",
      meta: "Girokonto · LT21••••5518 · Anna Berger",
    });
    expect(
      formatBankAisRemoteHeading({
        displayName: "Giro",
        kindLabel: "Girokonto",
        ibanMasked: "LT21••••5518",
        holderName: "Anna Berger",
        includeHolder: false,
      }),
    ).toEqual({
      title: "Giro",
      meta: "Girokonto · LT21••••5518",
    });
  });

  it("classifies own vs Vollmacht vs joint Inhaber", () => {
    expect(bankAisHoldersAllowAutoLink("Anna Berger", "Max Beispiel")).toBe(
      false,
    );
    expect(bankAisHoldersAllowAutoLink("Anna Berger", null)).toBe(false);
    expect(bankAisHoldersAllowAutoLink(null, "Max Beispiel")).toBe(true);
    expect(bankAisHoldersAllowAutoLink("Nina Beispiel", "Beispiel, Nina")).toBe(
      true,
    );
    expect(bankAisHoldersAllowAutoLink("Nina Beispiel", "Nina")).toBe(false);
    expect(bankAisHolderLooksJoint("Anna Berger / Max Beispiel")).toBe(true);
    const keys = bankAisInferSelfHolderKeys({
      remoteHolders: ["Max Beispiel", "Max Beispiel", "Anna Berger"],
      accountOwners: ["Max Beispiel"],
    });
    expect(
      [...keys.selfKeys].some((key) =>
        bankAisHoldersSameName(key, "Max Beispiel"),
      ),
    ).toBe(true);
    expect(
      bankAisHolderRelation({
        holder: "Anna Berger",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("other");
    const groups = groupBankAisRemotesByHolder(
      [
        { id: "a", remoteHolderName: "Max Beispiel" },
        { id: "b", remoteHolderName: "Anna Berger" },
      ],
      keys,
    );
    expect(groups.map((g) => g.relation)).toEqual(["self", "other"]);
  });

  it("treats Nina Beispiel as own when Westara only has Nina", () => {
    const keys = bankAisInferSelfHolderKeys({
      remoteHolders: ["Nina Beispiel", "Nina Beispiel"],
      accountOwners: ["Nina"],
    });
    expect(
      bankAisHolderRelation({
        holder: "Nina Beispiel",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("self");
    expect(
      groupBankAisRemotesByHolder(
        [
          { id: "giro", remoteHolderName: "Nina" },
          { id: "save", remoteHolderName: "Nina Beispiel" },
        ],
        keys,
      ).map((group) => group.relation),
    ).toEqual(["self"]);
  });

  it("does not treat a shared surname as the same person", () => {
    expect(bankAisHoldersLikelySamePerson("Nina", "Nina Beispiel")).toBe(true);
    expect(bankAisHoldersLikelySamePerson("Beispiel", "Nina Beispiel")).toBe(
      false,
    );
    expect(bankAisHoldersLikelySamePerson("Beispiel", "Max Beispiel")).toBe(
      false,
    );
    expect(
      bankAisHoldersLikelySamePerson("Max Beispiel", "Nina Beispiel"),
    ).toBe(false);
  });

  it("treats the connecting captain as own, not the majority bank Inhaber", () => {
    const keys = bankAisInferSelfHolderKeys({
      remoteHolders: [
        "Max Beispiel",
        "Max Beispiel",
        "Max Beispiel",
        "Nina Beispiel",
      ],
      accountOwners: [],
      actorHolders: ["Nina Beispiel"],
    });
    expect(
      bankAisHolderRelation({
        holder: "Nina Beispiel",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("self");
    expect(
      bankAisHolderRelation({
        holder: "Max Beispiel",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("other");
    expect(
      groupBankAisRemotesByHolder(
        [
          { id: "mb", remoteHolderName: "Max Beispiel" },
          { id: "nb", remoteHolderName: "Nina Beispiel" },
        ],
        keys,
      ).map((group) => ({ relation: group.relation, label: group.label })),
    ).toEqual([
      { relation: "self", label: "Nina Beispiel" },
      { relation: "other", label: "Max Beispiel" },
    ]);
  });

  it("does not invent own from majority when a new tenant has mixed Inhaber", () => {
    const keys = bankAisInferSelfHolderKeys({
      remoteHolders: ["Max Beispiel", "Max Beispiel", "Nina Beispiel"],
      accountOwners: [],
    });
    expect([...keys.selfKeys]).toEqual([]);
    expect(
      bankAisHolderRelation({
        holder: "Max Beispiel",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("other");
    expect(
      bankAisHolderRelation({
        holder: "Nina Beispiel",
        selfKeys: keys.selfKeys,
        householdKeys: keys.householdKeys,
      }),
    ).toBe("other");
  });

  it("falls back to institution · last4 without a product name", () => {
    expect(
      buildAisCaptainAccountName({
        displayName: null,
        institutionName: "Musterbank eG",
        ibanMasked: "DE52 ···· 0043",
      }),
    ).toBe("Musterbank eG · 0043");
    expect(
      buildAisCaptainAccountName({
        displayName: null,
        institutionName: "Musterbank eG",
        ibanMasked: "DE52 ···· 0043",
        ownerLabel: "Nina Beispiel",
      }),
    ).toBe("Musterbank eG · NB 0043");
  });

  it("refreshes an untouched AIS default and leaves a captain-typed name", () => {
    expect(
      refreshAisCaptainAccountName({
        currentName: "Kontokorrent",
        displayName: "Kontokorrent",
        iban: "DE52123456780000000042",
        ownerLabel: "Max Beispiel",
      }),
    ).toBe("Kontokorrent · MB 0042");
    expect(
      refreshAisCaptainAccountName({
        currentName: "Kontokorrent · 0042",
        displayName: "Kontokorrent",
        ibanMasked: "DE52····0042",
        ownerLabel: "Max Beispiel",
      }),
    ).toBe("Kontokorrent · MB 0042");
    expect(
      refreshAisCaptainAccountName({
        currentName: "Haushaltsgiro",
        displayName: "Kontokorrent",
        iban: "DE52123456780000000042",
        ownerLabel: "Max Beispiel",
      }),
    ).toBeNull();
    expect(
      refreshAisCaptainAccountName({
        currentName: "Kontokorrent · MB 0042",
        displayName: "Kontokorrent",
        iban: "DE52123456780000000042",
        ownerLabel: "Max Beispiel",
      }),
    ).toBeNull();
  });
});

describe("sanitizeInstitutionLogoUrl", () => {
  it("keeps https marks", () => {
    expect(
      sanitizeInstitutionLogoUrl("https://cdn.finapi.io/banks/vr.png"),
    ).toBe("https://cdn.finapi.io/banks/vr.png");
  });

  it("rejects non-https and junk", () => {
    expect(sanitizeInstitutionLogoUrl("http://cdn.example/x.png")).toBeNull();
    expect(sanitizeInstitutionLogoUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeInstitutionLogoUrl("  ")).toBeNull();
    expect(
      sanitizeInstitutionLogoUrl("/institutions/etoro-mark.svg"),
    ).toBeNull();
  });

  it("displays local institution marks without persisting them as AIS URLs", () => {
    expect(institutionLogoDisplayUrl("/institutions/etoro-mark.svg")).toBe(
      "/institutions/etoro-mark.svg",
    );
    expect(institutionLogoDisplayUrl("/institutions/etoro-mark.png")).toBe(
      "/institutions/etoro-mark.png",
    );
    expect(institutionLogoDisplayUrl("/institutions/../secret.svg")).toBeNull();
    expect(institutionLogoDisplayUrl("/etc/passwd")).toBeNull();
    expect(
      institutionLogoDisplayUrl("https://cdn.finapi.io/banks/vr.png"),
    ).toBe("https://cdn.finapi.io/banks/vr.png");
    expect(
      institutionLogoDisplayUrl(
        "https://cdn.finapi.io/assets/images/banks-2024.18.1/logos/REVOLUT/default.svg",
      ),
    ).toBe("/institutions/revolut-mark.png");
    expect(
      institutionLogoDisplayUrl(
        "https://cdn.finapi.io/assets/images/banks-2024.18.1/icons/REVOLUT/default.png",
        "Revolut Bank, Zweigniederlassung Deutschland",
      ),
    ).toBe("/institutions/revolut-mark.png");
  });
});

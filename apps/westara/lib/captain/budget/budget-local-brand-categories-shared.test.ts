import { describe, expect, it } from "vitest";
import {
  localBrandCatalog,
  localBrandCategory,
  localBrandMatch,
  localBrandNeedleCount,
} from "@/lib/captain/budget/budget-local-brand-categories-shared";

describe("localBrandCatalog", () => {
  it("keeps the older shop names and the new brands in one list", () => {
    const groceries = localBrandCatalog().find(
      (group) => group.category === "Groceries",
    );
    expect(groceries?.labels).toEqual(
      expect.arrayContaining(["REWE", "Edeka", "tegut", "Alnatura"]),
    );
    expect(localBrandNeedleCount()).toBeGreaterThan(40);
    expect(localBrandMatch("TEGUT SAGT DANKE")?.label).toBe("tegut");
    expect(localBrandMatch("Yello Strom")?.label).toBe("Yello");
    expect(localBrandMatch("Esso Tankstelle")?.label).toBe("Esso");
    expect(localBrandMatch("REWE SAGT DANKE")?.label).toBe("REWE");
    expect(localBrandCategory("MUELLER DROGERIE")).toBe("Personal Care");
    expect(localBrandMatch("MUELLER DROGERIE")?.label).toBe("Drogerie");
    expect(localBrandMatch("SÜWAG")?.label).toBe("SÜWAG");
  });
});

describe("localBrandCategory", () => {
  it.each([
    ["TEGUT SAGT DANKE 0510 ELV", "Groceries"],
    ["tegut gute Lebens", "Groceries"],
    ["Alnatura Frankfurt", "Groceries"],
    ["nahkauf Musterstadt", "Groceries"],
    ["Famila Einkaufszentrum", "Groceries"],
    ["Feneberg Kempten", "Groceries"],
    ["Marktkauf", "Groceries"],
    ["NORMA Filiale", "Groceries"],
    ["Esso Station", "Transport"],
    ["AGIP Tankstelle", "Transport"],
    ["OMV", "Transport"],
    ["TotalEnergies", "Transport"],
    ["DAZN", "Subscriptions"],
    ["Disney+", "Subscriptions"],
    ["Disney Plus", "Subscriptions"],
    ["Audible GmbH", "Subscriptions"],
    ["Adobe Systems", "Subscriptions"],
    ["Vodafone GmbH", "Subscriptions"],
    ["O2 Germany", "Subscriptions"],
    ["1&1 Telecom", "Subscriptions"],
    ["1und1", "Subscriptions"],
    ["freenet", "Subscriptions"],
    ["Dropbox", "Subscriptions"],
    ["E.ON Energie", "Utilities"],
    ["EnBW", "Utilities"],
    ["Vattenfall", "Utilities"],
    ["Yello Strom", "Utilities"],
    ["Naturstrom", "Utilities"],
    ["SÜWAG", "Utilities"],
    ["RWE", "Utilities"],
    ["Hagebau", "Home & Repairs"],
    ["DocMorris", "Health & Medical"],
    ["Medpex", "Health & Medical"],
    ["Cineplex", "Entertainment & Sport"],
    ["McFit", "Entertainment & Sport"],
    ["FitX", "Entertainment & Sport"],
    ["Espresso Bar", "Restaurants"],
    ["Hotel Skyline", "Traveling"],
    ["Erdgas Stadtwerke", "Utilities"],
    ["Gas AG", "Utilities"],
    ["ARD ZDF Beitrag", "Utilities"],
    ["Uber Trip", "Transport"],
    ["Kita Sonnenschein", "Childcare & School"],
    ["Kontoführung", "Fees"],
    ["Hubertus Apotheke", "Health & Medical"],
    ["Shop Apotheke", "Health & Medical"],
    ["Apotheke & Drogerie am Markt", "Health & Medical"],
    ["Rossmann", "Personal Care"],
    ["dm-drogerie markt", "Personal Care"],
    ["DM DROGERIEMARKT SAGT DANKE", "Personal Care"],
    ["Müller Drogeriemarkt", "Personal Care"],
    ["PARFUEMERIE DOUGLAS", "Personal Care"],
    ["DOUGLAS GMBH", "Personal Care"],
    ["Sephora Berlin", "Personal Care"],
    ["Rituals Cosmetics", "Personal Care"],
    ["Friseur Max", "Personal Care"],
    ["DIAMOND BARBERSHOP", "Personal Care"],
    ["Lindner Day Spa", "Personal Care"],
    ["Thailand Reise", "Traveling"],
  ] as const)("locks %s to %s", (description, category) => {
    expect(localBrandCategory(description)).toBe(category);
  });

  it.each([
    "Strategie gut",
    "Familie Schmidt",
    "Dennis Beispiel",
    "Denn's Biomarkt",
    "Veganz Berlin",
    "Wasgau Frischemarkt",
    "Budni",
    "Globus",
    "Orlen",
    "Allguth",
    "Deezer",
    "eprimo",
    "LichtBlick",
    "DRadio",
    "Rundfunkbeitrag",
    "Maingau Energie",
    "badenova",
    "abnormal",
    "Café Bahnhof",
    "Total Check",
    "Disney Store",
    "Yellow Submarine",
    "CO2 Messung",
    "Leon Beispiel",
    "Sparkasse Hellweg",
    "Nexi Germany GmbH",
    "Mastercard Lastschrift",
    "VISA Card Zahlung",
    "Standardüberweisung",
    "Max Gruber",
    "Hubertus Schmidt",
    "Las Vegas",
    "Gasthaus Zur Post",
    "Gaststätte Adler",
    "Gasse 4",
    "Nettobetrag 12,40",
    "Rechnung Preise netto",
    "Volkswagen Golf Finanz",
    "Fahrschule Müller",
    "Hochschule Darmstadt",
    "Penny Schmidt",
    "Naumann Lohn",
    "Kirchensteuer",
    "Krankenkasse TK",
    "Jahresabschluss Steuerberater",
    "Abschluss per 30.06.2026",
    "Stromberg GmbH",
    "Wasserglas Shop",
    "Referenz LVM9X2",
    "HOLZBACHKICKER - FRIEDRICHSTHAL",
    "Zettle",
    "Schlemmer",
    "DM SAGT DANKE",
    "Enel SpA",
    "Michael Douglas",
    "Samuel Barber",
    "Fahrschule Mueller",
    "DB AG",
    "Kicker Neustadt",
    "TSV 1888",
    "Fachcentrum",
    "SMT GmbH",
    "Handwerker Meier",
    "Contractor invoice",
    "HINNERBAECKER FIL.11",
  ])("leaves %s uncategorized", (description) => {
    expect(localBrandCategory(description)).toBeNull();
  });
});

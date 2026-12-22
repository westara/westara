import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Register lock: the ES and IT calculator
 * and Index (reports.benchmarks / reports.nav) copy addresses the reader
 * formally (usted / Lei). German keeps du and Russian keeps вы in product
 * copy, so they are not checked here.
 */

const APP = fileURLToPath(new URL("../..", import.meta.url));

/** Informal ES forms: tú/tu/tus possessives and 2nd-person singular verbs. */
const ES_INFORMAL =
  /(?<![\p{L}])(tú|tu|tus|ti|te|contigo|eliges|introdujiste|metiste|sacaste|pones|pagas|exiges|indicas|debes|tienes|puedes|quieres|indicaste|Introduce|Escribe|Elige|Rellena|rellena|Vuelve|vuelve|Mira|mira|Selecciona|selecciona)(?![\p{L}])/u;

/** Informal IT forms: tuo/tua… possessives, ti, and tu / 2nd-person verbs. */
const IT_INFORMAL =
  /(?<![\p{L}])(tu|tuo|tua|tuoi|tue|ti|scegli|inserisci|Inserisci|hai|metti|paghi|devi|richiedi|chiedi|indichi|compila|Compila|riprova|Riprova|aggiungi|Aggiungi|guarda|Guarda|seleziona|Seleziona)(?![\p{L}])/u;

type Json = Record<string, unknown>;

function readJson(path: string): Json {
  return JSON.parse(readFileSync(path, "utf8")) as Json;
}

function at(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Json)[key];
  }
  return current;
}

function strings(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === "string") {
    out.push([path, value]);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value as Json)) {
      strings(child, path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

function informalHits(value: unknown, path: string, re: RegExp): string[] {
  return strings(value, path, [])
    .filter(([, text]) => re.test(text))
    .map(([key, text]) => `${key}: ${text}`);
}

/**
 * Forms the word lists deliberately leave out, because they are also ordinary
 * indicative or label forms in this copy: ES "añade" ("un préstamo mayor …
 * añade cuotas"), "usa" ("solo se usa para el WACC"), "sube" ("sube el
 * ingreso"); IT "calcola"/"confronta"/"mostra"/"attualizza" (short control
 * labels and "Westara mostra …").
 */
describe("ES and IT calculator and Index copy uses formal address", () => {
  it("keeps the ES calculators snippet in usted", () => {
    const snippet = readJson(
      resolve(APP, "lib/i18n/namespace-snippets/calculators-es.json"),
    );
    expect(informalHits(snippet, "", ES_INFORMAL)).toEqual([]);
  });

  it("keeps the IT calculators snippet in Lei", () => {
    const snippet = readJson(
      resolve(APP, "lib/i18n/namespace-snippets/calculators-it.json"),
    );
    expect(informalHits(snippet, "", IT_INFORMAL)).toEqual([]);
  });

  it.each([
    ["es", ES_INFORMAL],
    ["it", IT_INFORMAL],
  ] as const)(
    "keeps %s reports.benchmarks and reports.nav formal",
    (loc, re) => {
      const messages = readJson(resolve(APP, `messages/${loc}.json`));
      const hits = [
        ...informalHits(
          at(messages, ["reports", "benchmarks"]),
          "reports.benchmarks",
          re,
        ),
        ...informalHits(at(messages, ["reports", "nav"]), "reports.nav", re),
      ];
      expect(hits).toEqual([]);
    },
  );

  it.each([
    [
      "es",
      "Para un rango de sensibilidad, rellena desde, hasta y pasos.",
      ES_INFORMAL,
    ],
    [
      "es",
      "Los precios del índice aún se están cargando. Vuelve en unos minutos.",
      ES_INFORMAL,
    ],
    ["es", "{interest} de intereses en los años que indicaste", ES_INFORMAL],
    [
      "it",
      "Per un intervallo di sensibilità, compila da, a e passi.",
      IT_INFORMAL,
    ],
    [
      "it",
      "I prezzi dell’indice si stanno ancora caricando. Riprova tra qualche minuto.",
      IT_INFORMAL,
    ],
  ] as const)("flags the earlier %s informal wording: %s", (_loc, text, re) => {
    expect(re.test(text)).toBe(true);
  });

  it("keeps the merged messages calculators copy equal to the snippets", () => {
    for (const loc of ["es", "it"] as const) {
      const snippet = readJson(
        resolve(APP, `lib/i18n/namespace-snippets/calculators-${loc}.json`),
      );
      const messages = readJson(resolve(APP, `messages/${loc}.json`));
      expect(messages.calculators, loc).toEqual(snippet.calculators);
    }
  });
});

/** Client-safe broker preset definitions and export guides. */

export type BrokerPresetId =
  | "auto"
  | "etoro"
  | "robinhood"
  | "volksbank"
  | "comdirect"
  | "consorsbank"
  | "trade_republic"
  | "interactive_brokers"
  | "degiro"
  | "other";

export type BrokerExportStep = {
  label: string;
  detail?: string;
};

export type BrokerPreset = {
  id: BrokerPresetId;
  formats: string[];
  exportStepCount: number;
  exampleFilename?: string;
};

/** All known presets (including auto-detect-only shells used for account defaults). */
export const BROKER_PRESETS: BrokerPreset[] = [
  {
    id: "auto",
    formats: [".csv", ".json"],
    exportStepCount: 0,
  },
  {
    id: "etoro",
    formats: [".csv"],
    exampleFilename: "etoro-account-activity.csv",
    exportStepCount: 4,
  },
  {
    id: "robinhood",
    formats: [".csv"],
    exampleFilename: "robinhood-account-activity.csv",
    exportStepCount: 4,
  },
  {
    id: "volksbank",
    formats: [".csv"],
    exampleFilename: "volksbank-depot-transaktionen.csv",
    exportStepCount: 4,
  },
  {
    id: "comdirect",
    formats: [".csv"],
    exportStepCount: 2,
  },
  {
    id: "consorsbank",
    formats: [".csv"],
    exportStepCount: 2,
  },
  {
    id: "trade_republic",
    formats: [".csv"],
    exportStepCount: 2,
  },
  {
    id: "interactive_brokers",
    formats: [".csv"],
    exportStepCount: 2,
  },
  {
    id: "degiro",
    formats: [".csv"],
    exportStepCount: 2,
  },
  {
    id: "other",
    formats: [".csv", ".json"],
    exportStepCount: 2,
  },
];

/** Presets with first-class parsers (or generic CSV) shown in the wizard. */
const PORTFOLIO_PRESET_IDS = new Set<BrokerPresetId>([
  "auto",
  "etoro",
  "robinhood",
  "volksbank",
  "comdirect",
  "trade_republic",
  "interactive_brokers",
  "other",
]);

export function brokerPresetById(id: BrokerPresetId): BrokerPreset {
  return BROKER_PRESETS.find((preset) => preset.id === id) ?? BROKER_PRESETS[0];
}

/** Portfolio import broker presets shown in the wizard selector. */
export const PORTFOLIO_BROKER_PRESETS = BROKER_PRESETS.filter((preset) =>
  PORTFOLIO_PRESET_IDS.has(preset.id),
);

/** Shell presets without a dedicated parser — map UI selection to generic CSV. */
export function isShellBrokerPreset(id: BrokerPresetId): boolean {
  return id === "consorsbank" || id === "degiro";
}

export function parseBrokerPresetId(raw?: string | null): BrokerPresetId {
  const normalized = (raw ?? "").trim().toLowerCase();
  // Legacy API values
  if (normalized === "invtracker" || normalized === "captain") return "auto";
  const hit = BROKER_PRESETS.find((preset) => preset.id === normalized);
  if (!hit) return "auto";
  // API may still send shell ids; treat as generic CSV path
  if (isShellBrokerPreset(hit.id)) return "other";
  return hit.id;
}

export function brokerAcceptExtensions(preset: BrokerPresetId): string {
  const formats = brokerPresetById(preset).formats;
  return formats.join(",");
}

/** Sample CSV for a broker that has one. Null hides Example CSV. */
export function brokerTemplateHref(preset: BrokerPresetId): string | null {
  if (preset === "volksbank") {
    return "/api/import/template?format=csv&broker=volksbank";
  }
  if (preset === "comdirect") {
    return "/api/import/template?format=csv&broker=comdirect";
  }
  if (preset === "trade_republic") {
    return "/api/import/template?format=csv&broker=trade_republic";
  }
  if (preset === "etoro") {
    return "/api/import/template?format=csv&broker=etoro";
  }
  if (preset === "robinhood") {
    return "/api/import/template?format=csv&broker=robinhood";
  }
  if (preset === "other") {
    return "/api/import/template?format=csv";
  }
  return null;
}

/**
 * Captain-facing bank and broker catalog.
 * Client-safe. No DB, secrets, or vendor SDKs.
 * Brokers in this list must never join AGGREGATION_PROVIDER_IDS.
 */

export const CONNECTION_PROVIDER_IDS = [
  "finapi",
  "banksapi",
  "etoro",
  "ibkr",
  "robinhood",
] as const;

export type ConnectionProviderId = (typeof CONNECTION_PROVIDER_IDS)[number];

export type ConnectionKind = "bank" | "broker";

/** Product plan for the card. Not the live/sandbox host bit. */
export type ConnectionAvailability = "live" | "coming" | "sandbox";

export type ConnectionAuthMethod =
  | "web_form"
  | "read_key"
  | "flex_token"
  | "none";

/** Where “continue” sends the captain. `none` has no session to start. */
export type ConnectionLoginHandoff = "external" | "in_app" | "none";

export type ConnectionTrustFlags = {
  readOnly: boolean;
  revocable: boolean;
  booksInFrankfurt: boolean;
};

export type ConnectionProviderDefinition = {
  id: ConnectionProviderId;
  kind: ConnectionKind;
  logoPath: string | null;
  monogram: string;
  displayName: string;
  category: ConnectionKind;
  /** English value line. The UI shows the locale string with the same words in EN. */
  valueSentence: string;
  authMethod: ConnectionAuthMethod;
  dataScopeKeys: readonly string[];
  consentHintKey: string;
  reconsentIntervalDays: number | null;
  availability: ConnectionAvailability;
  docsUrl: string;
  privacyUrl: string | null;
  loginHandoff: ConnectionLoginHandoff;
  trust: ConnectionTrustFlags;
};

const NO_TRUST: ConnectionTrustFlags = {
  readOnly: false,
  revocable: false,
  booksInFrankfurt: false,
};

const READ_TRUST: ConnectionTrustFlags = {
  readOnly: true,
  revocable: true,
  booksInFrankfurt: true,
};

export const CONNECTION_PROVIDERS: readonly ConnectionProviderDefinition[] = [
  {
    id: "finapi",
    kind: "bank",
    logoPath: null,
    monogram: "fA",
    displayName: "finAPI",
    category: "bank",
    valueSentence: "Balances, bookings, and custody, read automatically",
    authMethod: "web_form",
    dataScopeKeys: ["balances", "bookings", "custody"],
    consentHintKey: "finapi",
    reconsentIntervalDays: 90,
    availability: "sandbox",
    docsUrl: "https://documentation.finapi.io/webform/",
    privacyUrl: "https://www.finapi.io/datenschutz/",
    loginHandoff: "external",
    trust: READ_TRUST,
  },
  {
    id: "banksapi",
    kind: "bank",
    logoPath: null,
    monogram: "BA",
    displayName: "BANKSapi",
    category: "bank",
    valueSentence: "A second bank reader, once we turn it on",
    authMethod: "web_form",
    dataScopeKeys: ["balances", "bookings", "custody"],
    consentHintKey: "banksapi",
    reconsentIntervalDays: 90,
    availability: "coming",
    docsUrl: "https://banksapi.de/en/open-banking-en",
    privacyUrl: "https://banksapi.de/datenschutz/",
    loginHandoff: "none",
    trust: NO_TRUST,
  },
  {
    id: "etoro",
    kind: "broker",
    logoPath: "/institutions/etoro-mark.svg",
    monogram: "eT",
    displayName: "eToro",
    category: "broker",
    valueSentence: "Portfolio, buys, and dividends automatically",
    authMethod: "read_key",
    dataScopeKeys: ["positions", "trades", "dividends", "cash"],
    consentHintKey: "etoro",
    reconsentIntervalDays: null,
    availability: "live",
    docsUrl: "https://api-portal.etoro.com/core/getting-started/authentication",
    privacyUrl: "https://www.etoro.com/customer-service/privacy/",
    loginHandoff: "in_app",
    trust: READ_TRUST,
  },
  {
    id: "ibkr",
    kind: "broker",
    logoPath: "/institutions/ibkr-mark.svg",
    monogram: "IB",
    displayName: "IBKR",
    category: "broker",
    valueSentence: "CSV import for positions, cash, and dividends",
    authMethod: "flex_token",
    dataScopeKeys: ["positions", "cash", "dividends"],
    consentHintKey: "ibkr",
    reconsentIntervalDays: null,
    // CSV import is shipped. Flex is connectOffered, not a soon label.
    availability: "live",
    docsUrl:
      "https://www.interactivebrokers.com/campus/ibkr-api-page/flex-web-service/",
    privacyUrl:
      "https://www.interactivebrokers.com/en/accounts/legalDocuments/privacy.php",
    loginHandoff: "none",
    trust: NO_TRUST,
  },
  {
    id: "robinhood",
    kind: "broker",
    logoPath: null,
    monogram: "Rh",
    displayName: "Robinhood",
    category: "broker",
    valueSentence: "Positions and cash from a CSV file",
    authMethod: "none",
    dataScopeKeys: ["positions", "cash"],
    consentHintKey: "robinhood",
    reconsentIntervalDays: null,
    availability: "coming",
    docsUrl: "https://robinhood.com/eu/en/support/",
    privacyUrl: null,
    loginHandoff: "none",
    trust: NO_TRUST,
  },
];

export function isConnectionProviderId(
  value: string | null | undefined,
): value is ConnectionProviderId {
  return (
    typeof value === "string" &&
    (CONNECTION_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export function connectionProviderById(
  id: string | null | undefined,
): ConnectionProviderDefinition | null {
  if (!isConnectionProviderId(id)) return null;
  return CONNECTION_PROVIDERS.find((row) => row.id === id) ?? null;
}

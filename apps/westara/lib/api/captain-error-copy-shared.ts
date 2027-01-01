/**
 * Map stable English API sentences and machine codes to `common.error.api` keys.
 * Transport stays English. The toast and bank status line translate by this table.
 */

const MESSAGE_KEYS: Record<string, string> = {
  "Bank sync is paused right now. Existing bookings stay.": "syncPaused",
  "Connecting a bank is paused right now. File import stays available.":
    "connectsPaused",
  "Open Banking is not configured on this deployment.": "openBankingOff",
  "Link this bank to a Captain account first.": "linkBankFirst",
  "Link this bank to a Westara account first.": "linkBankFirst",
  "Connection not found": "connectionNotFound",
  "Connection not found.": "connectionNotFound",
  "This bank connection is still being removed. Wait until access at the bank is gone.":
    "disconnectPending",
  "The undo window has ended. Connect the bank again to resume.": "undoEnded",
  "No Open Banking bookings to delete on these accounts.": "nothingToWipe",
  "Remove the bank connection on Integrations before deleting imported Open Banking rows.":
    "wipeStillConnected",
  "Type the bank name to confirm.": "wipeConfirm",
  "Those imported rows can no longer be restored.": "wipeExpired",
  "Bank consent expired. Reconnect your bank to continue syncing.":
    "consentExpired",
  "Consent expired — reconnect your bank": "consentExpired",
  "Earlier bookings are only for a linked cash account.": "earlierCashOnly",
  "Bank link is not complete yet. Finish consent and try again.":
    "linkIncomplete",
  "This bank account is mapped onto a depot. Reassign it to a cash account to load Istwerte.":
    "hostMismatch",
  "That Westara account cannot receive this bank fetch.": "cannotReceive",
  "The bank did not return data. Try again or renew access.":
    "vendorUnavailable",
  "The bank did not return data": "vendorUnavailable",
  "Bank did not return bookings": "bankNoBookings",
  "Those bookings could not be moved.": "bookingsNotMoved",
  "The bank did not include an account that can be linked.":
    "noLinkableAccount",
  "The bank did not start that product type. Try another type or renew access first.":
    "vendorRejected",
  "BANKSapi rejected the API credentials. Check the trial client id and secret in Ops.":
    "vendorAuth",
  "Bank sync is temporarily unavailable on our side. Your data is safe — import CSV or CAMT if you need transactions now.":
    "vendorPaymentRequired",
  "Bank connection status is temporarily unavailable. Your data is safe — import CSV or CAMT if you need transactions now.":
    "vendorPaymentRequired",
  "Invites need email, and email isn't set up on this server yet.":
    "inviteEmailOff",
  "The invite email could not be sent, so no invite was saved. Try again in a moment.":
    "inviteEmailFailed",
  "The invite email could not be sent. Revoke the pending invite in Settings → Household, then try again.":
    "inviteEmailFailedPending",
  "Account not found": "accountNotFound",
  "Account not found.": "accountNotFound",
  "That account was not found.": "accountNotFound",
  "Choose two different cash accounts to combine.": "mergeSame",
  "These cash accounts are not the same IBAN.": "mergeIban",
  "These cash accounts use different currencies.": "mergeCurrency",
  "That product type is already connected at this bank. Choose another type to add.":
    "scopeLinked",
  "This bank login is already connected. Choose another product type to add.":
    "bankLinked",
  "The bank service is busy. Try again in a few minutes.": "bankBusy",
  "Too many requests. Try again shortly.": "rateLimited",
  "The confirmation email could not be sent.": "couldNot",
  "Choose a category from the household list.": "chooseCategory",
  "Enter an amount greater than zero.": "amountPositive",
  "Enter an amount.": "amountPositive",
  "That is more than the cash on hand.": "walletBelowZero",
  "That amount stays on this contract.": "amountStaysOnContract",
  "Use a valid date (YYYY-MM-DD).": "validDate",
  "Link this line to an account first.": "linkLineFirst",
  "That search page is out of date. Search again.": "searchCursorMismatch",
  "Enter at least two characters from the payee name.": "payeeChars",
  "Minimum amount cannot exceed maximum amount.": "amountRange",
  "This transaction was already imported.": "alreadyImported",
  "This statement belongs to a different account. Choose the matching account or create one from the file.":
    "importIbanMismatch",
  "This file contains more than one account. Import one account at a time.":
    "importMixedStatement",
  "A booking with this bank identity already exists on that account.":
    "importHashConflict",
  "Some selected bookings can't be moved (another member's or no longer there). Nothing was moved.":
    "moveRowsNotWritable",
  "Move at most 500 bookings at once.": "moveTooMany",
  "Some selected bookings can't be changed (another member's or no longer there). Nothing was changed.":
    "categorizeRowsNotWritable",
  "Set the category for at most 500 bookings at once.": "categorizeTooMany",
  "The account at the bank is in another currency.": "bankAccountCurrency",
  "The target account has another currency. Nothing was moved.":
    "accountCurrencyMismatch",
  "Those two lines cannot be reconciled together.": "reconcilePair",
  "Those matched lines are no longer available to undo.": "reconcileUndoGone",
  "orderedIds must list every rule exactly once.": "reorderRules",
  "A budget line for this category and type already exists in that month.":
    "duplicateBudgetLine",
  "Entry not found": "entryNotFound",
  "Splitting bookings is turned off.": "splitOff",
  "Pick that household member to book into their cash wallet, or use your own.":
    "walletOwnOnly",
  "A wallet is cash in hand and cannot go below zero.": "walletBelowZero",
  "This deposit is already booked.": "depositAlreadyBooked",
  "Choose a cash account that is not a bank book and not connected to open banking.":
    "walletNotCash",
  "This person already has a wallet.": "walletExists",
  "This wallet stays. Change it in cash settings.": "walletKeep",
  "Cash wallet entries are edited on the wallet page.": "walletUsePage",
  "This wallet already has an opening balance. Edit that one.":
    "walletOpeningExists",
  "The opening balance has to be before the first entry.":
    "walletOpeningAfterEntry",
  "No exchange rate is available for this day yet. Try again shortly.":
    "walletNoRate",
  "This entry comes from a withdrawal or an import.": "walletEntryLocked",
  "Pick today or an earlier day.": "walletDateFuture",
  "This cash rule stays. You can still edit its words.": "cashRuleLocked",
  "Link a loan contract.": "linkLoanContract",
  "A rule with this pattern already exists.": "ruleDuplicate",
  "Linked transfers cannot be split.": "splitTransfer",
  "Only spending lines can be split.": "splitSpendOnly",
  "You can only split bookings in this person’s book.": "splitOtherBook",
  "Enter at least two parts that add up to the booking amount.": "splitParts",
  "Undo the split before changing the bank amount, date, or account.":
    "splitFrozen",
  "Remove a part from the split sheet, or undo the split.": "splitLegDelete",
  "Receipt matching is turned off.": "receiptOff",
  "Use an Amazon order-history CSV (Order History).": "receiptAmazon",
  "No usable Amazon orders in that file.": "receiptEmpty",
  "No Amazon debit uniquely matches that file.": "receiptNoMatch",
  "Household encryption is not configured.": "encryptionOff",
  "Open the original bank booking to split or undo.": "splitOriginal",
  "This booking is not split.": "splitNotSplit",
  "Account name must include letters or numbers.": "accountName",
  "Enter a valid IBAN or leave the field blank.": "invalidIban",
  "This account is connected or already has bookings — keep this type.":
    "typeLocked",
  "This depot already has bookings or is connected. Keep the ending-value setting.":
    "typeLocked",
  "Turn on illiquid assets in Household settings to add these assets.":
    "homeModuleOff",
  "Remaining principal belongs on a loan account only.": "principalLoanOnly",
  "Your value and loan link belong on illiquid assets only.": "homeFieldsOnly",
  "Set Value as of when your value is set.": "valueAsOf",
  "Set an as-of date when remaining principal is set.": "principalAsOf",
  "Set a purchase date when purchase amount is set.": "purchaseDate",
  "Payment account must be a cash account.": "paymentCash",
  "Link a Loan account.": "linkLoan",
  "That loan is already linked to another illiquid asset.": "loanTaken",
  "Choose delete records or move bookings — not both.": "reassignConflict",
  "Choose another existing account for these bookings.": "reassignMissing",
  "Bookings can only move onto a matching account (same type family and currency).":
    "reassignIncompatible",
  "The other account already has overlapping Activity. Pick a different account.":
    "reassignCollision",
  "Enter a valid symbol.": "validSymbol",
  "Quantity must be greater than zero.": "qtyPositive",
  "Enter a valid EUR amount.": "validEur",
  "Illiquid assets do not take logbook entries.": "homeNoActivity",
  "Set up the Price listing for this Symbol (listing market and exchange code).":
    "instrumentRequired",
  "Invalid instrument setup for the Price listing.": "invalidInstrumentListing",
  "Live quote test failed — check the Price listing.": "quoteTestFailed",
  "Stock split requires ratio notes (stock_split:before:after) with different share counts.":
    "stockSplitNotes",
  "Quantity must match shares after the split.": "stockSplitQty",
  "Stock splits must have zero amount.": "stockSplitAmount",
  "Transaction not found.": "txNotFound",
  "Contract not found.": "contractNotFound",
  "This contract cannot change to that status.": "contractStatus",
  "Name is required.": "nameRequired",
  "Check the contract details and try again.": "contractCheck",
  "Display name is too long.": "displayNameLong",
  "Use a 3-letter currency code.": "currencyCode",
  "Timezone is invalid.": "timezoneInvalid",
  "Profile not found.": "profileNotFound",
  "Photo is too large. Choose a smaller image.": "photoTooLarge",
  "Use a JPG, PNG, or WebP photo.": "photoType",
  "Choose a photo to upload.": "photoEmpty",
  "That photo could not be used. Try another image.": "photoInvalid",
  "Password must be at least 10 characters and hard to guess.": "weakPassword",
  "This password has appeared in a known data breach. Choose a different password.":
    "breachedPassword",
  "Choose a different password than your current one.": "passwordUnchanged",
  "Current password is incorrect.": "currentPasswordWrong",
  "Enter your current password.": "currentPasswordRequired",
  "Set an initial password instead of changing one.": "setInitialPassword",
  "Password is already set. Use change password.": "passwordAlreadySet",
  "Enter your authenticator code.": "enterAuthCode",
  "Invalid authenticator code.": "invalidAuthCode",
  "Authenticator encryption is not configured.": "mfaEncryptionOff",
  "Two-factor authentication is already enabled.": "mfaAlreadyOn",
  "Enter a valid email address.": "validEmail",
  "That is already your sign-in email.": "emailUnchanged",
  "That email is already registered.": "emailTaken",
  "Set a password before changing your email.": "setPasswordBeforeEmail",
  "Invalid instrument setup — check ticker and asset class.":
    "invalidInstrument",
  "Something went wrong. Try again shortly.": "unexpected",
  "Invalid payload": "invalidPayload",
  "Invalid query": "invalidPayload",
  "Invalid restore payload": "invalidPayload",
  "No tradable symbols to refresh.": "noSymbols",
  "Budget AI is not available.": "budgetAiOff",
  "War Room is not available.": "warRoomOff",
  "Onboarding could not be completed. Please try again.": "onboardingFailed",
  "No household found.": "noHousehold",
  "Invalid household name.": "invalidHouseholdName",
  "Invalid household.": "invalidHouseholdName",
  "Permission denied.": "permissionDenied",
  "Type the household name to confirm deletion.": "confirmHouseholdName",
  "Invalid invite data.": "invalidInvite",
  "Select a valid member.": "selectMember",
  "Token required.": "tokenRequired",
  "Invite not found.": "inviteNotFound",
  "Invalid token.": "invalidToken",
  "Enter your partner's email.": "partnerEmail",
  "A pending invite already exists for this email.": "invitePending",
  "Upgrade to invite partners.": "upgradeInvite",
  "You already sent an invite to this email — check Household settings.":
    "inviteAlreadySent",
  "This person is already in your household.": "alreadyMember",
  "Partner invites need the Family plan — open Household → Usage to upgrade.":
    "inviteFamilyTarif",
  "We could not find your household — refresh the page and try again.":
    "householdMissing",
  "Too many invites right now — wait a moment and try again.": "tooManyInvites",
  "Something went wrong sending the invite — try again in a moment.":
    "inviteSendFailed",
  "Could not send invite — check the email and try again.": "inviteCheckEmail",
  "Could not download data": "downloadFailed",
  "Export failed.": "downloadFailed",
  "That Flex token has expired. Generate a new token in IBKR.":
    "ibkrTokenExpired",
  "Could not validate that Flex token with Interactive Brokers.":
    "ibkrTokenInvalid",
  "That Flex query did not return trades or cash. Use an Activity Flex Query.":
    "ibkrQuery",
  "Paper accounts are not supported. Use a live U-account.": "ibkrPaper",
  "Connect IBKR on a Depot account.": "ibkrDepot",
  "That IBKR account is already connected to another depot.":
    "ibkrAlreadyLinked",
  "This household already has the maximum IBKR connections.": "ibkrMax",
  "IBKR connect is off.": "ibkrOff",
  "Integration encryption is not configured.": "encryptionOff",
  "You cannot change this connection.": "cannotChangeConnection",
  "Too many IBKR requests. Wait a minute and try again.": "ibkrRate",
  "Could not complete the IBKR request.": "ibkrFailed",
  "IBKR is still generating the report. Try again in a moment.":
    "ibkrGenerating",
  "IBKR returned an unexpected report host.": "ibkrFailed",
  "No IBKR connection on that depot.": "ibkrNoConnection",
  "A sync is already running for this connection.": "syncBusy",
  "Large history — sync continuing on next run": "syncContinuing",
  "Large history — continuing on the next run": "syncContinuing",
  "This key can trade. In eToro choose Read only — never Write":
    "etoroWriteKey",
  "This key can trade. Create a Read-only key in eToro and try again.":
    "etoroWriteKey",
  "This key cannot read the real portfolio": "etoroReadScope",
  "This key cannot read the real portfolio. Use a Read key.": "etoroReadScope",
  "Demo keys are not supported": "etoroDemoKey",
  "Demo keys are not supported. Use a real-account Read key.": "etoroDemoKey",
  "Could not validate those keys with eToro": "etoroInvalidKey",
  "Could not validate those keys with eToro.": "etoroInvalidKey",
  "eToro connects only to a Depot account": "etoroDepot",
  "eToro connects only to a Depot account.": "etoroDepot",
  "This eToro account is already connected to another depot":
    "etoroAlreadyLinked",
  "This eToro account is already connected to another depot.":
    "etoroAlreadyLinked",
  "eToro connect is off on this instance — use CSV import": "etoroOff",
  "eToro connect is off on this instance. Use CSV import.": "etoroOff",
  "Server encryption is not configured": "encryptionOff",
  "Server encryption is not configured (INTEGRATION_SECRETS_KEY). Keys are never stored in plaintext.":
    "encryptionOff",
  "Read-only household role — ask the owner to change access": "readOnlyRole",
  "Your household role is read-only. Ask the owner to upgrade your access if you need to edit.":
    "readOnlyRole",
  "eToro rate-limited the request — try again shortly": "etoroRate",
  "eToro rate-limited the request. Try again shortly.": "etoroRate",
  "Could not reach eToro — try again": "etoroUnreachable",
  "Could not complete the eToro request.": "etoroUnreachable",
  "eToro rejected those keys": "etoroKeysRejected",
  "eToro rejected those keys.": "etoroKeysRejected",
  "eToro connection limit reached for this household.": "etoroMax",
  "No eToro connection on this account.": "etoroNoConnection",
  "Could not connect eToro.": "etoroConnectFailed",
  "Stored eToro keys are not encrypted. Disconnect and reconnect.":
    "keysNotEncrypted",
  "Cash skipped — this Read key cannot read eToro cash balances":
    "etoroCashSkipped",
  "No eToro cash on this key": "etoroCashEmpty",
  "Cash snapshot failed — depot Holen succeeded": "etoroCashFailed",
  "eToro Cash currency is not booked here": "etoroCashUnsupported",
  "WealthAPI connect is off.": "brokerOff",
  "Encryption is not configured.": "encryptionOff",
  "WealthAPI secrets are missing.": "brokerOff",
  "Connect this broker to a Depot account.": "brokerDepot",
  "Add a depot account first.": "brokerDepot",
  "This broker login is already connected to another depot.":
    "brokerAlreadyLinked",
  "This household already has the maximum broker connections.": "brokerMax",
  "This path is not Open Banking.": "notOpenBanking",
  "Pick a broker first.": "pickBroker",
  "WealthAPI rejected the session.": "brokerSession",
  "WealthAPI is rate-limiting.": "brokerRate",
  "Could not reach WealthAPI.": "brokerUnreachable",
  "Could not complete the request.": "couldNot",
  "Extended public key is required.": "zpubRequired",
  "Never enter a seed phrase or private key. Paste a zpub only.": "zpubOnly",
  "Private keys are not accepted. Paste a zpub (public) only.": "zpubOnly",
  "Only Bitcoin mainnet zpub / ypub / xpub are supported.": "btcMainnet",
  "Invalid extended public key (checksum failed).": "zpubInvalid",
  "Invalid extended public key length.": "zpubInvalid",
  "Unknown key version. Use a Bitcoin mainnet zpub (recommended), ypub, or xpub.":
    "btcMainnet",
  "xpub requires a script type. Prefer exporting a zpub.": "btcScriptType",
  "Watch-only connects only to Bitcoin wallet accounts.": "btcWalletOnly",
  "Watch-only account limit reached for this household.": "btcLimit",
  "Custom indexers are disabled.": "btcIndexerOff",
  "Custom indexer URL is not allowed.": "btcIndexerUrl",
  "Bitcoin indexer rate-limited. Try again.": "btcIndexerBusy",
  "Could not connect watch-only wallet.": "btcConnectFailed",
  "Could not reach the Bitcoin indexer.": "btcIndexerUnreachable",
  "Encryption is not configured (INTEGRATION_SECRETS_KEY). We never store a zpub without it.":
    "encryptionOff",
  "Read-only access — connect is not allowed.": "readOnlyRole",
  "Bitcoin network is busy. Wait a moment, then Sync.": "btcIndexerBusy",
  "Custom Esplora URL is missing or invalid. Check Advanced.": "btcIndexerUrl",
  "Sync failed — try Sync again.": "syncFailedRetry",
  "Connection is out of date — try Sync again.": "syncStale",
  "Sync already running — wait a moment.": "syncBusy",
  "Watch-only sync is turned off.": "btcSyncOff",
  "Invalid Bitcoin extended public key.": "zpubInvalid",
};

const CODE_KEYS: Record<string, string> = {
  BREACHED_PASSWORD: "breachedPassword",
  INVITE_EMAIL_NOT_CONFIGURED: "inviteEmailOff",
  INVITE_EMAIL_FAILED: "inviteEmailFailed",
  CASH_WALLET_OWN_ONLY: "walletOwnOnly",
  CASH_SPEND_EMPTY: "amountPositive",
  CASH_SPEND_OVER_BALANCE: "walletBelowZero",
  CASH_DEPOSIT_OVERSPEND: "walletBelowZero",
  PORTEMONNAIE_NON_NEGATIVE: "walletBelowZero",
  CASH_DEPOSIT_ALREADY_BOOKED: "depositAlreadyBooked",
  PORTEMONNAIE_NOT_CASH: "walletNotCash",
  PORTEMONNAIE_EXISTS: "walletExists",
  PORTEMONNAIE_KEEP: "walletKeep",
  PORTEMONNAIE_USE_CASH_PAGE: "walletUsePage",
  CASH_OPENING_EXISTS: "walletOpeningExists",
  CASH_OPENING_AFTER_MOVEMENT: "walletOpeningAfterEntry",
  CASH_ENTRY_LOCKED: "walletEntryLocked",
  CASH_DATE_IN_FUTURE: "walletDateFuture",
  CASH_RULE_LOCKED: "cashRuleLocked",
  INVALID_LINKED_CONTRACT: "linkLoanContract",
  RULE_DUPLICATE: "ruleDuplicate",
  SPLIT_DISABLED: "splitOff",
  SYNC_PAUSED: "syncPaused",
  ACCOUNT_AGGREGATION_SYNC_PAUSED: "syncPaused",
  CONNECTS_PAUSED: "connectsPaused",
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED: "connectsPaused",
  NOT_CONFIGURED: "openBankingOff",
  ACCOUNT_AGGREGATION_NOT_CONFIGURED: "openBankingOff",
  CONSENT_EXPIRED: "consentExpired",
  BANK_AIS_CONSENT_EXPIRED: "consentExpired",
  VENDOR_UNAVAILABLE: "vendorUnavailable",
  VENDOR_REJECTED: "vendorRejected",
  VENDOR_AUTH: "vendorAuth",
  VENDOR_PAYMENT_REQUIRED: "vendorPaymentRequired",
  STATUS_UNAVAILABLE: "vendorPaymentRequired",
  HOST_MISMATCH: "hostMismatch",
  BANK_AIS_HOST_MISMATCH: "hostMismatch",
  SCOPE_ALREADY_LINKED: "scopeLinked",
  BANK_ALREADY_LINKED: "bankLinked",
  FINAPI_BANK_CONNECTION_EXISTS: "bankLinked",
  NOT_LINKED: "linkIncomplete",
  BANK_AIS_NOT_LINKED: "linkIncomplete",
  ACCOUNT_NOT_LINKED: "linkBankFirst",
  BANK_AIS_ACCOUNT_NOT_LINKED: "linkBankFirst",
  FINAPI_RATE_LIMITED: "bankBusy",
  FEATURE_LOCKED: "featureLocked",
  QUOTA_EXCEEDED: "quotaExceeded",
  AI_MONTHLY_LIMIT_REACHED: "aiCreditsUsed",
  ACCOUNT_NOT_FOUND: "accountNotFound",
  BANK_ACCOUNT_CURRENCY_MISMATCH: "bankAccountCurrency",
  IMPORT_IBAN_MISMATCH: "importIbanMismatch",
  IMPORT_MIXED_STATEMENT: "importMixedStatement",
  IMPORT_HASH_CONFLICT: "importHashConflict",
  MOVE_ROWS_NOT_WRITABLE: "moveRowsNotWritable",
  MOVE_TOO_MANY: "moveTooMany",
  CATEGORIZE_ROWS_NOT_WRITABLE: "categorizeRowsNotWritable",
  CATEGORIZE_TOO_MANY: "categorizeTooMany",
  ACCOUNT_CURRENCY_MISMATCH: "accountCurrencyMismatch",
  CONNECTION_NOT_FOUND: "connectionNotFound",
  INVALID_STATUS: "contractStatus",
  CONTRACT_AMOUNT_STAYS: "amountStaysOnContract",
  CONTRACT_NAME_REQUIRED: "nameRequired",
  CONTRACT_BOOKINGS_UNMOVED: "bookingsNotMoved",
  INTERNAL: "unexpected",
};

const PATTERN_KEYS = [
  "couldNot",
  "unexpected",
  "featureLocked",
  "quotaExceeded",
  "aiCreditsUsed",
  "accessRefused",
  "vendorRejected",
  "vendorUnavailable",
  "vendorAuth",
  "vendorPaymentRequired",
] as const;

function isMachineToken(value: string): boolean {
  return (
    /^[A-Z][A-Z0-9_]{2,}$/.test(value) ||
    /_HTTP_\d+$/.test(value) ||
    value.startsWith("FINAPI_") ||
    value.startsWith("BANKSAPI_")
  );
}

function patternKey(value: string): string | null {
  if (!value) return null;
  if (
    value === "FINAPI_HTTP_401" ||
    value === "FINAPI_HTTP_403" ||
    value.startsWith("FINAPI_HTTP_401") ||
    value.startsWith("FINAPI_HTTP_403")
  ) {
    return "accessRefused";
  }
  if (value.startsWith("FINAPI_HTTP_4") || value === "FINAPI_WEBFORM_FAILED") {
    return "vendorRejected";
  }
  if (
    value.startsWith("FINAPI_HTTP_5") ||
    value.startsWith("BANKSAPI_HTTP_5")
  ) {
    return "vendorUnavailable";
  }
  if (value === "BANKSAPI_HTTP_402") {
    return "vendorPaymentRequired";
  }
  if (
    value === "BANKSAPI_HTTP_401" ||
    value === "BANKSAPI_HTTP_403" ||
    value === "BANKSAPI_WEBFORM_FAILED"
  ) {
    return "vendorAuth";
  }
  if (value.startsWith("WEALTHAPI_HTTP_")) return "brokerUnreachable";
  if (value.startsWith("ETORO_HTTP_5") || value.startsWith("ESPLORA_")) {
    return "vendorUnavailable";
  }
  if (value.startsWith("Feature not available on your plan")) {
    return "featureLocked";
  }
  if (value.startsWith("Plan limit reached for ")) return "quotaExceeded";
  if (/\b(?:AI|KI) credits\b/.test(value)) return "aiCreditsUsed";
  if (
    /^could not\b/i.test(value) ||
    /^failed to\b/i.test(value) ||
    /^[\w][\w '"’-]{0,48} failed\.?$/i.test(value)
  ) {
    return "couldNot";
  }
  return null;
}

/** `common.error.api` key for a public error, or null to keep the original text. */
export function captainErrorCopyKey(input: {
  message?: string | null;
  code?: string | null;
}): string | null {
  const message = input.message?.trim() ?? "";
  const code = input.code?.trim() ?? "";
  if (message && MESSAGE_KEYS[message]) return MESSAGE_KEYS[message];

  const codeOnly = !message || message === code || isMachineToken(message);
  if (code && CODE_KEYS[code] && codeOnly) return CODE_KEYS[code];

  const fromMessage = patternKey(message);
  if (fromMessage) return fromMessage;

  const fromCode = patternKey(code);
  if (fromCode && codeOnly) return fromCode;

  if (isMachineToken(message)) return "unexpected";
  return null;
}

/** Every `common.error.api` key this table can return. */
export function captainErrorApiKeys(): string[] {
  return [
    ...new Set([
      ...Object.values(MESSAGE_KEYS),
      ...Object.values(CODE_KEYS),
      ...PATTERN_KEYS,
      "brokerUnreachable",
    ]),
  ];
}

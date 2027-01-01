/**
 * Domain code → public HTTP mapping for Transport.
 * Keep messages calm and non-leaky; codes stay stable for clients.
 */

export type DomainErrorMapping = {
  status: number;
  message: string;
};

/** Budget transactions + rules + reconcile. */
export const BUDGET_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  INVALID_CATEGORY: {
    status: 400,
    message: "Choose a category from the household list.",
  },
  INVALID_AMOUNT: {
    status: 400,
    message: "Enter an amount greater than zero.",
  },
  INVALID_DATE: {
    status: 400,
    message: "Use a valid date (YYYY-MM-DD).",
  },
  SEARCH_CURSOR_MISMATCH: {
    status: 400,
    message: "That search page is out of date. Search again.",
  },
  ACCOUNT_REQUIRED: {
    status: 400,
    message: "Link this line to an account first.",
  },
  IMPORT_IBAN_MISMATCH: {
    status: 409,
    message:
      "This statement belongs to a different account. Choose the matching account or create one from the file.",
  },
  IMPORT_MIXED_STATEMENT: {
    status: 409,
    message:
      "This file contains more than one account. Import one account at a time.",
  },
  IMPORT_HASH_CONFLICT: {
    status: 409,
    message:
      "A booking with this bank identity already exists on that account.",
  },
  ACCOUNT_NOT_FOUND: {
    status: 404,
    message: "Account not found.",
  },
  INVALID_PAYEE: {
    status: 400,
    message: "Enter at least two characters from the payee name.",
  },
  INVALID_LINKED_CONTRACT: {
    status: 400,
    message: "Link a loan contract.",
  },
  INVALID_AMOUNT_RANGE: {
    status: 400,
    message: "Minimum amount cannot exceed maximum amount.",
  },
  DUPLICATE_IMPORT: {
    status: 409,
    message: "This transaction was already imported.",
  },
  RULE_DUPLICATE: {
    status: 409,
    message: "A rule with this pattern already exists.",
  },
  INVALID_RECONCILE_PAIR: {
    status: 400,
    message: "Those two lines cannot be reconciled together.",
  },
  RECONCILE_RESTORE_NOT_FOUND: {
    status: 404,
    message: "Those matched lines are no longer available to undo.",
  },
  INVALID_REORDER_ID: {
    status: 400,
    message: "orderedIds must list every rule exactly once.",
  },
  INCOMPLETE_REORDER: {
    status: 400,
    message: "orderedIds must list every rule exactly once.",
  },
  DUPLICATE_CATEGORY: {
    status: 409,
    message:
      "A budget line for this category and type already exists in that month.",
  },
  ENTRY_NOT_FOUND: {
    status: 404,
    message: "Entry not found",
  },
  SPLIT_DISABLED: {
    status: 409,
    message: "Splitting bookings is turned off.",
  },
  SPLIT_TRANSFER_PAIR: {
    status: 409,
    message: "Linked transfers cannot be split.",
  },
  SPLIT_NOT_EXPENSE: {
    status: 409,
    message: "Only spending lines can be split.",
  },
  SPLIT_OTHER_MEMBER: {
    status: 409,
    message: "You can only split bookings in this person’s book.",
  },
  SPLIT_INVALID: {
    status: 400,
    message: "Enter at least two parts that add up to the booking amount.",
  },
  SPLIT_FROZEN: {
    status: 409,
    message:
      "Undo the split before changing the bank amount, date, or account.",
  },
  MOVE_ROWS_NOT_WRITABLE: {
    status: 409,
    message:
      "Some selected bookings can't be moved (another member's or no longer there). Nothing was moved.",
  },
  MOVE_TOO_MANY: {
    status: 400,
    message: "Move at most 500 bookings at once.",
  },
  CATEGORIZE_ROWS_NOT_WRITABLE: {
    status: 409,
    message:
      "Some selected bookings can't be changed (another member's or no longer there). Nothing was changed.",
  },
  CATEGORIZE_TOO_MANY: {
    status: 400,
    message: "Set the category for at most 500 bookings at once.",
  },
  ACCOUNT_CURRENCY_MISMATCH: {
    status: 409,
    message: "The target account has another currency. Nothing was moved.",
  },
  SPLIT_LEG_DELETE: {
    status: 409,
    message: "Remove a part from the split sheet, or undo the split.",
  },
  RECEIPT_DISABLED: {
    status: 409,
    message: "Receipt matching is turned off.",
  },
  RECEIPT_NOT_AMAZON: {
    status: 400,
    message: "Use an Amazon order-history CSV (Order History).",
  },
  RECEIPT_EMPTY: {
    status: 400,
    message: "No usable Amazon orders in that file.",
  },
  RECEIPT_NO_MATCH: {
    status: 409,
    message: "No Amazon debit uniquely matches that file.",
  },
  BOOK_ENCRYPTION_UNAVAILABLE: {
    status: 503,
    message: "Household encryption is not configured.",
  },
  SPLIT_NOT_IDENTITY: {
    status: 409,
    message: "Open the original bank booking to split or undo.",
  },
  SPLIT_NOT_SPLIT: {
    status: 409,
    message: "This booking is not split.",
  },
  CASH_DEPOSIT_ALREADY_BOOKED: {
    status: 409,
    message: "This deposit is already booked.",
  },
  CASH_DEPOSIT_OVERSPEND: {
    status: 409,
    message: "A wallet is cash in hand and cannot go below zero.",
  },
  CASH_WALLET_OWN_ONLY: {
    status: 403,
    message:
      "Pick that household member to book into their cash wallet, or use your own.",
  },
  CASH_SPEND_EMPTY: {
    status: 400,
    message: "Enter an amount.",
  },
  CASH_SPEND_OVER_BALANCE: {
    status: 409,
    message: "That is more than the cash on hand.",
  },
  CASH_OPENING_EXISTS: {
    status: 409,
    message: "This wallet already has an opening balance. Edit that one.",
  },
  CASH_OPENING_AFTER_MOVEMENT: {
    status: 409,
    message: "The opening balance has to be before the first entry.",
  },
  FX_RATE_MISSING: {
    status: 409,
    message:
      "No exchange rate is available for this day yet. Try again shortly.",
  },
  CASH_ENTRY_LOCKED: {
    status: 409,
    message: "This entry comes from a withdrawal or an import.",
  },
  CASH_DATE_IN_FUTURE: {
    status: 400,
    message: "Pick today or an earlier day.",
  },
  PORTEMONNAIE_NOT_CASH: {
    status: 409,
    message:
      "Choose a cash account that is not a bank book and not connected to open banking.",
  },
  PORTEMONNAIE_EXISTS: {
    status: 409,
    message: "This person already has a wallet.",
  },
  PORTEMONNAIE_NON_NEGATIVE: {
    status: 409,
    message: "A wallet is cash in hand and cannot go below zero.",
  },
  CASH_RULE_LOCKED: {
    status: 409,
    message: "This cash rule stays. You can still edit its words.",
  },
};

/** Settings accounts create/update. */
export const ACCOUNTS_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  INVALID_NAME: {
    status: 400,
    message: "Account name must include letters or numbers.",
  },
  INVALID_IBAN: {
    status: 400,
    message: "Enter a valid IBAN or leave the field blank.",
  },
  ACCOUNT_TYPE_LOCKED: {
    status: 409,
    message:
      "This account is connected or already has bookings — keep this type.",
  },
  STATEMENT_BOOK_LOCKED: {
    status: 409,
    message:
      "This depot already has bookings or is connected. Keep the ending-value setting.",
  },
  ILLIQUID_MODULE_OFF: {
    status: 409,
    message:
      "Turn on illiquid assets in Household settings to add these assets.",
  },
  REMAINING_PRINCIPAL_NOT_ALLOWED: {
    status: 400,
    message: "Remaining principal belongs on a loan account only.",
  },
  ILLIQUID_FIELDS_NOT_ALLOWED: {
    status: 400,
    message: "Your value and loan link belong on illiquid assets only.",
  },
  YOUR_VALUE_AS_OF_REQUIRED: {
    status: 400,
    message: "Set Value as of when your value is set.",
  },
  REMAINING_PRINCIPAL_AS_OF_REQUIRED: {
    status: 400,
    message: "Set an as-of date when remaining principal is set.",
  },
  PURCHASE_DATE_REQUIRED: {
    status: 400,
    message: "Set a purchase date when purchase amount is set.",
  },
  INVALID_PAYMENT_ACCOUNT: {
    status: 400,
    message: "Payment account must be a cash account.",
  },
  LINKED_LOAN_INVALID: {
    status: 400,
    message: "Link a Loan account.",
  },
  LINKED_LOAN_TAKEN: {
    status: 409,
    message: "That loan is already linked to another illiquid asset.",
  },
  ACCOUNT_REASSIGN_CONFLICT: {
    status: 400,
    message: "Choose delete records or move bookings — not both.",
  },
  ACCOUNT_REASSIGN_NOT_FOUND: {
    status: 404,
    message: "Choose another existing account for these bookings.",
  },
  ACCOUNT_REASSIGN_INCOMPATIBLE: {
    status: 409,
    message:
      "Bookings can only move onto a matching account (same type family and currency).",
  },
  ACCOUNT_REASSIGN_COLLISION: {
    status: 409,
    message:
      "The other account already has overlapping Activity. Pick a different account.",
  },
  PORTEMONNAIE_NOT_CASH: {
    status: 409,
    message:
      "Choose a cash account that is not a bank book and not connected to open banking.",
  },
  PORTEMONNAIE_EXISTS: {
    status: 409,
    message: "This person already has a wallet.",
  },
  PORTEMONNAIE_NON_NEGATIVE: {
    status: 409,
    message: "A wallet is cash in hand and cannot go below zero.",
  },
  PORTEMONNAIE_KEEP: {
    status: 409,
    message: "This wallet stays. Change it in cash settings.",
  },
};

/** Logbook create/update common codes (mirrors logbook-api-errors). */
export const LOGBOOK_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  PORTEMONNAIE_USE_CASH_PAGE: {
    status: 409,
    message: "Cash wallet entries are edited on the wallet page.",
  },
  INVALID_SYMBOL: { status: 400, message: "Enter a valid symbol." },
  INVALID_QUANTITY: {
    status: 400,
    message: "Quantity must be greater than zero.",
  },
  INVALID_AMOUNT: { status: 400, message: "Enter a valid EUR amount." },
  ACCOUNT_NOT_FOUND: { status: 404, message: "Account not found." },
  ILLIQUID_ACCOUNT: {
    status: 400,
    message: "Illiquid assets do not take logbook entries.",
  },
  CREATE_FAILED: {
    status: 500,
    message: "Could not create transaction.",
  },
  UPDATE_FAILED: {
    status: 500,
    message: "Could not update transaction.",
  },
  INSTRUMENT_REQUIRED: {
    status: 400,
    message:
      "Set up the Price listing for this Symbol (listing market and exchange code).",
  },
  INVALID_INSTRUMENT: {
    status: 400,
    message: "Invalid instrument setup for the Price listing.",
  },
  QUOTE_TEST_FAILED: {
    status: 422,
    message: "Live quote test failed — check the Price listing.",
  },
  INVALID_STOCK_SPLIT_NOTES: {
    status: 400,
    message:
      "Stock split requires ratio notes (stock_split:before:after) with different share counts.",
  },
  INVALID_STOCK_SPLIT_QTY: {
    status: 400,
    message: "Quantity must match shares after the split.",
  },
  INVALID_STOCK_SPLIT_AMOUNT: {
    status: 400,
    message: "Stock splits must have zero amount.",
  },
  NOT_FOUND: { status: 404, message: "Transaction not found." },
};

/** Household contracts CUD (`/api/contracts`). */
export const CONTRACTS_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  NOT_FOUND: { status: 404, message: "Contract not found." },
  INVALID_STATUS: {
    status: 409,
    message: "This contract cannot change to that status.",
  },
  VALIDATION_ERROR: {
    status: 400,
    message: "Check the contract details and try again.",
  },
  CONTRACT_AMOUNT_STAYS: {
    status: 400,
    message: "That amount stays on this contract.",
  },
  CONTRACT_NAME_REQUIRED: {
    status: 400,
    message: "Name is required.",
  },
  CONTRACT_BOOKINGS_UNMOVED: {
    status: 409,
    message: "Those bookings could not be moved.",
  },
  CONTRACT_CREATE_FAILED: {
    status: 500,
    message: "Could not create contract.",
  },
  INVALID_PAYMENT_ACCOUNT: {
    status: 400,
    message: "Payment account must be a cash account.",
  },
  LINKED_LOAN_INVALID: {
    status: 400,
    message: "Link a Loan account.",
  },
};

/** Profile PATCH (`/api/settings/profile`) + avatar PUT/DELETE. */
export const PROFILE_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  DISPLAY_NAME_TOO_LONG: {
    status: 400,
    message: "Display name is too long.",
  },
  INVALID_CURRENCY: { status: 400, message: "Use a 3-letter currency code." },
  INVALID_TIMEZONE: { status: 400, message: "Timezone is invalid." },
  PROFILE_NOT_FOUND: { status: 404, message: "Profile not found." },
  AVATAR_TOO_LARGE: {
    status: 400,
    message: "Photo is too large. Choose a smaller image.",
  },
  AVATAR_INVALID_TYPE: {
    status: 400,
    message: "Use a JPG, PNG, or WebP photo.",
  },
  AVATAR_EMPTY: {
    status: 400,
    message: "Choose a photo to upload.",
  },
  AVATAR_INVALID: {
    status: 400,
    message: "That photo could not be used. Try another image.",
  },
};

/** A new way in takes a sign-in from the last 15 minutes. */
export const RECENT_SIGN_IN_REQUIRED: DomainErrorMapping = {
  status: 403,
  message: "Could not do this without a recent sign-in.",
};

/** Password change/set (`/api/settings/password`). */
export const PASSWORD_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  WEAK_PASSWORD: {
    status: 400,
    message: "Password must be at least 10 characters and hard to guess.",
  },
  BREACHED_PASSWORD: {
    status: 400,
    message:
      "This password has appeared in a known data breach. Choose a different password.",
  },
  PASSWORD_UNCHANGED: {
    status: 400,
    message: "Choose a different password than your current one.",
  },
  INVALID_CURRENT_PASSWORD: {
    status: 401,
    message: "Current password is incorrect.",
  },
  NO_PASSWORD_SET: {
    status: 400,
    message: "Set an initial password instead of changing one.",
  },
  PASSWORD_ALREADY_SET: {
    status: 400,
    message: "Password is already set. Use change password.",
  },
  CURRENT_PASSWORD_REQUIRED: {
    status: 400,
    message: "Enter your current password.",
  },
  RECENT_SIGN_IN_REQUIRED,
  USER_NOT_FOUND: { status: 404, message: "Account not found." },
};

export const TWO_FACTOR_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  TWO_FACTOR_REQUIRED: {
    status: 401,
    message: "Enter your authenticator code.",
  },
  INVALID_TWO_FACTOR: {
    status: 401,
    message: "Invalid authenticator code.",
  },
  MFA_ENCRYPTION_UNAVAILABLE: {
    status: 503,
    message: "Authenticator encryption is not configured.",
  },
  TWO_FACTOR_ALREADY_ENABLED: {
    status: 409,
    message: "Two-factor authentication is already enabled.",
  },
};

/** Passkeys (`/api/settings/passkeys`). Includes the two-factor step-up. */
export const PASSKEY_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  ...TWO_FACTOR_DOMAIN_ERROR_MAP,
  RECENT_SIGN_IN_REQUIRED,
  PASSKEY_UNAVAILABLE: {
    status: 404,
    message: "Passkeys are not available here.",
  },
  PASSKEY_INVALID: {
    status: 400,
    message: "The passkey could not be added.",
  },
  PASSKEY_NOT_CONFIRMED: {
    status: 400,
    message: "The passkey could not be confirmed.",
  },
  PASSKEY_LIMIT: { status: 409, message: "Too many passkeys." },
  PASSKEY_NOT_FOUND: { status: 404, message: "Passkey not found." },
  RATE_LIMITED: { status: 429, message: "Too many attempts." },
};

/** Email change (`/api/settings/email`). */
export const EMAIL_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  INVALID_EMAIL: { status: 400, message: "Enter a valid email address." },
  INVALID_CURRENT_PASSWORD: {
    status: 401,
    message: "Current password is incorrect.",
  },
  EMAIL_UNCHANGED: {
    status: 400,
    message: "That is already your sign-in email.",
  },
  EMAIL_EXISTS: {
    status: 409,
    message: "That email is already registered.",
  },
  NO_PASSWORD_SET: {
    status: 400,
    message: "Set a password before changing your email.",
  },
  RECENT_SIGN_IN_REQUIRED,
  EMAIL_SEND_FAILED: {
    status: 502,
    message: "The confirmation email could not be sent.",
  },
  EMAIL_CHANGE_NOT_FOUND: {
    status: 404,
    message: "Could not find an open email change.",
  },
  RATE_LIMITED: {
    status: 429,
    message: "Too many requests. Try again shortly.",
  },
  USER_NOT_FOUND: { status: 404, message: "Account not found." },
  UPDATE_FAILED: { status: 500, message: "Could not update email." },
};

/** User instruments upsert (`/api/instruments`). */
export const INSTRUMENTS_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> =
  {
    INVALID_INSTRUMENT: {
      status: 400,
      message: "Invalid instrument setup — check ticker and asset class.",
    },
    UPSERT_FAILED: {
      status: 500,
      message: "Could not save instrument — try again.",
    },
  };

/** Statement books / Fonds (`/api/fleet/statements*`). */
export const STATEMENT_DOMAIN_ERROR_MAP: Record<string, DomainErrorMapping> = {
  INVALID_JSON: {
    status: 400,
    message: "Invalid request payload.",
  },
  INVALID_DATE: {
    status: 400,
    message: "Enter a valid report date (not in the future).",
  },
  INVALID_MIX: {
    status: 400,
    message: "Equities, bonds, and other must add up to 100.",
  },
  ACCOUNT_REQUIRED: {
    status: 400,
    message: "Choose a depot or enter a new depot name.",
  },
  ACCOUNT_NOT_FOUND: {
    status: 404,
    message: "Depot not found.",
  },
  NOT_A_DEPOT: {
    status: 400,
    message: "Select a depot account for Fonds reports.",
  },
  NOT_A_STATEMENT_DEPOT: {
    status: 400,
    message:
      "This depot tracks trades. Choose or create a Fonds report depot instead.",
  },
  IDENTIFIER_REQUIRED: {
    status: 400,
    message: "Enter a valid ISIN or 6-character WKN.",
  },
  ALREADY_LISTED: {
    status: 409,
    message:
      "This ISIN or WKN is already tracked as a live market listing. Log it in Activity instead.",
  },
  HOLDING_MISSING: {
    status: 409,
    message: "Could not locate the fund holding after booking.",
  },
  FX_RATE_MISSING: {
    status: 409,
    message:
      "No exchange rate is available for this currency yet. Try again shortly.",
  },
  NOT_A_STATEMENT_FUND: {
    status: 409,
    message: "This position is a market-listed holding, not a report fund.",
  },
  LAST_REPORT_REQUIRED: {
    status: 409,
    message: "Keep at least one report, or remove the entire position instead.",
  },
  REPORT_DATE_EXISTS: {
    status: 409,
    message: "A report already exists for this date.",
  },
  NOT_FOUND: {
    status: 404,
    message: "Position or report not found.",
  },
  CREATE_FAILED: {
    status: 500,
    message: "Could not save the report position.",
  },
};

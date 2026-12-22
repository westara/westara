import { describe, expect, it } from "vitest";
import { contractDisplayNameFromPayee } from "@/lib/captain/contracts/contracts-scan-shared";
import {
  accountsForContractLoanPicker,
  canTransitionContractStatus,
  coerceStoredContractCadence,
  coerceStoredContractStatus,
  contractCountsTowardCommitted,
  contractDropsLinkedLoanOnKindChange,
  contractFormKindFields,
  contractKindFromCategory,
  contractPaymentAccountIdForSave,
  contractShowsLinkedLoan,
  contractSplitChildStatus,
  contractSplitDisplayName,
  customerNumberPatchValue,
  isContractPaymentAccountType,
  isSubscriptionBudgetCategory,
  parseContractCadence,
  parseContractKind,
  parseContractStatus,
  resolveContractAccountLinks,
  resolveContractKind,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";

describe("contractSplitChildStatus", () => {
  it("keeps paused, suggested, and active on the child", () => {
    expect(contractSplitChildStatus("paused")).toBe("paused");
    expect(contractSplitChildStatus("suggested")).toBe("suggested");
    expect(contractSplitChildStatus("active")).toBe("active");
  });

  it("does not inherit ended or rejected", () => {
    expect(contractSplitChildStatus("ended")).toBeNull();
    expect(contractSplitChildStatus("rejected")).toBeNull();
  });
});

describe("contract status machine", () => {
  it("activates suggestions only via confirm / captain", () => {
    expect(canTransitionContractStatus("suggested", "active", "confirm")).toBe(
      true,
    );
    expect(canTransitionContractStatus("suggested", "active", "captain")).toBe(
      true,
    );
    expect(canTransitionContractStatus("suggested", "active", "scan")).toBe(
      false,
    );
  });

  it("rejects suggestions via reject", () => {
    expect(canTransitionContractStatus("suggested", "rejected", "reject")).toBe(
      true,
    );
    expect(canTransitionContractStatus("rejected", "active", "scan")).toBe(
      false,
    );
    expect(canTransitionContractStatus("rejected", "active", "captain")).toBe(
      false,
    );
    expect(
      canTransitionContractStatus("rejected", "suggested", "captain"),
    ).toBe(true);
    expect(canTransitionContractStatus("rejected", "suggested", "scan")).toBe(
      false,
    );
  });

  it("never auto-revives paused or ended from the scanner", () => {
    expect(canTransitionContractStatus("paused", "active", "scan")).toBe(false);
    expect(canTransitionContractStatus("ended", "active", "scan")).toBe(false);
    expect(canTransitionContractStatus("paused", "active", "captain")).toBe(
      true,
    );
  });

  it("counts only active toward committed", () => {
    expect(contractCountsTowardCommitted("active")).toBe(true);
    expect(contractCountsTowardCommitted("paused")).toBe(false);
    expect(contractCountsTowardCommitted("suggested")).toBe(false);
    expect(contractCountsTowardCommitted("ended")).toBe(false);
    expect(contractCountsTowardCommitted("rejected")).toBe(false);
  });
});

describe("visible contract names", () => {
  it("never shows envelope ciphertext as a headline", () => {
    expect(visibleContractName("enc:book:v1:abc", "Contract")).toBe("Contract");
    expect(visibleContractName("Netflix", "Contract")).toBe("Netflix");
    expect(contractDisplayNameFromPayee("enc:book:v1:abc")).toBe("");
    expect(
      contractDisplayNameFromPayee("NETFLIX  EU  SEPA").toLowerCase(),
    ).toContain("netflix");
  });
});

describe("stored enum coercion", () => {
  it("fails closed so corrupt rows do not count as active monthly", () => {
    expect(coerceStoredContractStatus("active")).toBe("active");
    expect(coerceStoredContractStatus("nope")).toBe("ended");
    expect(coerceStoredContractCadence("yearly")).toBe("yearly");
    expect(coerceStoredContractCadence("nope")).toBe("irregular");
  });
});

describe("customerNumberPatchValue", () => {
  it("omits a blank field so an on-file number is not wiped", () => {
    expect(
      customerNumberPatchValue({ typed: "", hasCustomerNumber: true }),
    ).toBeUndefined();
    expect(
      customerNumberPatchValue({ typed: "  ", hasCustomerNumber: true }),
    ).toBeUndefined();
    expect(
      customerNumberPatchValue({ typed: "VN-1", hasCustomerNumber: true }),
    ).toBe("VN-1");
    expect(
      customerNumberPatchValue({ typed: "", hasCustomerNumber: false }),
    ).toBeUndefined();
  });
});

describe("parsers", () => {
  it("accepts locked enums only", () => {
    expect(parseContractStatus("active")).toBe("active");
    expect(parseContractStatus("nope")).toBeNull();
    expect(parseContractCadence("yearly")).toBe("yearly");
    expect(parseContractKind("telecom")).toBe("telecom");
    expect(parseContractKind("abo")).toBeNull();
  });
});

describe("kind from category", () => {
  it("maps 1:1 budget categories, including aliases", () => {
    expect(contractKindFromCategory("Rent")).toBe("rent");
    expect(contractKindFromCategory("Housing")).toBe("rent");
    expect(contractKindFromCategory("Utilities")).toBe("utility");
    expect(contractKindFromCategory("Insurance")).toBe("insurance");
    expect(contractKindFromCategory("Car Insurance")).toBe("insurance");
    expect(contractKindFromCategory("Debt Repayment")).toBe("loan");
    expect(contractKindFromCategory("Debt repayment")).toBe("loan");
  });

  it("does not infer a kind for subscriptions or custom labels", () => {
    expect(contractKindFromCategory("Subscriptions")).toBeNull();
    expect(contractKindFromCategory("Miscellaneous")).toBeNull();
    expect(contractKindFromCategory("Kindergarten")).toBeNull();
    expect(contractKindFromCategory("")).toBeNull();
    expect(contractKindFromCategory(null)).toBeNull();
  });

  it("lets derived kind win over a chosen value", () => {
    expect(resolveContractKind("Rent", "streaming")).toBe("rent");
    expect(resolveContractKind("Subscriptions", "streaming")).toBe("streaming");
    expect(resolveContractKind("Subscriptions", null)).toBeNull();
    expect(resolveContractKind(null, "telecom")).toBe("telecom");
    expect(
      contractFormKindFields(resolveContractKind("Subscriptions", null)),
    ).toEqual({});
    expect(contractFormKindFields(resolveContractKind("Rent", null))).toEqual({
      kind: "rent",
    });
  });

  it("treats the Subscriptions category as the subscription", () => {
    expect(isSubscriptionBudgetCategory("Subscriptions")).toBe(true);
    expect(isSubscriptionBudgetCategory("Subscription")).toBe(true);
    expect(isSubscriptionBudgetCategory("  Subscriptions  ")).toBe(true);
    expect(isSubscriptionBudgetCategory("Rent")).toBe(false);
    expect(isSubscriptionBudgetCategory("Insurance")).toBe(false);
    expect(isSubscriptionBudgetCategory("Kindergarten")).toBe(false);
    expect(isSubscriptionBudgetCategory("")).toBe(false);
    expect(isSubscriptionBudgetCategory(null)).toBe(false);
  });

  it("shows linked loan for a loan installment, and while a stray link can be cleared", () => {
    expect(
      contractShowsLinkedLoan({
        category: "Debt Repayment",
        kind: null,
        linkedLoanAccountId: null,
      }),
    ).toBe(true);
    expect(
      contractShowsLinkedLoan({
        category: "Subscriptions",
        kind: "loan",
        linkedLoanAccountId: "",
      }),
    ).toBe(true);
    expect(
      contractShowsLinkedLoan({
        category: "Rent",
        kind: "loan",
        linkedLoanAccountId: null,
      }),
    ).toBe(false);
    expect(
      contractShowsLinkedLoan({
        category: "Rent",
        kind: null,
        linkedLoanAccountId: "mortgage",
      }),
    ).toBe(true);
    expect(
      contractShowsLinkedLoan({
        category: "Insurance",
        kind: "insurance",
        linkedLoanAccountId: "  ",
      }),
    ).toBe(false);
  });

  it("drops the link only when the obligation stops being a loan", () => {
    expect(
      contractDropsLinkedLoanOnKindChange({
        fromCategory: "Debt Repayment",
        fromKind: "loan",
        toCategory: "Rent",
        toKind: "rent",
      }),
    ).toBe(true);
    expect(
      contractDropsLinkedLoanOnKindChange({
        fromCategory: "Subscriptions",
        fromKind: "loan",
        toCategory: "Subscriptions",
        toKind: "streaming",
      }),
    ).toBe(true);
    expect(
      contractDropsLinkedLoanOnKindChange({
        fromCategory: "Rent",
        fromKind: "rent",
        toCategory: "Insurance",
        toKind: "insurance",
      }),
    ).toBe(false);
    expect(
      contractDropsLinkedLoanOnKindChange({
        fromCategory: "Debt Repayment",
        fromKind: "loan",
        toCategory: "Subscriptions",
        toKind: "loan",
      }),
    ).toBe(false);
  });
});

describe("contract payment field save", () => {
  it("keeps a stored giro until accounts have loaded", () => {
    expect(
      contractPaymentAccountIdForSave({
        paymentAccountId: "giro",
        accountsLoaded: false,
        accounts: [],
      }),
    ).toBe("giro");
  });

  it("keeps cash that is missing from the active picker", () => {
    expect(
      contractPaymentAccountIdForSave({
        paymentAccountId: "giro",
        accountsLoaded: true,
        accounts: [{ id: "giro", accountType: "bank_cash" }],
      }),
    ).toBe("giro");
    expect(
      contractPaymentAccountIdForSave({
        paymentAccountId: "gone",
        accountsLoaded: true,
        accounts: [{ id: "other-giro", accountType: "bank_cash" }],
      }),
    ).toBe("gone");
  });

  it("drops a known non-cash id off payment", () => {
    expect(
      contractPaymentAccountIdForSave({
        paymentAccountId: "mortgage",
        accountsLoaded: true,
        accounts: [{ id: "mortgage", accountType: "other" }],
      }),
    ).toBe("");
  });
});

describe("contract account links", () => {
  it("keeps cash on payment and a typed loan on linked loan", () => {
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "giro",
        linkedLoanAccountId: "loan",
        paymentAccountType: "bank_cash",
      }),
    ).toEqual({ paymentAccountId: "giro", linkedLoanAccountId: "loan" });
    expect(isContractPaymentAccountType("bank_cash")).toBe(true);
    expect(isContractPaymentAccountType("other")).toBe(false);
  });

  it("moves a loan-eligible other from payment onto linked loan", () => {
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "mortgage",
        paymentAccountType: "other",
        paymentRemoteKind: "loan",
      }),
    ).toEqual({
      paymentAccountId: null,
      linkedLoanAccountId: "mortgage",
    });
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "manual-other",
        paymentAccountType: "other",
        paymentRemoteKind: null,
      }),
    ).toEqual({
      paymentAccountId: null,
      linkedLoanAccountId: "manual-other",
    });
  });

  it("does not treat membership or depot as a payment or a loan heal", () => {
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "gym",
        linkedLoanAccountId: "kept",
        paymentAccountType: "other",
        paymentRemoteKind: "membership",
      }),
    ).toEqual({ paymentAccountId: null, linkedLoanAccountId: "kept" });
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "depot",
        paymentAccountType: "bank_portfolio",
      }),
    ).toEqual({ paymentAccountId: null, linkedLoanAccountId: null });
  });

  it("keeps an explicit linked loan when payment is also a loan shell", () => {
    expect(
      resolveContractAccountLinks({
        paymentAccountId: "wrong",
        linkedLoanAccountId: "right",
        paymentAccountType: "other",
        paymentRemoteKind: "loan",
      }),
    ).toEqual({ paymentAccountId: null, linkedLoanAccountId: "right" });
  });
});

describe("accountsForContractLoanPicker", () => {
  const rows = [
    {
      id: "giro",
      name: "Giro",
      isActive: true,
      accountType: "bank_cash",
    },
    {
      id: "loan",
      name: "Mortgage",
      isActive: true,
      accountType: "other",
      aisRemoteKind: "loan",
    },
    {
      id: "gym",
      name: "Gym",
      isActive: true,
      accountType: "other",
      aisRemoteKind: "membership",
    },
    {
      id: "old",
      name: "Old loan",
      isActive: false,
      accountType: "other",
      aisRemoteKind: "loan",
    },
    {
      id: "manual",
      name: "Car loan",
      isActive: true,
      accountType: "other",
    },
    {
      id: "typed",
      name: "House loan",
      isActive: true,
      accountType: "loan",
    },
  ];

  it("lists active loan accounts, not cash or membership", () => {
    expect(accountsForContractLoanPicker(rows).map((row) => row.id)).toEqual([
      "manual",
      "typed",
      "loan",
    ]);
  });

  it("keeps the current linked loan even when inactive", () => {
    expect(
      accountsForContractLoanPicker(rows, "old").map((row) => row.id),
    ).toEqual(["manual", "typed", "loan", "old"]);
  });
});

describe("contractSplitDisplayName", () => {
  it("names the new contract with the amount in the captain locale", () => {
    expect(contractSplitDisplayName("Apple", 2.99, "de-DE")).toBe(
      "Apple · 2,99",
    );
    expect(contractSplitDisplayName("  ", 2.99, "de-DE")).toBe("2,99");
  });

  it("stops at the contract name length", () => {
    const name = contractSplitDisplayName("A".repeat(220), 2.99, "de-DE");
    expect(name.length).toBeLessThanOrEqual(200);
    expect(name.startsWith("A")).toBe(true);
  });
});

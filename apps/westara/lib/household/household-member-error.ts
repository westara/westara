export class HouseholdMemberError extends Error {
  readonly code:
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "INVALID_ROLE"
    | "OWNER_PROTECTED"
    | "CONFIRM_MISMATCH"
    | "DISBAND_NOT_ALLOWED"
    | "END_SHARING_EMPTY";

  constructor(code: HouseholdMemberError["code"], message: string) {
    super(message);
    this.name = "HouseholdMemberError";
    this.code = code;
  }
}

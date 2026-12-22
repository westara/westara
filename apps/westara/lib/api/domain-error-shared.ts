/**
 * Typed domain failure — prefer over `throw new Error("CODE")`.
 * Transport maps `code` → HTTP status + public message via mapApiError.
 */

export class DomainError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  /** Safe client extras (e.g. existingRuleId on RULE_DUPLICATE). */
  readonly details: Record<string, string> | undefined;

  constructor(
    code: string,
    options?: {
      message?: string;
      httpStatus?: number;
      cause?: unknown;
      details?: Record<string, string>;
    },
  ) {
    super(
      options?.message ?? code,
      options?.cause ? { cause: options.cause } : undefined,
    );
    this.name = "DomainError";
    this.code = code;
    this.httpStatus = options?.httpStatus ?? 400;
    this.details = options?.details;
  }
}

/** True when err is DomainError with code, or legacy `Error(code)` string throw. */
export function isDomainErrorCode(err: unknown, code: string): boolean {
  if (err instanceof DomainError) return err.code === code;
  return err instanceof Error && err.message === code;
}

/** Extract machine code from DomainError or legacy string-throw Errors. */
export function domainErrorCode(err: unknown): string | null {
  if (err instanceof DomainError) return err.code;
  if (err instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(err.message)) {
    return err.message;
  }
  return null;
}

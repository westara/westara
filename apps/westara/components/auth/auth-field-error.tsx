import { AUTH_FIELD_ERROR_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";

type AuthFieldErrorProps = {
  id?: string;
  children?: string | null;
};

/**
 * Field-level validation under conversion inputs.
 * Prefer pairing with `aria-invalid` + `aria-describedby` on the control.
 */
export function AuthFieldError({ id, children }: AuthFieldErrorProps) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className={AUTH_FIELD_ERROR_CLASS}>
      {children}
    </p>
  );
}

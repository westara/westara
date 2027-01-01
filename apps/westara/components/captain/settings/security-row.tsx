import type { ComponentProps, ReactNode } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * One line on the Security page: icon, name, one detail, one action.
 *
 * On a phone the button takes most of the width beside it, so a `long` detail
 * runs below the button instead of in a narrow column.
 */
export function SecurityRow({
  id,
  icon,
  title,
  tip,
  tipAria,
  badge,
  detail,
  action,
  long = false,
  nested = false,
}: {
  id?: string;
  icon: ReactNode;
  title: string;
  tip?: string;
  tipAria?: string;
  badge?: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  long?: boolean;
  /** Belongs to the row above it. */
  nested?: boolean;
}) {
  const below = long && Boolean(action);
  return (
    <div
      id={id}
      className={cn(
        "profile-settings-row grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3",
        nested && "bg-muted/20",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "col-start-1 row-start-1 flex size-9 items-center justify-center text-muted-foreground sm:row-span-2 [&_svg]:size-[1.125rem]",
          !below && "row-span-2",
          !nested && "rounded-full border border-border/70",
        )}
      >
        {icon}
      </span>
      <div
        className={cn(
          "col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1",
          detail ? (below ? "sm:self-end" : "self-end") : "row-span-2",
        )}
      >
        <div className="flex min-w-0 items-center gap-1">
          <p className="min-w-0 hyphens-auto text-[0.9375rem] font-medium leading-snug text-card-foreground wrap-anywhere sm:text-sm">
            {title}
          </p>
          {tip ? (
            <CaptainInfoTip text={tip} ariaLabel={tipAria || tip} />
          ) : null}
        </div>
        {badge}
      </div>
      {action ? (
        <div
          className={cn(
            "col-start-3 row-start-1 justify-self-end sm:row-span-2",
            !below && "row-span-2",
          )}
        >
          {action}
        </div>
      ) : null}
      {detail ? (
        <p
          className={cn(
            "captain-type-meta col-start-2 row-start-2 mt-0.5 self-start leading-snug text-pretty text-muted-foreground wrap-anywhere",
            below
              ? "col-end-4 sm:col-end-3"
              : action
                ? "col-end-3"
                : "col-end-4",
          )}
        >
          {detail}
        </p>
      ) : null}
    </div>
  );
}

/** A line with nothing but a button, under the rows it belongs to. */
export function SecurityActionRow({
  nested = false,
  children,
}: {
  nested?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "profile-settings-row flex flex-wrap items-center gap-2",
        nested && "bg-muted/20",
      )}
    >
      {children}
    </div>
  );
}

/** The one button of a row: the same everywhere on the Security page. */
export function SecurityAction({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "captain-button-outline captain-touch h-11 px-4 sm:h-9 sm:px-3.5",
        className,
      )}
      {...props}
    />
  );
}

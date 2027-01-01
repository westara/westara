"use client";

import { Trash2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LOGBOOK_FORM_BTN_DESTRUCTIVE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

/**
 * Delete in the footer of a drawer, above Cancel and Save. It never deletes by
 * itself: it opens `CaptainConfirmDialog`, which asks and then does it.
 */
export function CaptainDeleteButton({
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "type"> & {
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        LOGBOOK_FORM_BTN_DESTRUCTIVE,
        "captain-touch h-11 min-h-11 w-full gap-2 sm:h-10 sm:min-h-10",
        className,
      )}
      {...props}
    >
      <Trash2 className="size-4" aria-hidden />
      {children}
    </Button>
  );
}

import type { LucideIcon } from "lucide-react";
import type { MutableRefObject, SetStateAction } from "react";

import type { LogbookFormValues } from "@/lib/captain/reports/logbook-form-shared";
import {
  LOGBOOK_FORM_FIELD_GRID,
  LOGBOOK_FORM_FIELD_STACK,
  LOGBOOK_FORM_INPUT_CLS,
  LOGBOOK_FORM_SELECT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

export const INPUT_CLS = cn(
  LOGBOOK_FORM_INPUT_CLS,
  "captain-touch max-md:h-11 max-md:min-h-11 max-md:text-base",
);
export const SELECT_CLS = LOGBOOK_FORM_SELECT_CLS;
export const FIELD_STACK = LOGBOOK_FORM_FIELD_STACK;
export const FIELD_GRID = LOGBOOK_FORM_FIELD_GRID;

export type LogbookTouchValues = (
  action: SetStateAction<LogbookFormValues>,
) => void;

export type LogbookTransactionTypeOption = {
  value: string;
  label: string;
  icon?: LucideIcon;
};

export type LogbookBooleanRef = MutableRefObject<boolean>;

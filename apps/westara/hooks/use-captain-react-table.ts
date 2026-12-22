"use client";

/**
 * Thin wrapper around TanStack `useReactTable`.
 *
 * TanStack Table returns unstable function refs; React Compiler marks the library
 * as incompatible. Centralize the justified suppression here so call sites stay clean.
 */

import { type TableOptions, useReactTable } from "@tanstack/react-table";

export function useCaptainReactTable<TData extends object>(
  options: TableOptions<TData>,
) {
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table unstable function refs; expected library behavior
  return useReactTable(options);
}

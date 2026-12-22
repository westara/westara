"use client";

import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";

type HeaderActionSlotValue = {
  element: HTMLElement | null;
};

const HeaderActionSlotContext = createContext<HeaderActionSlotValue | null>(
  null,
);

function subscribeHydrated() {
  return () => {};
}

function hydratedOnClient() {
  return true;
}

function hydratedOnServer() {
  return false;
}

/** False while SSR and hydration replay the server HTML. */
function useHasHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydrated,
    hydratedOnClient,
    hydratedOnServer,
  );
}

/**
 * Page overflow renders in the header, after any other header actions.
 * `pending` until the slot node is mounted, so the button does not flash in the body.
 */
function usePageOverflowHost(): HTMLElement | "pending" | "inline" {
  const slot = useContext(HeaderActionSlotContext);
  if (!slot) return "inline";
  return slot.element ?? "pending";
}

type CaptainPageHeaderSlotShellProps = ComponentProps<typeof CaptainPageShell>;

/**
 * Product page shell with a last-on-the-right slot for the page overflow.
 * Body toolbars portal into it. Übersicht does not use this shell.
 */
export function CaptainPageHeaderSlotShell({
  actions,
  children,
  ...rest
}: CaptainPageHeaderSlotShellProps) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const slot = useMemo(() => ({ element }), [element]);

  // A ref setState during hydration renders the menu before the server HTML
  // has it, and the next node (the filter panel) is compared to the button.
  useEffect(() => {
    setElement(nodeRef.current);
  }, []);

  return (
    <HeaderActionSlotContext.Provider value={slot}>
      <CaptainPageShell
        {...rest}
        actions={
          <>
            {actions}
            <div
              ref={nodeRef}
              className="inline-flex items-center empty:hidden"
            />
          </>
        }
      >
        {children}
      </CaptainPageShell>
    </HeaderActionSlotContext.Provider>
  );
}

export function PageOverflowPortal({ children }: { children: ReactNode }) {
  const host = usePageOverflowHost();
  const hydrated = useHasHydrated();
  // Fleet suspends on useSearchParams, so the shell can publish the slot
  // before this toolbar hydrates. Rendering the menu then compares the
  // button to empty server HTML.
  if (!hydrated || host === "pending") return null;
  if (host === "inline") return children;
  return createPortal(children, host);
}

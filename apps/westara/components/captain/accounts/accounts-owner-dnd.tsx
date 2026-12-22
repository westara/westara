"use client";

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  type Modifier,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { accountListNativeCurrencyCue } from "@/lib/captain/accounts/account-currency-shared";
import {
  accountOwnerGroupKey,
  parseAccountOwnerDragId,
  resolveAccountOwnerMove,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";
import {
  accountListIsPortemonnaie,
  isCardAccount,
  isCashOnHandAccount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

/** Eat the synthetic click after a drop; do not linger for later clicks. */
const SKIP_CLICK_MS = 400;

/** Pin the small overlay to the pointer, not the full row/card origin. */
const snapOverlayToPointer: Modifier = ({
  activatorEvent,
  draggingNodeRect,
  overlayNodeRect,
  transform,
}) => {
  if (!activatorEvent || !draggingNodeRect) return transform;
  const pointer = getEventCoordinates(activatorEvent);
  if (!pointer) return transform;
  const overlay = overlayNodeRect ?? draggingNodeRect;
  return {
    ...transform,
    x: transform.x + pointer.x - draggingNodeRect.left - overlay.width / 2,
    y: transform.y + pointer.y - draggingNodeRect.top - overlay.height / 2,
  };
};

export type AccountsOwnerDragPreview = {
  ownerKey: string;
  name: string;
  accountType: string;
  logoUrl?: string | null;
  institutionName?: string | null;
  ibanLast4?: string | null;
  hasBankLink?: boolean;
  isPortemonnaie?: boolean;
  statementBook?: boolean;
  aisRemoteKind?: string | null;
  nativeCurrency?: string | null;
  network?: string | null;
  totalValue: number;
};

export function accountsOwnerDragData(
  preview: AccountsOwnerDragPreview,
): AccountsOwnerDragPreview {
  return preview;
}

function readOwnerDragPreview(data: unknown): AccountsOwnerDragPreview | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Partial<AccountsOwnerDragPreview>;
  if (typeof row.name !== "string" || typeof row.accountType !== "string") {
    return null;
  }
  return {
    ownerKey: typeof row.ownerKey === "string" ? row.ownerKey : "",
    name: row.name,
    accountType: row.accountType,
    logoUrl: row.logoUrl,
    institutionName: row.institutionName,
    ibanLast4: row.ibanLast4,
    hasBankLink: row.hasBankLink,
    isPortemonnaie: row.isPortemonnaie === true,
    statementBook: row.statementBook === true,
    aisRemoteKind: row.aisRemoteKind,
    nativeCurrency: row.nativeCurrency,
    network: typeof row.network === "string" ? row.network : null,
    totalValue: typeof row.totalValue === "number" ? row.totalValue : 0,
  };
}

type AccountsOwnerDndProps = {
  children: ReactNode;
  onMoveToOwner: (accountId: string, ownerLabel: string | null) => void;
  baseCurrency?: string;
};

export function AccountsOwnerDnd({
  children,
  onMoveToOwner,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
}: AccountsOwnerDndProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor),
  );
  const [preview, setPreview] = useState<AccountsOwnerDragPreview | null>(null);
  const skipClickUntilRef = useRef(0);
  const skipClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSkipClick = useCallback(() => {
    skipClickUntilRef.current = 0;
    if (skipClickTimerRef.current != null) {
      clearTimeout(skipClickTimerRef.current);
      skipClickTimerRef.current = null;
    }
  }, []);

  const armSkipClick = useCallback(() => {
    skipClickUntilRef.current = Date.now() + SKIP_CLICK_MS;
    if (skipClickTimerRef.current != null) {
      clearTimeout(skipClickTimerRef.current);
    }
    skipClickTimerRef.current = setTimeout(() => {
      skipClickUntilRef.current = 0;
      skipClickTimerRef.current = null;
    }, SKIP_CLICK_MS);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (Date.now() >= skipClickUntilRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      clearSkipClick();
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearSkipClick();
    };
  }, [clearSkipClick]);

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      armSkipClick();
      setPreview(readOwnerDragPreview(event.active.data.current));
    },
    [armSkipClick],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      armSkipClick();
      setPreview(null);
      const rawKey = event.active.data.current?.ownerKey;
      const fromKey = accountOwnerGroupKey(
        typeof rawKey === "string" ? rawKey : "",
      );
      const next = resolveAccountOwnerMove(
        fromKey,
        event.over ? String(event.over.id) : null,
      );
      if (next === undefined) return;
      const accountId = parseAccountOwnerDragId(String(event.active.id));
      if (!accountId) return;
      onMoveToOwner(accountId, next);
    },
    [armSkipClick, onMoveToOwner],
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) =>
        args.pointerCoordinates ? pointerWithin(args) : closestCorners(args)
      }
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setPreview(null);
        clearSkipClick();
      }}
    >
      {children}
      <DragOverlay
        dropAnimation={null}
        modifiers={[snapOverlayToPointer]}
        className="pointer-events-none cursor-grabbing"
        style={{ width: "max-content", height: "auto" }}
      >
        {preview ? (
          <AccountsOwnerDragCard
            preview={preview}
            baseCurrency={baseCurrency}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function AccountsOwnerDragCard({
  preview,
  baseCurrency,
}: {
  preview: AccountsOwnerDragPreview;
  baseCurrency: string;
}) {
  const copy = useAccountsCopy();
  const formatLocale = useFormatLocale();
  const typeLabel = copy.accountRowTypeLabel(preview);
  const portemonnaie = accountListIsPortemonnaie(preview);
  const nativeCue = accountListNativeCurrencyCue(
    preview.nativeCurrency,
    baseCurrency,
    {
      accountName: preview.name,
      accountType: preview.accountType,
    },
  );

  return (
    <div className="flex w-[min(20rem,calc(100vw-2rem))] items-center gap-2.5 rounded-xl border border-border/60 bg-popover px-3 py-2.5 text-popover-foreground shadow-md">
      <AccountTypeMark
        type={preview.accountType}
        label={typeLabel}
        logoUrl={preview.logoUrl}
        institutionName={preview.institutionName}
        cashOnHand={portemonnaie || isCashOnHandAccount(preview)}
        accent={portemonnaie}
        card={isCardAccount(preview)}
        statementBook={preview.statementBook === true}
        bitcoinMark
        btcChain={preview.network}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-tight">
          {preview.name}
          {nativeCue ? (
            <span className="ml-1.5 captain-type-meta font-mono font-normal tabular-nums tracking-wide text-muted-foreground">
              {nativeCue}
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 truncate captain-type-meta text-muted-foreground">
          {typeLabel}
        </p>
      </div>
      <p className="shrink-0 font-mono text-sm font-medium tabular-nums text-[var(--captain-gold)]">
        <FormattedAmount
          text={formatMoney(
            preview.totalValue,
            baseCurrency,
            true,
            formatLocale,
          )}
        />
      </p>
    </div>
  );
}

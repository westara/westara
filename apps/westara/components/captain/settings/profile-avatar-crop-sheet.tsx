"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import {
  AVATAR_CROP_ZOOM_MAX,
  AVATAR_CROP_ZOOM_MIN,
  type AvatarCropState,
  applyAvatarZoomAtCenter,
  avatarDisplaySize,
  avatarNaturalCropRect,
  clampAvatarPan,
  initialAvatarCropState,
  rubberbandAvatarPan,
} from "@/lib/captain/profile/avatar-crop-shared";
import type { AvatarSourceImage } from "@/lib/captain/profile/avatar-image-client";
import { cn } from "@/lib/utils";

/** Fixed crop viewport — calm square, mobile-friendly. */
const CROP_VIEWPORT_PX = 280;
/** Keyboard pan step in viewport px. */
const KEY_PAN_STEP = 12;

export type ProfileAvatarCropCopy = {
  title: string;
  subtitle: string;
  zoomLabel: string;
  zoomAria: string;
  dragHint: string;
  cancel: string;
  apply: string;
  applying: string;
};

type ProfileAvatarCropSheetProps = {
  open: boolean;
  source: AvatarSourceImage | null;
  copy: ProfileAvatarCropCopy;
  applying?: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (crop: {
    sx: number;
    sy: number;
    side: number;
  }) => void | Promise<void>;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  originPanX: number;
  originPanY: number;
  /** Zoom at pointer-down — end drag if zoom changes mid-gesture. */
  originZoom: number;
};

type CropBodyProps = {
  source: AvatarSourceImage;
  copy: ProfileAvatarCropCopy;
  applying: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: ProfileAvatarCropSheetProps["onApply"];
};

/**
 * Drag-to-pan + zoom for one source image.
 * Parent remounts via `key={objectUrl}` so crop state resets without effects.
 */
function ProfileAvatarCropBody({
  source,
  copy,
  applying,
  onOpenChange,
  onApply,
}: CropBodyProps) {
  const zoomId = useId();
  const hintId = useId();
  const viewportRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  /** Latest values for native wheel (synced in effects — not during render). */
  const cropRef = useRef<AvatarCropState | null>(null);
  const sourceRef = useRef(source);
  const applyingRef = useRef(applying);

  const [crop, setCrop] = useState<AvatarCropState>(() =>
    initialAvatarCropState(
      { width: source.width, height: source.height },
      CROP_VIEWPORT_PX,
    ),
  );

  useEffect(() => {
    cropRef.current = crop;
  }, [crop]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    applyingRef.current = applying;
  }, [applying]);

  const display = avatarDisplaySize(
    { width: source.width, height: source.height },
    CROP_VIEWPORT_PX,
    crop.zoom,
  );

  const cancelDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (applying) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originPanX: crop.panX,
        originPanY: crop.panY,
        originZoom: crop.zoom,
      };
    },
    [applying, crop.panX, crop.panY, crop.zoom],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (crop.zoom !== drag.originZoom) {
        cancelDrag();
        return;
      }
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const next = rubberbandAvatarPan(
        { width: source.width, height: source.height },
        CROP_VIEWPORT_PX,
        drag.originZoom,
        {
          panX: drag.originPanX + dx,
          panY: drag.originPanY + dy,
        },
      );
      setCrop((prev) => ({ ...prev, panX: next.panX, panY: next.panY }));
    },
    [cancelDrag, crop.zoom, source.height, source.width],
  );

  const endDrag = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // already released
      }
      setCrop((prev) => ({
        ...prev,
        ...clampAvatarPan(
          { width: source.width, height: source.height },
          CROP_VIEWPORT_PX,
          prev.zoom,
          prev,
        ),
      }));
    },
    [source.height, source.width],
  );

  const onZoomChange = useCallback(
    (value: number) => {
      cancelDrag();
      setCrop((prev) =>
        applyAvatarZoomAtCenter(
          { width: source.width, height: source.height },
          CROP_VIEWPORT_PX,
          prev,
          value,
        ),
      );
    },
    [cancelDrag, source.height, source.width],
  );

  // Non-passive wheel so preventDefault stops sheet body scroll.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (event: WheelEvent) => {
      const src = sourceRef.current;
      const current = cropRef.current;
      if (!src || applyingRef.current || !current) return;
      event.preventDefault();
      event.stopPropagation();
      cancelDrag();
      const delta = event.deltaY > 0 ? -0.08 : 0.08;
      setCrop((prev) =>
        applyAvatarZoomAtCenter(
          { width: src.width, height: src.height },
          CROP_VIEWPORT_PX,
          prev,
          prev.zoom + delta,
        ),
      );
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [cancelDrag]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (applying) return;
      const step = event.shiftKey ? KEY_PAN_STEP * 2 : KEY_PAN_STEP;
      let dx = 0;
      let dy = 0;
      switch (event.key) {
        case "ArrowLeft":
          dx = step;
          break;
        case "ArrowRight":
          dx = -step;
          break;
        case "ArrowUp":
          dy = step;
          break;
        case "ArrowDown":
          dy = -step;
          break;
        case "+":
        case "=":
          event.preventDefault();
          onZoomChange(crop.zoom + 0.1);
          return;
        case "-":
        case "_":
          event.preventDefault();
          onZoomChange(crop.zoom - 0.1);
          return;
        default:
          return;
      }
      event.preventDefault();
      cancelDrag();
      setCrop((prev) => ({
        ...prev,
        ...clampAvatarPan(
          { width: source.width, height: source.height },
          CROP_VIEWPORT_PX,
          prev.zoom,
          {
            panX: prev.panX + dx,
            panY: prev.panY + dy,
          },
        ),
      }));
    },
    [
      applying,
      cancelDrag,
      crop.zoom,
      onZoomChange,
      source.height,
      source.width,
    ],
  );

  const handleApply = useCallback(() => {
    if (applying) return;
    const rect = avatarNaturalCropRect(
      { width: source.width, height: source.height },
      CROP_VIEWPORT_PX,
      crop,
    );
    void onApply(rect);
  }, [applying, crop, onApply, source.height, source.width]);

  // Object-URL preview; pixel-exact layout for pan/scale math (not next/image).
  const previewImage = (
    // biome-ignore lint/performance/noImgElement: crop preview needs pixel-exact layout
    <img // eslint-disable-line @next/next/no-img-element -- local blob URL; next/image not needed
      src={source.objectUrl}
      alt=""
      draggable={false}
      className="pointer-events-none absolute max-w-none"
      style={{
        width: display.width,
        height: display.height,
        left: crop.panX,
        top: crop.panY,
      }}
    />
  );

  return (
    <>
      <BudgetSheetHeader title={copy.title} subtitle={copy.subtitle} />
      <BudgetSheetBody className="items-center gap-4">
        <button
          type="button"
          ref={viewportRef}
          aria-label={copy.title}
          aria-describedby={hintId}
          disabled={applying}
          className={cn(
            "relative mx-auto block touch-none select-none overflow-hidden rounded-2xl p-0",
            "border border-border/60 bg-muted/40",
            "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--captain-gold)_12%,transparent)]",
            "cursor-grab active:cursor-grabbing",
            "captain-focus-ring outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
            "disabled:cursor-not-allowed disabled:opacity-70",
          )}
          style={{ width: CROP_VIEWPORT_PX, height: CROP_VIEWPORT_PX }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        >
          {previewImage}
          <span
            className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-[var(--captain-gold)]/35"
            aria-hidden
          />
        </button>

        <p
          id={hintId}
          className="captain-type-meta max-w-sm text-center text-pretty text-muted-foreground"
        >
          {copy.dragHint}
        </p>

        <div className="w-full max-w-[280px] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={zoomId}
              className="captain-type-meta text-muted-foreground"
            >
              {copy.zoomLabel}
            </label>
            <span className="font-mono captain-type-meta tabular-nums text-muted-foreground">
              {crop.zoom.toFixed(1)}×
            </span>
          </div>
          <input
            id={zoomId}
            type="range"
            min={AVATAR_CROP_ZOOM_MIN}
            max={AVATAR_CROP_ZOOM_MAX}
            step={0.01}
            value={crop.zoom}
            disabled={applying}
            aria-label={copy.zoomAria}
            onChange={(e) => onZoomChange(Number(e.target.value))}
            className={cn(
              "captain-range w-full cursor-pointer",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          />
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter>
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-button-outline"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            type="button"
            variant="gold"
            className="captain-button-gold"
            disabled={applying}
            onClick={handleApply}
          >
            {applying ? copy.applying : copy.apply}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
    </>
  );
}

/**
 * Drag-to-pan + zoom slider square crop for profile photos.
 * Viewport is fixed; image moves underneath (cover semantics).
 */
export function ProfileAvatarCropSheet({
  open,
  source,
  copy,
  applying = false,
  onOpenChange,
  onApply,
}: ProfileAvatarCropSheetProps) {
  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange}>
      {source ? (
        <ProfileAvatarCropBody
          key={source.objectUrl}
          source={source}
          copy={copy}
          applying={applying}
          onOpenChange={onOpenChange}
          onApply={onApply}
        />
      ) : (
        <>
          <BudgetSheetHeader title={copy.title} subtitle={copy.subtitle} />
          <BudgetSheetBody className="items-center gap-4">
            <div
              className="mx-auto rounded-2xl border border-border/60 bg-muted/40"
              style={{ width: CROP_VIEWPORT_PX, height: CROP_VIEWPORT_PX }}
              aria-hidden
            />
            <p className="captain-type-meta max-w-sm text-center text-pretty text-muted-foreground">
              {copy.dragHint}
            </p>
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className="captain-button-outline"
                disabled={applying}
                onClick={() => onOpenChange(false)}
              >
                {copy.cancel}
              </Button>
              <Button
                type="button"
                variant="gold"
                className="captain-button-gold"
                disabled
              >
                {applying ? copy.applying : copy.apply}
              </Button>
            </CaptainDecisionRow>
          </BudgetSheetFooter>
        </>
      )}
    </BudgetSheet>
  );
}

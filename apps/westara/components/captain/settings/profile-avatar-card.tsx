"use client";

import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { CaptainAvatar } from "@/components/captain/captain-avatar";
import { ProfileSettingsGroup } from "@/components/captain/profile-section-card";
import { ProfileAvatarCropSheet } from "@/components/captain/settings/profile-avatar-crop-sheet";
import { useCaptainAvatarCache } from "@/hooks/use-captain-avatar";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import type { ProfileCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { AvatarNaturalCropRect } from "@/lib/captain/profile/avatar-crop-shared";
import {
  type AvatarSourceImage,
  compressAvatarWithCrop,
  loadAvatarSourceFromFile,
  revokeAvatarSource,
} from "@/lib/captain/profile/avatar-image-client";
import {
  AvatarImageError,
  pickAvatarFileFromFileList,
} from "@/lib/captain/profile/avatar-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type ProfileAvatarCardProps = {
  email: string;
  displayName: string;
  image: string | null;
  copy: ProfileCopy;
  onImageChange: (image: string | null) => void;
};

function mapAvatarClientError(
  err: unknown,
  copy: ProfileCopy["avatar"],
): string {
  if (err instanceof AvatarImageError) {
    switch (err.code) {
      case "INVALID_TYPE":
        return copy.errors.invalidType;
      case "TOO_LARGE":
        return copy.errors.tooLarge;
      case "EMPTY":
        return copy.errors.empty;
      case "COMPRESS_FAILED":
      case "READ_FAILED":
      case "INVALID_DATA_URL":
        return copy.errors.failed;
      default:
        return copy.errors.failed;
    }
  }
  return copy.errors.failed;
}

/**
 * Profile photo card — pick file → square crop sheet (drag + zoom) → upload.
 * Photo state is owned by the parent (not CaptainProfile) to keep profile lean.
 */
export function ProfileAvatarCard({
  email,
  displayName,
  image,
  copy,
  onImageChange,
}: ProfileAvatarCardProps) {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? null;
  const { seed: seedAvatar } = useCaptainAvatarCache(userId);
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const inflightRef = useRef(false);
  const uploadAbortRef = useRef<AbortController | null>(null);
  /** Ignore stale FileReader/Image results when pick/drop races. */
  const loadGenRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropSource, setCropSource] = useState<AvatarSourceImage | null>(null);
  const cropSourceRef = useRef<AvatarSourceImage | null>(null);
  const { toastCaptainError } = useCaptainErrorToast();
  const avatarCopy = copy.avatar;
  const hasPhoto = Boolean(image?.trim());
  // busy/loadingSource cover upload + file decode; inflightRef is event-only.
  const pickerLocked = busy || loadingSource;

  const replaceCropSource = useCallback((next: AvatarSourceImage | null) => {
    const prev = cropSourceRef.current;
    if (prev && prev !== next) {
      revokeAvatarSource(prev);
    }
    cropSourceRef.current = next;
    setCropSource(next);
  }, []);

  useEffect(() => {
    seedAvatar(image);
  }, [image, seedAvatar]);

  const openPicker = useCallback(() => {
    if (busy || loadingSource || inflightRef.current) return;
    fileRef.current?.click();
  }, [busy, loadingSource]);

  const openCropForFile = useCallback(
    async (file: File | null, fromUserGesture: boolean) => {
      if (inflightRef.current) return;
      if (!file) {
        if (fromUserGesture) {
          toast.error(avatarCopy.errors.invalidType);
        }
        return;
      }
      // Bump generation first so any in-flight load is ignored when it settles.
      const gen = ++loadGenRef.current;
      setLoadingSource(true);
      try {
        const source = await loadAvatarSourceFromFile(file);
        if (gen !== loadGenRef.current) {
          revokeAvatarSource(source);
          return;
        }
        replaceCropSource(source);
        setCropOpen(true);
      } catch (err) {
        if (gen !== loadGenRef.current) return;
        if (err instanceof AvatarImageError) {
          toast.error(mapAvatarClientError(err, avatarCopy));
          return;
        }
        toast.error(avatarCopy.errors.failed);
      } finally {
        if (gen === loadGenRef.current) {
          setLoadingSource(false);
        }
      }
    },
    [avatarCopy, replaceCropSource],
  );

  const uploadCropped = useCallback(
    async (crop: AvatarNaturalCropRect) => {
      if (!cropSource || inflightRef.current) return;
      inflightRef.current = true;
      uploadAbortRef.current?.abort();
      const abort = new AbortController();
      uploadAbortRef.current = abort;
      try {
        await withBusy(setBusy, async () => {
          try {
            const compressed = await compressAvatarWithCrop(cropSource, crop);
            if (abort.signal.aborted) return;
            const data = await captainFetchJson<{
              ok?: boolean;
              image?: string | null;
            }>("/api/settings/profile/avatar", {
              method: "PUT",
              body: JSON.stringify({ image: compressed.dataUrl }),
              signal: abort.signal,
            });
            if (abort.signal.aborted) return;
            const nextImage = data.image?.trim() || compressed.dataUrl;
            onImageChange(nextImage);
            seedAvatar(nextImage);
            setCropOpen(false);
            replaceCropSource(null);
            toast.success(avatarCopy.toasts.updated);
          } catch (err) {
            if (abort.signal.aborted) return;
            if (err instanceof AvatarImageError) {
              toast.error(mapAvatarClientError(err, avatarCopy));
              return;
            }
            if (err instanceof DOMException && err.name === "AbortError") {
              return;
            }
            toastCaptainError(avatarCopy.toasts.updateFailed, err);
          }
        });
      } finally {
        if (uploadAbortRef.current === abort) {
          uploadAbortRef.current = null;
        }
        inflightRef.current = false;
      }
    },
    [
      avatarCopy,
      cropSource,
      onImageChange,
      replaceCropSource,
      seedAvatar,
      toastCaptainError,
    ],
  );

  const removeImage = useCallback(async () => {
    if (!hasPhoto || busy || inflightRef.current) return;
    inflightRef.current = true;
    try {
      await withBusy(setBusy, async () => {
        try {
          await captainFetchJson<{
            ok?: boolean;
            image?: string | null;
          }>("/api/settings/profile/avatar", {
            method: "DELETE",
          });
          onImageChange(null);
          seedAvatar(null);
          toast.success(avatarCopy.toasts.removed);
        } catch (err) {
          toastCaptainError(avatarCopy.toasts.removeFailed, err);
        }
      });
    } finally {
      inflightRef.current = false;
    }
  }, [
    avatarCopy,
    busy,
    hasPhoto,
    onImageChange,
    seedAvatar,
    toastCaptainError,
  ]);

  const onFileChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = pickAvatarFileFromFileList(event.target.files);
      event.target.value = "";
      void openCropForFile(file, true);
    },
    [openCropForFile],
  );

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      loadGenRef.current += 1;
      revokeAvatarSource(cropSourceRef.current);
      cropSourceRef.current = null;
    };
  }, []);

  return (
    <ProfileSettingsGroup
      id="profile-photo"
      title={avatarCopy.title}
      hint={avatarCopy.hint}
      hintAria={avatarCopy.hintAria}
    >
      <div
        className={cn(
          "profile-avatar-card relative px-4 py-5 sm:px-[var(--profile-row-px,1.125rem)] sm:py-6",
          dragOver && "profile-avatar-card--drag",
        )}
      >
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
          <button
            type="button"
            onClick={openPicker}
            disabled={pickerLocked}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!pickerLocked) setDragOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!pickerLocked) setDragOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOver(false);
              if (pickerLocked) return;
              const file = pickAvatarFileFromFileList(e.dataTransfer.files);
              void openCropForFile(file, true);
            }}
            className={cn(
              "group relative shrink-0 rounded-full captain-focus-ring",
              "transition-[transform,box-shadow] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
              "hover:scale-[1.02] active:scale-[0.98]",
              "disabled:pointer-events-none disabled:opacity-70",
              "focus-visible:outline-none",
            )}
            aria-label={
              hasPhoto ? avatarCopy.changeAria : avatarCopy.uploadAria
            }
          >
            <CaptainAvatar
              email={email}
              displayName={displayName}
              image={image}
              size="xl"
              className="shadow-[0_8px_28px_-16px_color-mix(in_srgb,var(--foreground)_28%,transparent)] ring-2 ring-[var(--captain-gold)]/25"
            />
            <span
              className={cn(
                "pointer-events-none absolute inset-0 flex items-center justify-center rounded-full",
                "bg-background/55 opacity-0 backdrop-blur-[1px]",
                "transition-opacity duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
                "group-hover:opacity-100 group-focus-visible:opacity-100",
                (busy || loadingSource) && "opacity-100",
              )}
              aria-hidden
            >
              {busy || loadingSource ? (
                <Loader2
                  className="size-6 animate-spin text-[var(--captain-gold)]"
                  strokeWidth={1.75}
                />
              ) : (
                <Camera
                  className="size-6 text-[var(--captain-gold)]"
                  strokeWidth={1.75}
                />
              )}
            </span>
          </button>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <p className="text-[0.9375rem] font-medium leading-snug text-card-foreground sm:text-sm">
              {hasPhoto ? avatarCopy.hasPhotoLabel : avatarCopy.emptyLabel}
            </p>
            <p className="captain-type-meta mt-1 max-w-sm text-pretty leading-snug text-muted-foreground">
              {avatarCopy.description}
            </p>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-start">
              <button
                type="button"
                onClick={openPicker}
                disabled={pickerLocked}
                className={cn(
                  "profile-settings-link captain-touch captain-focus-ring",
                  "inline-flex items-center gap-1.5 rounded-sm font-medium",
                  "text-[var(--captain-gold-dim)] underline-offset-2",
                  "hover:text-foreground hover:underline",
                  "disabled:pointer-events-none disabled:opacity-60",
                )}
              >
                {hasPhoto ? (
                  <>
                    <Camera className="size-3.5 shrink-0" aria-hidden />
                    {busy
                      ? avatarCopy.uploading
                      : loadingSource
                        ? avatarCopy.crop.applying
                        : avatarCopy.change}
                  </>
                ) : (
                  <>
                    <ImagePlus className="size-3.5 shrink-0" aria-hidden />
                    {busy
                      ? avatarCopy.uploading
                      : loadingSource
                        ? avatarCopy.crop.applying
                        : avatarCopy.upload}
                  </>
                )}
              </button>

              {hasPhoto ? (
                <button
                  type="button"
                  onClick={() => void removeImage()}
                  disabled={pickerLocked}
                  className={cn(
                    "profile-settings-link captain-touch captain-focus-ring",
                    "inline-flex items-center gap-1.5 rounded-sm font-medium",
                    "text-muted-foreground underline-offset-2",
                    "hover:text-destructive hover:underline",
                    "disabled:pointer-events-none disabled:opacity-60",
                  )}
                >
                  <Trash2 className="size-3.5 shrink-0" aria-hidden />
                  {avatarCopy.remove}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <input
          ref={fileRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={onFileChange}
        />
      </div>

      <ProfileAvatarCropSheet
        open={cropOpen}
        source={cropSource}
        applying={busy}
        copy={{
          title: avatarCopy.crop.title,
          subtitle: avatarCopy.crop.subtitle,
          zoomLabel: avatarCopy.crop.zoomLabel,
          zoomAria: avatarCopy.crop.zoomAria,
          dragHint: avatarCopy.crop.dragHint,
          cancel: copy.common.cancel,
          apply: avatarCopy.crop.apply,
          applying: avatarCopy.crop.applying,
        }}
        onOpenChange={(open) => {
          if (busy) return;
          setCropOpen(open);
          if (!open) replaceCropSource(null);
        }}
        onApply={uploadCropped}
      />
    </ProfileSettingsGroup>
  );
}

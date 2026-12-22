"use client";

import Image from "next/image";
import { useState } from "react";

import { isDisplayableAvatarUrl } from "@/lib/captain/profile/avatar-shared";
import {
  captainInitials,
  resolveCaptainDisplayName,
} from "@/lib/captain/profile/user-display";
import { cn } from "@/lib/utils";

export type CaptainAvatarSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASS: Record<CaptainAvatarSize, string> = {
  sm: "size-8 text-[0.625rem]",
  md: "size-9 text-xs",
  lg: "size-10 text-sm",
  xl: "size-20 text-xl sm:size-24 sm:text-2xl",
};

type CaptainAvatarProps = {
  email: string;
  displayName?: string | null;
  image?: string | null;
  size?: CaptainAvatarSize;
  className?: string;
};

/**
 * Captain identity disc — photo when set, gold-ring initials otherwise.
 * Decorative by design: parent control/menu supplies the accessible name.
 */
export function CaptainAvatar({
  email,
  displayName,
  image,
  size = "md",
  className,
}: CaptainAvatarProps) {
  // Track which src failed — comparing to current `src` resets on change
  // without an effect (replace / remove / re-upload).
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedName = resolveCaptainDisplayName({
    displayName,
    email,
  });
  const initials = captainInitials(email, resolvedName);
  const src = image?.trim() || null;
  const imageFailed = Boolean(src && failedSrc === src);
  const showImage = Boolean(src) && isDisplayableAvatarUrl(src) && !imageFailed;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
        "bg-gradient-to-br from-[var(--captain-gold)]/24 to-[var(--captain-gold)]/6",
        "ring-1 ring-[var(--captain-gold)]/35",
        SIZE_CLASS[size],
        className,
      )}
      aria-hidden
    >
      {showImage && src ? (
        <Image
          // Full src as key — prefix slice collides across same-MIME data URLs.
          key={src}
          src={src}
          alt=""
          fill
          unoptimized
          sizes={
            size === "xl"
              ? "96px"
              : size === "lg"
                ? "40px"
                : size === "md"
                  ? "36px"
                  : "32px"
          }
          className="object-cover"
          draggable={false}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span className="font-semibold tracking-tight text-[var(--captain-gold)]">
          {initials}
        </span>
      )}
    </span>
  );
}

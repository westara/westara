import Image from "next/image";

import {
  ILLUSTRATION_GROUP,
  type IllustrationName,
  illustrationSrc,
} from "@/lib/captain/brand/illustration-shared";
import { cn } from "@/lib/utils";

const FRAME = {
  empty:
    "relative mx-auto block aspect-[4/3] w-full min-w-0 max-w-[min(12.5rem,100%)] overflow-hidden",
  learn: "relative block size-16 max-w-full min-w-0 shrink-0 overflow-hidden",
  notify: "relative block size-12 max-w-full min-w-0 shrink-0 overflow-hidden",
} as const;

const PIXELS = {
  empty: { width: 160, height: 120 },
  learn: { width: 96, height: 96 },
  notify: { width: 96, height: 96 },
} as const;

function ThemeSvg({
  src,
  shown,
  width,
  height,
}: {
  src: string;
  shown: string;
  width: number;
  height: number;
}) {
  return (
    <Image
      src={src}
      alt=""
      width={width}
      height={height}
      unoptimized
      className={`${shown} absolute inset-0 block h-full w-full max-h-full max-w-full object-contain`}
    />
  );
}

/** Decorative picture. Gold is the only accent. No words in the image. */
export function Illustration({
  name,
  className,
  theme,
}: {
  name: IllustrationName;
  className?: string;
  /** Pin one file. Omit to follow the page theme. */
  theme?: "light" | "dark";
}) {
  const group = ILLUSTRATION_GROUP[name];
  const pixels = PIXELS[group];
  return (
    <span
      className={cn(FRAME[group], className)}
      aria-hidden
      data-illustration={name}
      data-illustration-theme={theme ?? "auto"}
    >
      {theme ? (
        <ThemeSvg
          src={illustrationSrc(name, theme)}
          shown="block"
          width={pixels.width}
          height={pixels.height}
        />
      ) : (
        <>
          <ThemeSvg
            src={illustrationSrc(name, "light")}
            shown="dark:hidden"
            width={pixels.width}
            height={pixels.height}
          />
          <ThemeSvg
            src={illustrationSrc(name, "dark")}
            shown="hidden dark:block"
            width={pixels.width}
            height={pixels.height}
          />
        </>
      )}
    </span>
  );
}

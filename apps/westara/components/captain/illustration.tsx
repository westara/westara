import {
  ILLUSTRATION_GROUP,
  ILLUSTRATION_ROOT_ID,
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

/** Drawn with `use`, not `img`: only then do the palette's colours reach it. */
function ThemeSvg({ src, shown }: { src: string; shown: string }) {
  return (
    <svg
      className={`${shown} absolute inset-0 h-full w-full max-h-full max-w-full`}
      focusable="false"
      aria-hidden="true"
    >
      <use href={`${src}#${ILLUSTRATION_ROOT_ID}`} />
    </svg>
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
  return (
    <span
      className={cn(FRAME[group], className)}
      aria-hidden
      data-illustration={name}
      data-illustration-theme={theme ?? "auto"}
    >
      {theme ? (
        <ThemeSvg src={illustrationSrc(name, theme)} shown="block" />
      ) : (
        <>
          <ThemeSvg src={illustrationSrc(name, "light")} shown="dark:hidden" />
          <ThemeSvg
            src={illustrationSrc(name, "dark")}
            shown="hidden dark:block"
          />
        </>
      )}
    </span>
  );
}

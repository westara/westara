import { ChevronRight } from "lucide-react";
import Link from "next/link";

import {
  type BridgePreviewDrawing,
  BridgePreviewFigure,
} from "@/components/captain/bridge/bridge-preview-figure";

/** A card to come: its name, one line, its shape in faint ink. */
export function BridgePreviewLinkCard({
  id,
  title,
  text,
  href,
}: {
  id: BridgePreviewDrawing;
  title: string;
  text: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="bridge-preview__card bridge-preview__card--link captain-focus-ring"
    >
      <span className="bridge-preview__copy">
        <span className="bridge-preview__title">
          {title}
          <ChevronRight
            className="bridge-preview__chevron size-4"
            aria-hidden
          />
        </span>
        <span className="bridge-preview__text">{text}</span>
      </span>
      <BridgePreviewFigure id={id} />
    </Link>
  );
}

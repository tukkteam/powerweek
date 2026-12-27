"use client";

import type { ComponentProps, ElementType } from "react";
import { useLook } from "@/components/app/look";
import { useRoom } from "@/components/app/room";
import { Background } from "@/modules/background";

/**
 * What a card stands on: its ground, its edge and, behind everything, the background the person
 * chose for the module. Every card of the panel is drawn on one, so a background shows whatever
 * draws the card. The sheet that shows a module whole is no card, and there it adds nothing.
 */
export function CardSurface<Tag extends "section" | "button" = "section">({
  as,
  edge = "border-edge",
  className = "",
  children,
  ...rest
}: {
  as?: Tag;
  /** Another colour for the edge, as a class. */
  edge?: string;
} & ComponentProps<Tag>) {
  const { bounded } = useRoom();
  const { background, tone } = useLook();
  const Element = (as ?? "section") as ElementType;
  if (!bounded)
    return (
      <Element {...rest} className={className}>
        {children}
      </Element>
    );
  return (
    <Element
      {...rest}
      data-background={background ?? undefined}
      className={`relative isolate overflow-hidden rounded-[14px] border bg-surface ${edge} ${className}`}
    >
      <Background name={background} tone={tone} />
      {children}
    </Element>
  );
}

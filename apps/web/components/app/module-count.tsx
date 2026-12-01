import { ViewTransition, type ReactNode } from "react";
import { toneStyle } from "@/modules/look";

/**
 * What a module holds, under a screen's title: its colour and a count. Today and the week board
 * both have one per module, so between them it moves from one place to the other, and the colours
 * stay in sight while the screens slide.
 */
export function ModuleCount({
  module,
  tone,
  children,
}: {
  /** The module's id. One count per module and screen. */
  module: string;
  tone: string;
  children: ReactNode;
}) {
  return (
    <ViewTransition name={`pw-count-${module}`} share="pw-count" default="none">
      <span
        className="type-caption flex items-center gap-1.5 text-ink-muted"
        style={toneStyle(tone)}
      >
        <span className="size-2 rounded-full bg-tone" aria-hidden="true" />
        {children}
      </span>
    </ViewTransition>
  );
}

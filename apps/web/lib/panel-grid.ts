import type { Place } from "@tukkteam/modules";
import type { CSSProperties } from "react";

/**
 * How the panel's grid is drawn: four columns that share the width, and rows of a fixed height,
 * the same on a phone and on a desktop. A module's box is whole cells (see `Place`).
 */
export const PANEL_GRID = "grid grid-cols-4 auto-rows-[5.5rem] gap-3 sm:gap-4";

/** Where a box goes in the panel's grid. */
export function placeStyle(place: Pick<Place, "x" | "y" | "w" | "h">): CSSProperties {
  return {
    gridColumn: `${place.x + 1} / span ${place.w}`,
    gridRow: `${place.y + 1} / span ${place.h}`,
  };
}

/**
 * How the exercises of a workout fill the room the card has. A bigger box first shows more of
 * the workout and only then shows it larger: the richest form that fits every exercise wins, and
 * nothing scrolls inside the card.
 *
 * 1. Tiles (an animated figure each), with the muscle map beside them or above them if there is
 *    room left. Of the column counts that fit them all, the one with the largest tiles wins: once
 *    everything shows, extra room makes them larger, up to `max`.
 * 2. A list: a small figure, the name and the sets, in as many columns as the width allows.
 * 3. The list with as many as fit, and "+N more" in the last place.
 *
 * Everything is in pixels, measured on the card: two columns of the grid are 175 px on a phone and
 * 600 px on a desktop, so cells say nothing about what fits.
 */

/**
 * A tile's width: never narrower than `min`, so a figure stays legible. It grows only once every
 * tile fits, and never past `max`.
 */
export const TILE = { min: 128, max: 240, gap: 10, text: 90 } as const;
/** A tile this wide reads well: the muscle map never makes tiles narrower than this. */
const COMFORTABLE = 168;
/** A list row: its height (more when the card has height to spare), and its narrowest column. */
export const ROW = { height: 46, tall: 72, min: 220, gap: 12 } as const;
/** The muscle map: beside the tiles it takes this width; above them, this height. */
export const MAP = { side: 144, top: 112, gap: 16, sideHeight: 176 } as const;

export interface ExercisePlan {
  kind: "tiles" | "list";
  /** Columns of tiles or of rows. */
  columns: number;
  /** Width of one tile, in pixels (tiles only). */
  tile: number;
  /** Where the muscle map goes, if anywhere. */
  map: "side" | "top" | null;
  /** Height of one list row, in pixels (lists only). */
  row: number;
  /** How many exercises are drawn; the rest are counted in "+N more". */
  shown: number;
  more: number;
}

/**
 * Every tile in a box this size: the column count that gives the largest tiles, and their width;
 * null when they cannot all fit at the smallest width.
 */
function tiles(count: number, width: number, height: number) {
  let best: { columns: number; tile: number } | null = null;
  const most = Math.min(count, Math.floor((width + TILE.gap) / (TILE.min + TILE.gap)));
  for (let columns = 1; columns <= most; columns += 1) {
    const rows = Math.ceil(count / columns);
    const across = (width - (columns - 1) * TILE.gap) / columns;
    const down = ((height - (rows - 1) * TILE.gap) / rows - TILE.text) / 0.75;
    const tile = Math.floor(Math.min(TILE.max, across, down));
    if (tile >= TILE.min && (!best || tile > best.tile)) best = { columns, tile };
  }
  return best;
}

export function planExercises(count: number, box: { width: number; height: number }): ExercisePlan {
  const { width, height } = box;
  const none = { tile: 0, row: ROW.height, map: null, more: 0 } as const;
  if (count === 0) return { ...none, kind: "list", columns: 1, shown: 0 };

  // Every tile first. The muscle map comes only when it costs the tiles nothing they need: beside
  // them if the box is wide and tall enough, above them if it is tall enough.
  const alone = tiles(count, width, height);
  if (alone) {
    const enough = Math.min(alone.tile, COMFORTABLE);
    const beside =
      height >= MAP.sideHeight ? tiles(count, width - MAP.side - MAP.gap, height) : null;
    if (beside && beside.tile >= enough)
      return { ...none, kind: "tiles", ...beside, map: "side", shown: count };
    const above =
      height > MAP.top + MAP.gap ? tiles(count, width, height - MAP.top - MAP.gap) : null;
    if (above && above.tile >= enough)
      return { ...none, kind: "tiles", ...above, map: "top", shown: count };
    return { ...none, kind: "tiles", ...alone, shown: count };
  }

  // A list, in as many columns as fit, its rows a little taller when there is height to spare.
  const columns = Math.max(1, Math.min(count, Math.floor((width + ROW.gap) / (ROW.min + ROW.gap))));
  const perColumn = Math.floor(height / ROW.height);
  const room = perColumn * columns;
  if (room >= count) {
    const rows = Math.ceil(count / columns);
    const row = Math.max(ROW.height, Math.min(ROW.tall, Math.floor(height / rows)));
    return { ...none, kind: "list", columns, row, shown: count };
  }
  // Not all of them: as many as fit, the last place saying how many more there are. With no room
  // for a single row the card says nothing more than its header.
  const shown = Math.max(0, room - 1);
  return { ...none, kind: "list", columns, shown, more: room > 0 ? count - shown : 0 };
}

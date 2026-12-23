/**
 * Whether the exercises of a workout show as tiles in the room the card has, and how. A bigger box
 * first shows more of the workout and only then shows it larger: tiles (an animated figure each)
 * come only when every exercise fits as one, and otherwise the card lists them (FitList, with
 * "+N more" when even the densest list is too long). Nothing scrolls inside the card.
 *
 * With tiles, the muscle map goes beside them or above them when there is room left. Of the column
 * counts that fit them all, the one with the largest tiles wins (the most columns, when they tie):
 * once everything shows, extra room makes them larger, up to `max`, which keeps a tile no taller
 * than the muscle map beside it. Tiles one under the other show less than the list they replace
 * (no sets, no muscle map, no days ahead), so in a box the height of the card, tiles need two in a
 * row; a workout of one exercise is the exception.
 *
 * Everything is in pixels, measured on the card: two columns of the grid are 175 px on a phone and
 * 600 px on a desktop, so cells say nothing about what fits.
 */

/**
 * The muscle map: beside the tiles it takes this width and about `tall` in height (the figures,
 * 160 px, and a caption of two lines); above them, this height.
 */
export const MAP = { side: 144, top: 112, gap: 16, sideHeight: 176, tall: 212 } as const;

/** Below its figure (4:3), a tile holds the exercise's name and its sets in this height. */
const TILE_TEXT = 90;

/**
 * A tile's width: never narrower than `min`, so a figure stays legible. It grows only once every
 * tile fits, and never past `max`: a tile as tall as the muscle map.
 */
export const TILE = {
  min: 128,
  max: Math.floor((MAP.tall - TILE_TEXT) / 0.75),
  gap: 10,
  text: TILE_TEXT,
} as const;
/** A tile this wide reads well: the muscle map never makes tiles narrower than this. */
const COMFORTABLE = 160;

export interface TilePlan {
  /** Columns of tiles. */
  columns: number;
  /** Width of one tile, in pixels. */
  tile: number;
  /** Where the muscle map goes, if anywhere. */
  map: "side" | "top" | null;
}

/**
 * Every tile in a box this size: the column count that gives the largest tiles, and their width;
 * null when they cannot all fit at the smallest width. With no end to the height (the whole module,
 * in a sheet), as many columns as stay comfortable.
 */
function tiles(count: number, width: number, height: number) {
  const most = Math.min(count, Math.floor((width + TILE.gap) / (TILE.min + TILE.gap)));
  const across = (columns: number) => (width - (columns - 1) * TILE.gap) / columns;
  if (!Number.isFinite(height)) {
    if (most < 1) return null;
    let columns = 1;
    while (columns < most && across(columns + 1) >= COMFORTABLE) columns += 1;
    return { columns, tile: Math.floor(Math.min(TILE.max, across(columns))) };
  }
  let best: { columns: number; tile: number } | null = null;
  for (let columns = Math.min(2, count); columns <= most; columns += 1) {
    const rows = Math.ceil(count / columns);
    const down = ((height - (rows - 1) * TILE.gap) / rows - TILE.text) / 0.75;
    const tile = Math.floor(Math.min(TILE.max, across(columns), down));
    if (tile >= TILE.min && (!best || tile >= best.tile)) best = { columns, tile };
  }
  return best;
}

/** Tiles for every exercise in this box, with the muscle map if it fits too; null for a list. */
export function planTiles(count: number, box: { width: number; height: number }): TilePlan | null {
  const { width, height } = box;
  if (count === 0) return null;
  const alone = tiles(count, width, height);
  if (!alone) return null;
  // The muscle map comes only when it costs the tiles nothing they need: beside them if the box is
  // wide and tall enough (never in the sheet, where it would make one long column of them), above
  // them if it is tall enough.
  const enough = Math.min(alone.tile, COMFORTABLE);
  const beside =
    Number.isFinite(height) && height >= MAP.sideHeight
      ? tiles(count, width - MAP.side - MAP.gap, height)
      : null;
  if (beside && beside.tile >= enough) return { ...beside, map: "side" };
  const above = height > MAP.top + MAP.gap ? tiles(count, width, height - MAP.top - MAP.gap) : null;
  if (above && above.tile >= enough) return { ...above, map: "top" };
  return { ...alone, map: null };
}

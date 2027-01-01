/**
 * The rules every card follows to make good use of the room it has, whatever its size on the
 * panel's grid. They are measured in pixels, never in cells: two columns are about 184 px on a
 * phone and 608 on a desktop, so cells say nothing about what fits.
 *
 * A card takes one of three forms:
 *
 * - **glance**: a single column of a phone, or a single row anywhere. One fact, drawn by the host
 *   from the module's `glance` (a cell, a strip or a tower). Tapping it opens the whole module.
 * - **compact**: two columns of a phone, or two rows. A small header and the most important
 *   things, densely.
 * - **full**: everything else. The full header, and as much detail as the room allows.
 *
 * Inside a card, a list takes the richest density at which every item fits (`fitRows`), spreads
 * into columns when the card is wide, and ends in "+N more" when even the densest does not fit.
 * "+N more" opens the whole module: nothing scrolls inside a card.
 */

export type Form = "glance" | "compact" | "full";
/** The shape of a glance: a small square, a wide strip one row tall, or a tall narrow tower. */
export type GlanceShape = "cell" | "strip" | "tower";

/** Where the forms change, in pixels. */
export const ROOM = {
  /** Narrower than this (one column of a phone), or lower than `glanceHeight`: a glance. */
  glanceWidth: 150,
  glanceHeight: 110,
  /** Narrower than this (two columns of a phone), or lower than `compactHeight`: compact. */
  compactWidth: 240,
  compactHeight: 230,
  /** At least this wide (two columns of a desktop and more): wide. */
  wide: 520,
  /** At least this tall (five rows and more): tall. */
  tall: 430,
} as const;

export interface Room {
  /** The card's box, in pixels. `height` is Infinity when nothing bounds it (the whole module). */
  width: number;
  height: number;
  /** False when the card shows the whole module, in a sheet that scrolls: everything fits. */
  bounded: boolean;
  form: Form;
  /** The shape of a glance; null in the other forms. */
  glance: GlanceShape | null;
  narrow: boolean;
  short: boolean;
  wide: boolean;
  tall: boolean;
}

/** The form and traits of a card with this much room. */
export function roomOf(width: number, height: number, bounded = true): Room {
  const h = bounded ? height : Infinity;
  const traits = {
    narrow: width < ROOM.compactWidth,
    short: h < ROOM.compactHeight,
    wide: width >= ROOM.wide,
    tall: h >= ROOM.tall,
  };
  if (!bounded) return { width, height: h, bounded, form: "full", glance: null, ...traits };
  if (width < ROOM.glanceWidth || h < ROOM.glanceHeight) {
    const glance: GlanceShape =
      width < ROOM.glanceWidth && h < ROOM.glanceWidth
        ? "cell"
        : h < ROOM.glanceHeight
          ? "strip"
          : "tower";
    return { width, height: h, bounded, form: "glance", glance, ...traits };
  }
  const form: Form = traits.narrow || traits.short ? "compact" : "full";
  return { width, height: h, bounded, form, glance: null, ...traits };
}

/** One way to draw a list's rows: how tall a row is, and the narrowest a column of them can be. */
export interface Density<Name extends string = string> {
  name: Name;
  /** Height of a row, in pixels. */
  row: number;
  /** Narrowest a column of these rows reads well, in pixels. */
  column: number;
}

export interface Fit<Name extends string = string> {
  density: Name;
  columns: number;
  /** Height of a row, in pixels: the density's, a little taller when there is height to spare. */
  row: number;
  /** How many items are drawn, in reading order; the rest are counted in "+N more". */
  shown: number;
  more: number;
  /** How many of the drawn items go in each column, top to bottom, one column after another. */
  split: number[];
  /** How tall the list is as drawn, in pixels: its tallest column, "+N more" included. */
  used: number;
}

/** How much taller than its density a row may grow when the card has height to spare. */
const STRETCH = 1.25;
/**
 * How much wider than its narrowest a column of rows may be before another column reads better,
 * and never less than `WIDEST` pixels: a phone, or two columns of a desktop, read as one column;
 * wider cards do not.
 */
const SPREAD = 2.2;
const WIDEST = 600;

export interface FitOptions<Name extends string = string> {
  /**
   * A row's own height at a density, in a column this wide (a slot with options to choose, say);
   * by default the density's. Rows fill each column top to bottom, in order.
   */
  heightOf?: (index: number, density: Density<Name>, width: number) => number;
  /** Each item already spans the list (for example an activity and its measurements). */
  singleColumn?: boolean;
  /** Between two columns, in pixels. */
  gap?: number;
  /**
   * Whether rows of one height may grow a little into height to spare. True unless something
   * follows the list and wants that height (the days ahead, say).
   */
  stretch?: boolean;
}

/**
 * Lay out `count` items in a box: the richest density (first in `densities`) at which every item
 * fits. A density needs its narrowest column; it takes the fewest columns that fit every item, but
 * no column wider than `SPREAD` times its narrowest or 600 px, whichever is more (a desktop card
 * reads better in two columns than in rows a screen wide; a phone is one column). When none fits
 * them all, the densest shows as many as fit, in as many columns as the width allows, and keeps
 * the last place for "+N more" (as tall as a row). With no room for even that, nothing is shown:
 * the card says what it holds in its header.
 */
export function fitRows<Name extends string>(
  count: number,
  space: { width: number; height: number },
  densities: readonly Density<Name>[],
  { heightOf, singleColumn, gap = 12, stretch = true }: FitOptions<Name> = {},
): Fit<Name> {
  const densest = densities.at(-1)!;
  if (count === 0)
    return {
      density: densities[0]!.name,
      columns: 1,
      row: densities[0]!.row,
      shown: 0,
      more: 0,
      split: [0],
      used: 0,
    };
  /** The most columns of this density the width holds, and the fewest it reads well in. */
  const columnsFor = (density: Density<Name>) =>
    singleColumn
      ? 1
      : Math.max(1, Math.min(count, Math.floor((space.width + gap) / (density.column + gap))));
  const fewestFor = (density: Density<Name>) =>
    Math.max(1, Math.ceil((space.width + gap) / (Math.max(density.column * SPREAD, WIDEST) + gap)));

  /**
   * How many items go in each column, in order, filling one column after another, and how tall
   * the tallest column is.
   */
  const pack = (density: Density<Name>, columns: number, reserve = 0) => {
    const width = columnWidth(space.width, columns, gap);
    const height = (index: number) => heightOf?.(index, density, width) ?? density.row;
    const split = Array.from({ length: columns }, () => 0);
    let column = 0;
    let used = 0;
    let tallest = 0;
    for (let index = 0; index < count;) {
      // The last column keeps room for the "+N more" row when asked to.
      const room = space.height - (column === columns - 1 ? reserve : 0);
      const next = height(index);
      if (used + next <= room) {
        used += next;
        tallest = Math.max(tallest, used);
        split[column]! += 1;
        index += 1;
        continue;
      }
      column += 1;
      if (column >= columns) break;
      used = 0;
    }
    return { split, tallest };
  };
  const total = (split: number[]) => split.reduce((sum, n) => sum + n, 0);

  for (const density of densities) {
    // Too narrow for even one column of this density: a denser one reads better.
    if (space.width < density.column && density !== densest) continue;
    const most = columnsFor(density);
    let columns = Math.min(most, fewestFor(density));
    let packed = pack(density, columns);
    while (total(packed.split) < count && columns < most) {
      columns += 1;
      packed = pack(density, columns);
    }
    if (total(packed.split) < count) continue;
    // Everything fits. Rows of one height share the columns evenly rather than filling the first
    // ones (the first columns take one more when they do not divide), and may take a little of
    // the height left over, never all of it, and none where the height has no end.
    const even = evenly(count, columns);
    if (heightOf) {
      // Rows of their own heights share the columns evenly too when every column still fits;
      // otherwise they stay as packed, filling one column after another.
      const width = columnWidth(space.width, columns, gap);
      let start = 0;
      let tallest = 0;
      for (const n of even) {
        let height = 0;
        for (let index = start; index < start + n; index += 1)
          height += heightOf(index, density, width);
        start += n;
        tallest = Math.max(tallest, height);
      }
      const fits = tallest <= space.height;
      return {
        density: density.name,
        columns,
        row: density.row,
        shown: count,
        more: 0,
        split: fits ? even : packed.split,
        used: fits ? tallest : packed.tallest,
      };
    }
    const split = even;
    const rows = Math.max(...split);
    const row =
      stretch && Number.isFinite(space.height)
        ? Math.max(
            density.row,
            Math.min(Math.floor(density.row * STRETCH), Math.floor(space.height / rows)),
          )
        : density.row;
    return { density: density.name, columns, row, shown: count, more: 0, split, used: rows * row };
  }

  const columns = columnsFor(densest);
  if (space.height < densest.row)
    return {
      density: densest.name,
      columns,
      row: densest.row,
      shown: 0,
      more: 0,
      split: [0],
      used: 0,
    };
  const { split, tallest } = pack(densest, columns, densest.row);
  const shown = total(split);
  return {
    density: densest.name,
    columns,
    row: densest.row,
    shown,
    more: count - shown,
    split,
    used: Math.min(space.height, tallest + densest.row),
  };
}

/** So many items over so many columns, as evenly as they go: the first ones take one more. */
function evenly(count: number, columns: number): number[] {
  return Array.from(
    { length: columns },
    (_, column) => Math.floor(count / columns) + (column < count % columns ? 1 : 0),
  );
}

/** How wide each of so many columns is, in pixels, with this gap between them. */
export function columnWidth(width: number, columns: number, gap = 12): number {
  return Math.max(0, (width - gap * (columns - 1)) / columns);
}

/** How many lines of text of this height fit in a box, at least one when anything does. */
export function linesIn(height: number, lineHeight: number): number {
  if (!Number.isFinite(height)) return Infinity;
  return Math.max(0, Math.floor(height / lineHeight));
}

import {
  GRID_COLUMNS,
  MAX_ROW,
  bottomOf,
  putAt,
  resizeIn,
  samePlaces,
  stepSize,
  type Place,
  type Size,
  type SizeStep,
} from "@tukkteam/modules";

/**
 * The rules of arranging the panel, apart from the screen that draws it: where a module lands
 * when it is moved on the grid, what each key does while one is held, which cell a dragged card
 * is over, and when the page scrolls under it. Everything here is pure, so it is tested without
 * a browser. The grid itself (pushing down, never up) is the kernel's: `putAt`.
 */

export { samePlaces };

/** A module picked up with the keyboard, and the screen as it was when it was picked up. */
export interface Held {
  id: string;
  origin: readonly Place[];
}

export interface Arrangement {
  places: Place[];
  held: Held | null;
}

/** What happened, for the live region: the module, its cell counted from 1, who made room. */
export interface Moved {
  kind: "picked" | "moved" | "dropped" | "cancelled";
  id: string;
  column: number;
  row: number;
  /** Modules that moved down to make room, in reading order. */
  pushed: string[];
}

/** The box of a module, or undefined when it is not on the grid. */
export const boxOf = (places: readonly Place[], id: string) =>
  places.find((place) => place.module === id);

/**
 * `origin` with `id` moved so its top left cell is (`x`, `y`): what is in the way moves down.
 * Every move starts again from the screen as it was when the card was picked up, so a card
 * that passes over others on its way leaves them where they were.
 */
export function moveOnGrid(origin: readonly Place[], id: string, x: number, y: number): Place[] {
  const box = boxOf(origin, id);
  if (!box) return [...origin];
  return putAt(origin, { ...box, x, y });
}

/** Modules whose box differs between two screens, in reading order of the second one. */
export function pushedBy(before: readonly Place[], after: readonly Place[], id: string): string[] {
  return after
    .filter((place) => {
      if (place.module === id) return false;
      const was = boxOf(before, place.module);
      return was !== undefined && was.y !== place.y;
    })
    .map((place) => place.module);
}

const report = (
  kind: Moved["kind"],
  id: string,
  places: readonly Place[],
  pushed: string[] = [],
) => {
  const box = boxOf(places, id)!;
  return { kind, id, column: box.x + 1, row: box.y + 1, pushed };
};

/**
 * One key pressed on a module's frame. Space or Enter picks it up and drops it; while held,
 * each arrow key moves it one cell, Home to the top left and End below everything, and Escape
 * puts the screen back as it was when it was picked up. Returns null for a key that does nothing
 * here, so the browser keeps its default.
 */
export function pressKey(
  state: Arrangement,
  id: string,
  key: string,
): { state: Arrangement; event: Moved | null } | null {
  const held = state.held?.id === id ? state.held : null;

  if (!held) {
    if (key !== " " && key !== "Enter") return null;
    if (!boxOf(state.places, id)) return null;
    return {
      state: { places: state.places, held: { id, origin: state.places } },
      event: report("picked", id, state.places),
    };
  }

  if (key === " " || key === "Enter")
    return {
      state: { places: state.places, held: null },
      event: report("dropped", id, state.places),
    };
  if (key === "Escape") {
    const places = [...held.origin];
    return { state: { places, held: null }, event: report("cancelled", id, places) };
  }

  const box = boxOf(state.places, id)!;
  const others = held.origin.filter((place) => place.module !== id);
  const target =
    key === "ArrowLeft"
      ? { x: box.x - 1, y: box.y }
      : key === "ArrowRight"
        ? { x: box.x + 1, y: box.y }
        : key === "ArrowUp"
          ? { x: box.x, y: box.y - 1 }
          : key === "ArrowDown"
            ? { x: box.x, y: box.y + 1 }
            : key === "Home"
              ? { x: 0, y: 0 }
              : key === "End"
                ? { x: 0, y: bottomOf(others) }
                : null;
  if (!target) return null;
  // At an edge the key is still ours: the page must not scroll under a held card.
  if (
    target.x < 0 ||
    target.x + box.w > GRID_COLUMNS ||
    target.y < 0 ||
    target.y > Math.min(MAX_ROW, bottomOf(others)) ||
    (target.x === box.x && target.y === box.y)
  )
    return { state, event: null };
  let places = moveOnGrid(held.origin, id, target.x, target.y);
  // Gravity lifts a card moved down into a hole straight back up: go on down until it lands
  // somewhere new, under the next module, or stay at the bottom edge.
  if (key === "ArrowDown") {
    const lowest = Math.min(MAX_ROW, bottomOf(others));
    while (boxOf(places, id)!.y <= box.y && target.y < lowest) {
      target.y += 1;
      places = moveOnGrid(held.origin, id, target.x, target.y);
    }
  }
  if (samePlaces(places, state.places)) return { state, event: null };
  return {
    state: { places, held },
    event: report("moved", id, places, pushedBy(held.origin, places, id)),
  };
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The grid as drawn: where it starts, and the size of a cell and of the gap between cells. */
export interface GridMetrics {
  left: number;
  top: number;
  cell: number;
  row: number;
  gap: number;
}

/**
 * The lowest row worth dropping a card on: the first one under all the others. Any lower would
 * only leave empty rows above it, and the page would grow under a card dragged down, scrolling
 * on and on.
 */
export function lowestRow(origin: readonly Place[], id: string): number {
  return bottomOf(origin.filter((place) => place.module !== id));
}

/**
 * The cell a dragged card's top left corner is closest to, kept inside the grid for its width
 * and no lower than `lowest`. `left` and `top` are where the card is drawn under the pointer.
 */
export function cellAt(
  left: number,
  top: number,
  size: { w: number },
  grid: GridMetrics,
  lowest = MAX_ROW,
): { x: number; y: number } {
  const x = Math.round((left - grid.left) / (grid.cell + grid.gap));
  const y = Math.round((top - grid.top) / (grid.row + grid.gap));
  return {
    x: Math.max(0, Math.min(GRID_COLUMNS - size.w, x)),
    y: Math.max(0, Math.min(lowest, MAX_ROW, y)),
  };
}

/**
 * Which place of a list laid out in rows something is over, by its middle and theirs: the closest
 * row, and the closest place in it. So in the empty room after the last one it is the last, not the
 * one above.
 */
export function closestTo(
  at: { x: number; y: number },
  middles: readonly { x: number; y: number }[],
): number {
  const nearest = (values: number[], to: number) =>
    values.reduce((best, one) => (Math.abs(one - to) < Math.abs(best - to) ? one : best));
  const y = nearest(
    middles.map((place) => place.y),
    at.y,
  );
  const row = middles.filter((place) => place.y === y);
  const x = nearest(
    row.map((place) => place.x),
    at.x,
  );
  return middles.findIndex((place) => place.x === x && place.y === y);
}

/** A list with one of its items taken to another place in it. */
export function moveInList<T>(list: readonly T[], item: T, to: number): T[] {
  const rest = list.filter((other) => other !== item);
  return [...rest.slice(0, to), item, ...rest.slice(to)];
}

/**
 * Where a key takes the item at `index` of a list laid out in rows of `columns`: a place earlier or
 * later, a row up or down, or to either end. Null for a key that does nothing here; the same place
 * at an edge, where the key is still ours, so that the page does not scroll under what is in hand.
 */
export function placeForKey(
  key: string,
  index: number,
  length: number,
  columns: number,
): number | null {
  const last = length - 1;
  const row = (at: number) => Math.floor(at / columns);
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowRight":
      return Math.min(last, index + 1);
    case "ArrowUp":
      return index >= columns ? index - columns : index;
    case "ArrowDown":
      return row(index) < row(last) ? Math.min(last, index + columns) : index;
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

/** How close to an edge of the free part of the window a dragged card starts scrolling. */
const EDGE = 88;
/** How far a drag that starts inside an edge zone goes towards that edge before it scrolls. */
const NUDGE = 24;
/** The fastest the page scrolls under a dragged card, in pixels per frame of a 60 Hz screen. */
const SPEED = 18;

/**
 * How much the page scrolls in a sixtieth of a second under a card dragged to `y`: negative is up,
 * faster the closer to the edge. `free` is the part of the window cards show in (below the toolbar once
 * it sticks, above the dock). A drag that starts inside a zone does not scroll until it moves
 * towards that edge, so picking up a card near the bottom does not send the page away. In a
 * window too short for both zones, each takes its half.
 */
export function edgeScroll(
  y: number,
  startY: number,
  free: { top: number; bottom: number },
  windowHeight: number,
): number {
  const middle = (free.top + free.bottom) / 2;
  const top = Math.max(NUDGE, Math.min(free.top + EDGE, middle, startY - NUDGE));
  const bottom = Math.min(
    windowHeight - NUDGE,
    Math.max(free.bottom - EDGE, middle, startY + NUDGE),
  );
  if (y < top) return -SPEED * Math.min(1, (top - y) / EDGE);
  if (y > bottom) return SPEED * Math.min(1, (y - bottom) / EDGE);
  return 0;
}

/** What an arrow key does to a card's size: right and left its width, down and up its height. */
export function sizeStepOf(key: string): SizeStep | null {
  return key === "ArrowRight"
    ? "wider"
    : key === "ArrowLeft"
      ? "narrower"
      : key === "ArrowDown"
        ? "taller"
        : key === "ArrowUp"
          ? "shorter"
          : null;
}

/**
 * A card one size along `step`, with room made for it. Null when it allows no size that way.
 */
export function resizeStep(
  places: readonly Place[],
  id: string,
  allowed: readonly Size[],
  step: SizeStep,
): { places: Place[]; size: Size } | null {
  const box = boxOf(places, id);
  const size = box ? stepSize(allowed, box, step) : null;
  if (!box || !size) return null;
  return { places: resizeIn(places, id, size), size };
}

/** How many pixels a box of `size` cells takes on the grid. */
export function pixelsOf(size: Size, grid: GridMetrics): { w: number; h: number } {
  return {
    w: size.w * grid.cell + (size.w - 1) * grid.gap,
    h: size.h * grid.row + (size.h - 1) * grid.gap,
  };
}

/** How far past a limit a pull can stretch a card, at most, in pixels. */
const GIVE = 48;

/**
 * A pulled length that gives way past `min` and `max`: the card keeps following, but less and
 * less, so the limit is felt rather than hit. Inside the limits it is the length itself.
 */
export function rubberBand(value: number, min: number, max: number): number {
  const ease = (over: number) => GIVE * (1 - 1 / (over / GIVE + 1));
  if (value > max) return max + ease(value - max);
  if (value < min) return min - ease(min - value);
  return value;
}

/** How far past the grid's right edge a card in the right half is pulled to take the full width. */
const PAST_EDGE = 2;

/** How much nearer, in pixels, another size must be before a pull leaves the current one. */
const HOLD = 10;

/**
 * The size a pull asks for. Each axis snaps on its own: the width to the allowed width closest to
 * the pulled frame's, the height to the closest height, so pulling down never changes the width
 * and pulling sideways never changes the height. A size changes halfway between two, and the
 * current one holds a few pixels longer so the card never flickers between two. A card that
 * cannot grow right far enough (it sits in the right half) takes the full width once its corner is
 * pulled past the grid's right edge, but only by a pull more sideways than down: `start` is the
 * frame the pull started from, and `reached` the frame the pointer asks for before the card gives
 * way at its limits (the pulled frame stops near the edge; the pointer does not). A finger
 * drifting right while pulling down does not widen it.
 */
export function sizeForPull(
  pulled: { w: number; h: number },
  current: Size,
  allowed: readonly Size[],
  grid: GridMetrics,
  room: number,
  start: { w: number; h: number } = pixelsOf(current, grid),
  reached: { w: number; h: number } = pulled,
): Size {
  const sideways = Math.abs(reached.w - start.w) >= Math.abs(reached.h - start.h);
  const past = sideways && pulled.w >= room + PAST_EDGE;
  const nearest = (values: number[], at: number, now: number, measure: (v: number) => number) => {
    let best = now;
    let distance = Infinity;
    for (const value of values) {
      const d = Math.abs(measure(value) - at) - (value === now ? HOLD : 0);
      if (d < distance) {
        best = value;
        distance = d;
      }
    }
    return best;
  };
  const widths = [...new Set(allowed.map((size) => size.w))];
  const w = past
    ? Math.max(...widths)
    : nearest(widths, pulled.w, current.w, (v) => pixelsOf({ w: v, h: 1 }, grid).w);
  const heights = [...new Set(allowed.filter((size) => size.w === w).map((size) => size.h))];
  if (heights.length === 0) return current;
  const h = nearest(heights, pulled.h, current.h, (v) => pixelsOf({ w: 1, h: v }, grid).h);
  return { w, h };
}

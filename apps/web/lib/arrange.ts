import {
  GRID_COLUMNS,
  MAX_ROW,
  bottomOf,
  nearestSize,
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
 * One key pressed on a module's handle. Space or Enter picks it up and drops it; while held,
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
  const places = moveOnGrid(held.origin, id, target.x, target.y);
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

/** How close to an edge of the free part of the window a dragged card starts scrolling. */
const EDGE = 88;
/** How far a drag that starts inside an edge zone goes towards that edge before it scrolls. */
const NUDGE = 24;
/** The fastest the page scrolls under a dragged card, in pixels per frame. */
const SPEED = 18;

/**
 * How much the page scrolls in this frame under a card dragged to `y`: negative is up, faster
 * the closer to the edge. `free` is the part of the window cards show in (below the toolbar once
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

/**
 * The size a card is pulled to by its corner: the allowed size closest to the cells between its
 * top left corner and where the corner is now. `corner` is the pointer less where on the handle
 * it took hold, so the card does not jump when the pull starts.
 */
export function sizeAt(
  corner: { x: number; y: number },
  box: Pick<Place, "x" | "y">,
  grid: GridMetrics,
  allowed: readonly Size[],
): Size {
  const left = grid.left + box.x * (grid.cell + grid.gap);
  const top = grid.top + box.y * (grid.row + grid.gap);
  const right = grid.left + GRID_COLUMNS * grid.cell + (GRID_COLUMNS - 1) * grid.gap;
  // Pulled to the grid's right edge means as wide as it goes: a card in the right half cannot
  // be pulled past the screen, so it grows to the left as well.
  const w =
    corner.x >= right - grid.cell / 2
      ? GRID_COLUMNS
      : Math.round((corner.x - left + grid.gap) / (grid.cell + grid.gap));
  const h = Math.round((corner.y - top + grid.gap) / (grid.row + grid.gap));
  return nearestSize(allowed, { w: Math.max(1, w), h: Math.max(1, h) });
}

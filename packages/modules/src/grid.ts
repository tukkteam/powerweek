import type { ModuleId } from "./module";

/**
 * The screen is a grid, like a phone's home screen: four columns, and rows that grow downwards.
 * Each module on it takes a box of whole cells. The same grid is drawn on a phone and on a
 * desktop; only the size of a cell changes. Everything here is pure, so the kernel, the screen
 * that arranges it and the tests all use the same rules.
 */

/** Columns of the grid, on every screen. */
export const GRID_COLUMNS = 4;
/** The tallest a module can be, in rows. */
export const MAX_HEIGHT = 8;
/**
 * The lowest row a module can start on (0 is the top). Room for every module at its tallest, one
 * under the other (24 × 8 rows), so `flow` always fits a screen in it.
 */
export const MAX_ROW = 191;

export interface Size {
  /** Columns, 1 to `GRID_COLUMNS`. */
  w: number;
  /** Rows, 1 to `MAX_HEIGHT`. */
  h: number;
}

/** A module's box on the grid: column `x` and row `y` of its top left cell, from 0. */
export interface Place extends Size {
  module: ModuleId;
  x: number;
  y: number;
}

/** The room a module takes when it does not say: the full width, three rows. */
export const DEFAULT_SIZE: Readonly<Size> = Object.freeze({ w: GRID_COLUMNS, h: 3 });

/** Whether two sizes are the same. */
export const sameSize = (a: Size, b: Size) => a.w === b.w && a.h === b.h;

/** The smallest and largest box any module can take: one cell, and the whole width eight rows down. */
export const SMALLEST: Readonly<Size> = Object.freeze({ w: 1, h: 1 });
export const LARGEST: Readonly<Size> = Object.freeze({ w: GRID_COLUMNS, h: MAX_HEIGHT });

/**
 * The sizes a module may take: every box from its `minSize` to its `maxSize` (by default, all of
 * them, from one cell to the whole width eight rows down), smallest first (by cells, then by
 * width). Its card must make good use of each.
 */
export function allowedSizes(module: { size?: Size; minSize?: Size; maxSize?: Size }): Size[] {
  const min = fitSize(module.minSize ?? SMALLEST);
  const max = fitSize(module.maxSize ?? LARGEST);
  const sizes: Size[] = [];
  for (let w = min.w; w <= Math.max(min.w, max.w); w += 1)
    for (let h = min.h; h <= Math.max(min.h, max.h); h += 1) sizes.push({ w, h });
  const own = fitSize(module.size);
  if (!sizes.some((size) => sameSize(size, own))) sizes.push(own);
  return sizes.sort((a, b) => a.w * a.h - b.w * b.h || a.w - b.w);
}

/**
 * The sizes "bigger" and "smaller" step through, as a person names them: a cell, a small square,
 * a wide strip, a large square, then taller and taller across the whole width.
 */
export const LADDER: readonly Size[] = Object.freeze([
  { w: 1, h: 1 },
  { w: 2, h: 2 },
  { w: 4, h: 2 },
  { w: 4, h: 4 },
  { w: 4, h: 6 },
  { w: 4, h: 8 },
]);

/** The allowed size closest to `want`, counting cells of difference; the smaller on a tie. */
export function nearestSize(allowed: readonly Size[], want: Partial<Size>, from?: Size): Size {
  const target = { w: want.w ?? from?.w ?? GRID_COLUMNS, h: want.h ?? from?.h ?? 1 };
  let best = allowed[0] ?? DEFAULT_SIZE;
  let distance = Infinity;
  for (const size of allowed) {
    const d = Math.abs(size.w - target.w) + Math.abs(size.h - target.h);
    if (d < distance) {
      best = size;
      distance = d;
    }
  }
  return best;
}

export type SizeStep = "wider" | "narrower" | "taller" | "shorter" | "bigger" | "smaller";

/**
 * The next allowed size from `current` in one direction. Wider and narrower keep the height,
 * taller and shorter the width, so the opposite key always undoes a step. Bigger and smaller go
 * to the next step of the `LADDER` the module allows, then to the next allowed size by cells;
 * first one that holds the current box (bigger) or fits in it (smaller), so neither side moves
 * the other way, and only failing that any. Null when there is none that way.
 */
export function stepSize(allowed: readonly Size[], current: Size, step: SizeStep): Size | null {
  if (step === "bigger" || step === "smaller") {
    const area = current.w * current.h;
    const holds = (outer: Size, inner: Size) => outer.w >= inner.w && outer.h >= inner.h;
    const next = (pool: readonly Size[], nested: boolean) =>
      step === "bigger"
        ? pool.find((size) => size.w * size.h > area && (!nested || holds(size, current)))
        : [...pool]
            .reverse()
            .find((size) => size.w * size.h < area && (!nested || holds(current, size)));
    const ladder = LADDER.filter((size) => allowed.some((other) => sameSize(other, size)));
    const found =
      next(ladder, true) ?? next(allowed, true) ?? next(ladder, false) ?? next(allowed, false);
    return found ? { w: found.w, h: found.h } : null;
  }
  const along = step === "wider" || step === "narrower" ? "w" : "h";
  const across = along === "w" ? "h" : "w";
  const grows = step === "wider" || step === "taller";
  const candidates = allowed.filter(
    (size) =>
      size[across] === current[across] &&
      (grows ? size[along] > current[along] : size[along] < current[along]),
  );
  let best: Size | null = null;
  for (const size of candidates) {
    const score = [
      Math.abs(size[along] - current[along]),
      Math.abs(size[across] - current[across]),
    ];
    const bestScore = best
      ? [Math.abs(best[along] - current[along]), Math.abs(best[across] - current[across])]
      : null;
    if (
      !bestScore ||
      score[0]! < bestScore[0]! ||
      (score[0] === bestScore[0] && score[1]! < bestScore[1]!)
    )
      best = size;
  }
  return best;
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number.isFinite(value) ? value : min)));

/** A size that fits the grid. */
export function fitSize(size: Partial<Size> | undefined): Size {
  return {
    w: clamp(size?.w ?? DEFAULT_SIZE.w, 1, GRID_COLUMNS),
    h: clamp(size?.h ?? DEFAULT_SIZE.h, 1, MAX_HEIGHT),
  };
}

/** A place that fits the grid: inside its width, never above the top or below the last row. */
export function fit(place: Place): Place {
  const { w, h } = fitSize(place);
  return {
    module: place.module,
    x: clamp(place.x, 0, GRID_COLUMNS - w),
    y: clamp(place.y, 0, MAX_ROW),
    w,
    h,
  };
}

/** Whether two boxes share a cell. */
export function overlaps(a: Place, b: Place): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The first row below everything; 0 on an empty grid. */
export function bottomOf(places: readonly Place[]): number {
  return places.reduce((most, place) => Math.max(most, place.y + place.h), 0);
}

/** Row by row, left to right: the order a person reads the screen in. */
export function byReading(a: Place, b: Place): number {
  return a.y - b.y || a.x - b.x;
}

/** Same modules in the same boxes, whatever the order of the list. */
export function samePlaces(a: readonly Place[], b: readonly Place[]): boolean {
  if (a.length !== b.length) return false;
  const other = new Map(b.map((place) => [place.module, place]));
  return a.every((place) => {
    const found = other.get(place.module);
    return (
      found !== undefined &&
      found.x === place.x &&
      found.y === place.y &&
      found.w === place.w &&
      found.h === place.h
    );
  });
}

/**
 * Make room, then let everything rise. The `anchors`, when given, keep their boxes while room is
 * made (they must not overlap each other); every other module that overlaps something placed
 * before it moves down just enough, in reading order, so the ones it lands on move down in turn.
 * Then gravity (`rise`): no gap stays that a module above could not fill. Returns the places in
 * reading order.
 */
export function settle(
  places: readonly Place[],
  anchors: ModuleId | readonly ModuleId[] = [],
): Place[] {
  const fixed = new Set(typeof anchors === "string" ? [anchors] : anchors);
  const placed: Place[] = places
    .filter((place) => fixed.has(place.module))
    .map((place) => ({ ...place }));
  const rest = places.filter((place) => !fixed.has(place.module)).sort(byReading);
  for (const original of rest) {
    const place = { ...original };
    for (;;) {
      const hit = placed.filter((other) => overlaps(place, other));
      if (hit.length === 0) break;
      place.y = Math.max(...hit.map((other) => other.y + other.h));
    }
    placed.push(place);
  }
  return rise(placed);
}

/**
 * Gravity: in reading order, each module moves up until it touches another or the top, and never
 * sideways, so its columns stay the ones a person gave it. A gap stays only where nothing above
 * can fall into it (beside a tall module, a wider one cannot rise past it). Like the panels of
 * Grafana and most dashboard grids; unlike Windows' tiles, nothing changes column or order to
 * fill a hole, so resizing one module never sends another somewhere unexpected.
 */
export function rise(places: readonly Place[]): Place[] {
  const risen: Place[] = [];
  for (const original of [...places].sort(byReading)) {
    const place = { ...original };
    while (place.y > 0 && !risen.some((other) => overlaps({ ...place, y: place.y - 1 }, other))) {
      place.y -= 1;
    }
    risen.push(place);
  }
  return risen.sort(byReading);
}

/**
 * One module at another size, its top left corner where it was (or as far left as the new width
 * needs), with room made for it: what it now covers moves down.
 */
export function resizeIn(places: readonly Place[], id: ModuleId, size: Size): Place[] {
  const box = places.find((place) => place.module === id);
  if (!box) return [...places];
  return putAt(places, { ...box, w: size.w, h: size.h });
}

/**
 * Put one module in a box (on screen already or not) and make room for it there: what it lands
 * on moves down, then everything rises. The others rise first without it, so the screen is read
 * as it would be without the module: put just under another module, it goes under it, rather
 * than rising straight back to where it came from.
 */
export function putAt(places: readonly Place[], place: Place): Place[] {
  const box = fit(place);
  const others = rise(places.filter((other) => other.module !== box.module));
  return settle([...others, box], box.module);
}

/**
 * Modules one under the other, full width, from the first free row below `after`. This is how a
 * plan from before the grid is read: the list it was becomes a column, in the same order.
 */
export function stack(
  ids: readonly ModuleId[],
  heightOf: (id: ModuleId) => number | undefined,
  after: readonly Place[] = [],
): Place[] {
  let y = bottomOf(after);
  return ids.map((module) => {
    const { h } = fitSize({ h: heightOf(module) });
    const place = { module, x: 0, y, w: GRID_COLUMNS, h };
    y += h;
    return place;
  });
}

/**
 * Lay modules out in this order with their sizes, each in the first free box that comes after
 * the one before it in reading order, so the screen reads in exactly this order and leaves no
 * gaps it does not need.
 */
export function flow(items: readonly (Size & { module: ModuleId })[]): Place[] {
  const placed: Place[] = [];
  let row = 0;
  let column = 0;
  for (const item of items) {
    const { w, h } = fitSize(item);
    let found: Place | null = null;
    for (let y = row; !found; y += 1) {
      for (let x = y === row ? column : 0; x + w <= GRID_COLUMNS; x += 1) {
        const box = { module: item.module, x, y, w, h };
        if (!placed.some((other) => overlaps(box, other))) {
          found = box;
          break;
        }
      }
    }
    placed.push(found);
    row = found.y;
    column = found.x + found.w;
  }
  return placed;
}

/** Whether every box starts on a row the grid has. */
export function withinRows(places: readonly Place[]): boolean {
  return places.every((place) => place.y <= MAX_ROW);
}

/**
 * A layout as stored, made right: each module once, every box inside the grid, nothing
 * overlapping. A layout that is already right comes back as it was. One that making room would
 * push past the last row is laid out again in reading order, without gaps: no module is lost.
 */
export function tidy(places: readonly Place[]): Place[] {
  const seen = new Set<ModuleId>();
  const unique: Place[] = [];
  for (const place of places) {
    if (seen.has(place.module)) continue;
    seen.add(place.module);
    unique.push(fit(place));
  }
  const settled = settle(unique);
  return withinRows(settled) ? settled : flow(settled);
}

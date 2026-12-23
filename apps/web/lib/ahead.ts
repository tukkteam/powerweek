/**
 * How the days ahead lay out below a card's day: each day is a row of small cards, one per thing
 * it holds, that wraps to a second row when they do not fit across. Pure, so it can be tested;
 * `components/app/ahead.tsx` measures the cards and draws the plan.
 */

/** One row of small cards, in pixels: a card, and the space to the next row of the same day. */
export const CARD = 28;
export const CARD_GAP = 6;
/** Between one day and the next. */
export const DAY_GAP = 10;
/** What a day takes with a single row of cards. */
export const DAY = CARD + DAY_GAP;
const LINE = CARD + CARD_GAP;
/** The "+3" that closes a day whose cards do not all show. */
const MORE = 38;
/** The widest a card gets among others: one long name must not take the row for itself. */
export const WIDEST = 260;

/** How short the card before the count may get to make room for it. */
const SHORTEST = 110;

export interface AheadDay {
  /** The cards on each row, by their place in the day. */
  rows: number[][];
  /** How many cards do not show. */
  more: number;
}

/** Lays cards out in at most `limit` rows, keeping room for the count of those left out. */
export function wrapCards(widths: readonly number[], width: number, limit: number): AheadDay {
  const most = widths.length > 1 ? Math.min(WIDEST, width) : width;
  const wide = (index: number) => Math.min(widths[index]!, most);
  const lay = (upTo: number, tail: number): number[][] | null => {
    const rows: number[][] = [[]];
    let used = 0;
    for (let index = 0; index < upTo; index += 1) {
      const step = (used > 0 ? CARD_GAP : 0) + wide(index);
      if (used + step <= width) {
        rows.at(-1)!.push(index);
        used += step;
        continue;
      }
      if (rows.length === limit) return null;
      rows.push([index]);
      used = wide(index);
    }
    if (tail === 0) return rows;
    // The count goes at the end of the last row, never on one of its own: the card before it
    // shortens to make room, while it still says something.
    const last = wide(upTo - 1);
    return used - last + Math.min(last, SHORTEST) + CARD_GAP + tail <= width ? rows : null;
  };
  for (let shown = widths.length; shown > 1; shown -= 1) {
    const rows = lay(shown, shown < widths.length ? MORE : 0);
    if (rows) return { rows, more: widths.length - shown };
  }
  // The first card always shows; next to the count, it shortens.
  return { rows: [widths.length > 0 ? [0] : []], more: Math.max(0, widths.length - 1) };
}

/**
 * The days that fit in a height, each with its rows. As many days as fit with one row come first:
 * seeing a day more beats seeing one whole. The room left then goes to second rows, and to any
 * after those, from the nearest day on.
 */
export function planAhead(
  days: readonly (readonly number[])[],
  room: { width: number; height: number },
): AheadDay[] {
  // The last day needs no space after it.
  const count = Math.max(0, Math.min(days.length, Math.floor((room.height + DAY_GAP) / DAY)));
  const shown = days.slice(0, count);
  if (!Number.isFinite(room.height))
    return shown.map((widths) => wrapCards(widths, room.width, Infinity));
  const plan = shown.map((widths) => wrapCards(widths, room.width, 1));
  let left = room.height + DAY_GAP - count * DAY;
  const most = Math.max(0, ...shown.map((widths) => widths.length));
  for (let limit = 2; limit <= most && left >= LINE; limit += 1)
    for (const [index, day] of plan.entries()) {
      if (day.more === 0) continue;
      const taller = wrapCards(shown[index]!, room.width, limit);
      const cost = LINE * (taller.rows.length - day.rows.length);
      if (cost > left) continue;
      plan[index] = taller;
      left -= cost;
    }
  return plan;
}

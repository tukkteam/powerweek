import { MEAL_SLOTS, type MealSlot } from "./module";

/**
 * How the Meals card lays out a day in the room it has: which meals show, how, and whether the
 * options of the open one fit in place. Pure and measured in pixels, like every card's plan
 * (docs/modules.md, "Every size"). Text is measured by its length, generously, so what is drawn
 * is never taller than planned.
 */

/** One slot of the day, as much of it as its height depends on. */
export interface SlotFacts {
  slot: MealSlot;
  state: "empty" | "choose" | "set";
  /** What it says: its dishes, or the chosen option. */
  titles: string[];
  /** A note under the dish. */
  note?: string;
  /** What its bar asks while it holds no dish, or while its options are open. */
  asks: string;
  /** The options it offers, if any. */
  options: string[];
  /** Whether an option is chosen, which adds a way to take the choice back. */
  chosen: boolean;
}

/** `hero`: inside the big bar. `row`: under its thin bar. `line`: one line, no bar over it. */
export type SlotForm = "hero" | "row" | "line";

export interface DayPlan {
  /** A column of meals, or the four side by side. */
  layout: "list" | "board";
  /** What shows, in the order of the day. */
  shown: { slot: MealSlot; form: SlotForm }[];
  /** Planned meals left out, for "+N more". */
  more: number;
  /** Whether there is room to say so; the header counts them all, and opens the whole module. */
  tells: boolean;
  /** How many lines the big dish may take, and whether its note shows, in a low card. */
  lines: 1 | 2 | 3 | 5;
  note: boolean;
  /** Whether the open meal's options show here; otherwise they open in the whole module. */
  inPlace: boolean;
  /** Options one under the other, or side by side where there is less height. */
  bubbles: "stack" | "flow";
  /** Dishes at full size, or smaller in a narrow card. */
  size: "large" | "small";
  /** How tall it all is, in pixels. */
  used: number;
}

/** As wide as this, in pixels, the four meals go side by side. */
export const BOARD_FROM = 700;
/** Narrower than this, a meal's name goes above its dish instead of beside it. */
export const STACK_BELOW = 300;
export const BOARD_GAP = 18;
/** The open or next meal's column on a board, relative to the others. */
export const BOARD_HERO = 1.9;

export const LABEL = 22;
const ROW_GAP = 14;
const LINE_HEIGHT = 36;
const MORE = 36;
/** The bar over a row, with the room under it. */
const BAR = 13;
const BUBBLE = 42;
export const BUBBLE_GAP = 8;
const BUBBLES_TOP = 12;
/** The quiet buttons under the options: edit them, take the choice back. */
const TOOLS = 40;

export const HERO = {
  large: { char: 15.6, line: 28, pad: 13, least: 54, side: 29, check: 44 },
  small: { char: 11.3, line: 22, pad: 9, least: 44, side: 22, check: 38 },
} as const;
/** The chevron beside a dish chosen among options. */
const CHEVRON = 24;

/** How many lines a text takes, wrapping whole words, at most `most`. */
export function linesOf(text: string, char: number, room: number, most: number): number {
  const width = Math.max(char, room);
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const size = word.length * char;
    const space = used > 0 ? char * 0.5 : 0;
    if (used > 0 && used + space + size > width) {
      lines += 1;
      used = 0;
    } else used += space;
    // A word longer than the line breaks across lines.
    const over = Math.max(0, Math.ceil(size / width) - 1);
    lines += over;
    used += size - over * width;
  }
  return Math.min(most, lines);
}

const sum = (values: number[], gap = 0) =>
  values.reduce((total, value) => total + value, 0) + gap * Math.max(0, values.length - 1);

/** The big dish in full, then with less of it, for a low card. */
const DEPTHS = [
  { lines: 5, note: true },
  { lines: 3, note: true },
  { lines: 2, note: false },
  { lines: 1, note: false },
] as const;
type Depth = (typeof DEPTHS)[number];

function heroHeight(
  facts: SlotFacts,
  width: number,
  size: DayPlan["size"],
  open: boolean,
  depth: Depth = DEPTHS[0],
): number {
  const h = HERO[size];
  const inner = width - h.side - h.check - (facts.options.length > 0 ? CHEVRON : 0);
  const texts = open || facts.state !== "set" ? [facts.asks] : facts.titles;
  const lines = texts.map((text) => linesOf(text, h.char, inner, depth.lines) * h.line);
  const note = !open && facts.note && depth.note ? 20 : 0;
  return LABEL + Math.max(h.least, h.pad * 2 + sum(lines, 6) + note);
}

function bubblesHeight(facts: SlotFacts, width: number, how: DayPlan["bubbles"]): number {
  const wide = (text: string) => Math.min(width, text.length * 8.2 + 38);
  const tall = (text: string) => BUBBLE + (linesOf(text, 8.2, width - 38, 2) - 1) * 20;
  if (how === "stack")
    return BUBBLES_TOP + sum(facts.options.map(tall), BUBBLE_GAP) + BUBBLE_GAP + TOOLS;
  let rows = 0;
  let used = Infinity;
  let height = 0;
  let row = 0;
  for (const option of facts.options) {
    if (used + BUBBLE_GAP + wide(option) > width) {
      height += row;
      rows += 1;
      row = 0;
      used = wide(option);
    } else used += BUBBLE_GAP + wide(option);
    row = Math.max(row, tall(option));
  }
  return BUBBLES_TOP + height + row + BUBBLE_GAP * rows + TOOLS;
}

/** A row under its bar: beside its name in a list, under it in a narrow card or on a board. */
function rowHeight(facts: SlotFacts, width: number, stacked: boolean): number {
  const room = width - (stacked ? 0 : 112) - 40;
  const text =
    facts.state === "set" ? facts.titles.map((title) => linesOf(title, 7.9, room, 2) * 21) : [30];
  const body = stacked ? 18 + sum(text, 4) : sum(text, 4);
  return BAR + Math.max(stacked ? 40 : 30, body);
}

/** The columns of the board, in pixels. */
export function boardColumns(width: number, hero: MealSlot | null): Record<MealSlot, number> {
  const parts = MEAL_SLOTS.map((slot) => (slot === hero ? BOARD_HERO : 1));
  const one = (width - BOARD_GAP * (MEAL_SLOTS.length - 1)) / sum(parts);
  return Object.fromEntries(MEAL_SLOTS.map((slot, index) => [slot, one * parts[index]!])) as Record<
    MealSlot,
    number
  >;
}

/** On a board a thin column's text may take a third line. */
function columnHeight(facts: SlotFacts, width: number): number {
  const text =
    facts.state === "set" ? facts.titles.map((title) => linesOf(title, 7.9, width, 3) * 21) : [21];
  return BAR + 28 + sum(text, 4);
}

/**
 * The best way to show a day in this much room. `hero` is the meal that is next, or the open one;
 * `open` is the meal whose options show, if any (always the hero).
 *
 * In order of preference: the four side by side when wide enough; every meal as a row; every
 * meal as a line; the options side by side instead of stacked; fewer meals, leaving out first
 * the empty ones, then what is behind, then the furthest ahead. When the options do not fit even
 * alone, they open in the whole module and the day is laid out without them.
 */
export function planDay(
  slots: readonly SlotFacts[],
  space: { width: number; height: number },
  { hero, open }: { hero: MealSlot | null; open: MealSlot | null },
): DayPlan {
  const { width, height } = space;
  const size = width < STACK_BELOW ? "small" : "large";
  const heroIndex = slots.findIndex((one) => one.slot === hero);

  if (width >= BOARD_FROM) {
    const columns = boardColumns(width, hero);
    for (const bubbles of open ? (["stack", "flow", null] as const) : ([null] as const)) {
      const used = Math.max(
        ...slots.map((one) =>
          one.slot === hero
            ? heroHeight(one, columns[one.slot], "large", bubbles !== null && one.slot === open) +
              (bubbles && one.slot === open ? bubblesHeight(one, columns[one.slot], bubbles) : 0)
            : columnHeight(one, columns[one.slot]),
        ),
      );
      if (used <= height)
        return {
          layout: "board",
          shown: slots.map((one) => ({ slot: one.slot, form: one.slot === hero ? "hero" : "row" })),
          more: 0,
          tells: true,
          lines: 5,
          note: true,
          inPlace: !open || bubbles !== null,
          bubbles: bubbles ?? "stack",
          size: "large",
          used,
        };
    }
  }

  const stacked = width < STACK_BELOW;
  /** The slots to leave out, first to last: empty, behind (furthest first), then ahead. */
  const ahead = heroIndex < 0 ? -1 : heroIndex;
  const others = slots.map((one, index) => ({ one, index })).filter(({ one }) => one.slot !== hero);
  const leaveOut = [
    ...others.filter(({ one }) => one.state === "empty").reverse(),
    ...others.filter(({ one, index }) => one.state !== "empty" && index < ahead),
    ...others.filter(({ one, index }) => one.state !== "empty" && index > ahead).reverse(),
  ].map(({ one }) => one.slot);

  const attempt = (
    form: "row" | "line",
    bubbles: DayPlan["bubbles"] | null,
    out: readonly MealSlot[],
    depth: Depth = DEPTHS[0],
    tells = true,
  ): DayPlan | null => {
    const shown = slots.filter((one) => !out.includes(one.slot));
    const more = slots.filter((one) => out.includes(one.slot) && one.state !== "empty").length;
    let used = 0;
    shown.forEach((one, index) => {
      const isHero = one.slot === hero;
      if (index > 0)
        used += form === "row" || isHero || shown[index - 1]!.slot === hero ? ROW_GAP : 0;
      used += isHero
        ? heroHeight(one, width, size, bubbles !== null && one.slot === open, depth) +
          (bubbles && one.slot === open ? bubblesHeight(one, width, bubbles) : 0)
        : form === "row"
          ? rowHeight(one, width, stacked)
          : LINE_HEIGHT;
    });
    if (more > 0 && tells)
      used += MORE + (shown.length > 0 && shown.at(-1)!.slot === hero ? BUBBLE_GAP : 0);
    if (used > height) return null;
    return {
      layout: "list",
      shown: shown.map((one) => ({ slot: one.slot, form: one.slot === hero ? "hero" : form })),
      more,
      tells,
      ...depth,
      inPlace: !open || bubbles !== null,
      bubbles: bubbles ?? "stack",
      size,
      used,
    };
  };

  for (const bubbles of open ? (["stack", "flow", null] as const) : ([null] as const)) {
    // The options side by side come before leaving meals out; one under the other, after.
    const most = bubbles === "stack" ? 0 : leaveOut.length;
    for (let n = 0; n <= most; n += 1) {
      const out = leaveOut.slice(0, n);
      const plan =
        attempt("row", bubbles, out) ??
        attempt("row", bubbles, out, DEPTHS[1]) ??
        attempt("line", bubbles, out) ??
        attempt("line", bubbles, out, DEPTHS[1]);
      if (plan) return plan;
    }
  }
  // A low card: less of the big dish, then no word of what is left out, before nothing at all.
  for (const tells of [true, false])
    for (const depth of DEPTHS)
      for (let n = 0; n <= leaveOut.length; n += 1) {
        const plan = attempt("line", null, leaveOut.slice(0, n), depth, tells);
        if (plan) return plan;
      }
  return {
    layout: "list",
    shown: [],
    more: slots.filter((one) => one.state !== "empty").length,
    tells: false,
    lines: 1,
    note: false,
    inPlace: false,
    bubbles: "stack",
    size,
    used: 0,
  };
}

/** The gap between two neighbours of a list, by their forms. */
export const gapAfter = (form: SlotForm, next: SlotForm): number =>
  form === "line" && next === "line" ? 0 : ROW_GAP;

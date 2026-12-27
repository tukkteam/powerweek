import type { Json, ModuleMessages, Operation, Size } from "@tukkteam/modules";
import type { DayKey, DayRelation } from "@tukkteam/modules/week";
import type { ComponentType } from "react";
import type { Locale } from "@/lib/i18n/config";

/**
 * What PowerWeek gives a module's views, and what it expects back. Views are plain React
 * components: everything they may use arrives as props, so a module never reaches into the app.
 */

/**
 * The dated facts of one module for the week on screen: ticks, picks, counts. Any of its seven
 * days can be read and written, whichever day is being shown.
 */
export interface ModuleRecords {
  get(day: DayKey, key: string): Json | undefined;
  /**
   * Store a fact for that day's date; null removes it. Shown at once and saved behind it, with
   * no receipt; writes to the same key go out in the order of the calls, and one that cannot
   * be saved puts the fact back. A key is 1 to 96 characters and a value at most 2000 bytes of
   * JSON.
   */
  set(day: DayKey, key: string, value: Json | null): void;
}

export interface ViewProps<State, Msg extends ModuleMessages = ModuleMessages> {
  /** The module's data, read-only (it is frozen). To change it, send operations. */
  data: State;
  /** The module's own strings in the person's language. */
  t: Msg;
  lang: Locale;
  /** The day being shown. */
  day: DayKey;
  /** Today's weekday, for a view that draws the whole week and marks where the person is. */
  today: DayKey;
  records: ModuleRecords;
}

export interface CardProps<State, Msg extends ModuleMessages = ModuleMessages> extends ViewProps<
  State,
  Msg
> {
  /** Whether `day` is before, on or after today. */
  relation: DayRelation;
  /**
   * The box the card has on the panel's grid, in columns and rows: any size from the module's
   * `minSize` to its `maxSize`. Lay the card out by its room in pixels (`useRoom`), not by cells:
   * two columns are 184 px wide on a phone and 608 on a desktop.
   */
  size: Size;
  /** The minute of the day when `day` is today; null otherwise. */
  now: number | null;
  /**
   * Send operations, the same ones the assistant writes. Resolves true once what could be
   * applied is saved, and also when there was nothing to change; false when nothing could be
   * done or the save failed. The receipt (which counts what was refused) and undo are handled
   * outside the module.
   */
  dispatch(operations: Operation[]): Promise<boolean>;
  /**
   * Something of this module was tapped on the day's timeline; `nonce` changes on every tap.
   * The card is scrolled into view for you. Read it with `useTapped` to open an editor.
   */
  focus: { id: string; nonce: number } | null;
}

/**
 * A module at a glance: what its card shows in one column of a phone or one row of the grid,
 * where there is room for one fact. The host draws it the same way for every module (a small
 * square, a strip, or a tower) and opens the whole module when it is tapped.
 */
export interface Glance {
  /** The one fact, as short as it gets: "3", "16:30", "2/4". */
  value: string;
  /** What the value is, in a word or two: "activities", "Dentist". */
  label: string;
  /** How far along the day's thing is, from 0 to 1: a ring around the icon, or a bar. */
  progress?: number;
  /** Whether it is all done: the value takes the module's tone. */
  done?: boolean;
  /** A few short lines, most important first, for a strip or a tower with room: "09:00 Work". */
  lines?: string[];
  /** Words instead of a value (a note): shown as text, as much as fits. */
  text?: string;
  /**
   * What the day holds, one by one and in the order it shows, where the days ahead show it as small
   * cards: a time, if it has one, and a few words. Left out, they show its text, its lines, or its
   * label. Empty for a day with nothing: they say the label, with no card.
   */
  items?: GlanceItem[];
}

/** One thing of a day, on a small card. */
export interface GlanceItem {
  text: string;
  time?: string;
}

export interface ModuleViews<State, Msg extends ModuleMessages = ModuleMessages> {
  /**
   * The module on the Today screen: the whole card, with its own editors. It fills the box the
   * module has on the panel's grid, whatever its size, and shows more of the module the more
   * room it has: read the room with `useRoom` and lay lists out with `FitList` (docs/modules.md,
   * "Every size"). In the smallest boxes the host draws `glance` instead. Opened whole, in a
   * sheet, the card has no height limit and shows everything.
   */
  Card: ComponentType<CardProps<State, Msg>>;
  /**
   * The module at a glance (see `Glance`), for the smallest boxes. Left out, the host shows the
   * module's week summary for the day.
   */
  glance?(props: CardProps<State, Msg>): Glance;
  /**
   * One day of the module in the week board. Left out, the module has no column there. It is
   * drawn inside a button that opens the day, so it holds text and spans only: nothing to press.
   */
  WeekCell?: ComponentType<ViewProps<State, Msg>>;
  /** How much spare width a card takes in its row in the week board’s reading view. */
  weekWeight?: number;
  /**
   * Whether the module holds anything on a day. Defaults to "its load is above zero"; a module
   * whose content does not count as load (a note) says so here.
   */
  hasDay?(data: State, day: DayKey): boolean;
  /** Everything the module holds on one day, shown on hover or long press in the week board. */
  Peek?: ComponentType<ViewProps<State, Msg>>;
}

// The registry holds views of modules with different data types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyViews = ModuleViews<any, any>;

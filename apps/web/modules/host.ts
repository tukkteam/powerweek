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
   * The box the card has on the panel's grid, in columns and rows: one of the module's `sizes`.
   * A card shows more or less for it; its width can also be asked with container queries.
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

export interface ModuleViews<State, Msg extends ModuleMessages = ModuleMessages> {
  /**
   * The module on the Today screen: the whole card, with its own editors. It fills the box the
   * module has on the panel's grid (`size` in the module), so it must look right at that height;
   * `ModuleCard` scrolls what does not fit.
   */
  Card: ComponentType<CardProps<State, Msg>>;
  /**
   * One day of the module in the week board. Left out, the module has no column there. It is
   * drawn inside a button that opens the day, so it holds text and spans only: nothing to press.
   */
  WeekCell?: ComponentType<ViewProps<State, Msg>>;
  /** How wide its column is in the week board, relative to the others. */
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

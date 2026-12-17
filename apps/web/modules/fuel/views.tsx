"use client";

import { fromMinutes, type DayKey } from "@tukkteam/modules/week";
import { Check, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Ahead } from "@/components/app/ahead";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { FitList } from "@/components/app/fit-list";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useFullView } from "@/components/app/module-sheet";
import { useRoom, useSpace } from "@/components/app/room";
import { useTapped } from "@/components/app/use-tapped";
import { useLocale } from "@/components/i18n/locale-provider";
import { fitRows, type Density as RoomDensity } from "@/lib/room";
import type { CardProps, Glance, ModuleRecords, ModuleViews, ViewProps } from "../host";
import type { FuelMessages } from "./messages";
import {
  currentMealSlot,
  FUEL_LIMITS,
  fuel,
  MEAL_SLOTS,
  mealSlots,
  mealTimes,
  pickKey,
  type Fuel,
  type Meal,
  type MealOption,
  type MealSlot,
  type SlotPlan,
} from "./module";

type Editing =
  | { kind: "meal"; item?: Meal; slot?: MealSlot }
  | {
      kind: "menu";
      slot: MealSlot;
      scope: "day" | "week";
      options: MealOption[];
      /** Days the week options apply to, kept when they are edited. */
      days?: DayKey[];
    }
  | null;

/** The id of the option chosen for a slot on a day, if any. */
const pickOf = (records: ModuleRecords, day: DayKey, slot: MealSlot): string | null => {
  const value = records.get(day, pickKey(slot));
  return typeof value === "string" ? value : null;
};

/**
 * Meals as a fuel gauge: four slots that fill as you plan them. A slot can hold one dish or a
 * range of options ("abanico"): you pick one each day with a tap, and the gauge fills.
 */
function FuelCard({
  data,
  t,
  lang,
  day,
  relation,
  now,
  records,
  dispatch,
  focus,
}: CardProps<Fuel, FuelMessages>) {
  const { dict } = useLocale();
  const [editing, setEditing] = useState<Editing>(null);
  const times = mealTimes(lang);
  const current = relation === "today" && now !== null ? currentMealSlot(now, times) : null;
  const slots = mealSlots(data, day);
  const planned = MEAL_SLOTS.filter((slot) => {
    const s = slots[slot];
    return s.kind === "fixed" || (s.kind === "options" && pickOf(records, day, slot));
  }).length;
  const anything = MEAL_SLOTS.some((slot) => slots[slot].kind !== "empty");
  const room = useRoom();
  const [measure, space] = useSpace<HTMLDivElement>();
  const narrow = space.width > 0 && space.width < STACK_BELOW;
  const rows = rowsOf(slots);
  const densities = narrow ? STACKED : DENSITIES;
  // Whether every row fits under a gauge this tall.
  const fitsUnder = (gauge: number) =>
    fitRows(rows.length, { width: space.width, height: space.height - gauge }, densities, {
      heightOf: (index, density, width) => rowHeight(rows[index]!, density, width),
      gap: LIST_GAP,
    }).more === 0;
  // The four slots as bars above the meals: in full when that leaves every meal in sight, thin
  // when that does, or when the meals do not all fit anyway (the bars still show the whole day).
  const gauge: "full" | "mini" | null = !room.bounded
    ? "full"
    : room.form === "full" && space.height >= FULL_GAUGE_FROM && fitsUnder(FULL_GAUGE)
      ? "full"
      : space.height >= MINI_GAUGE_FROM && (fitsUnder(MINI_GAUGE) || !fitsUnder(0))
        ? "mini"
        : null;
  // A wide card lays the day out across, one column per slot, when every slot fits in full.
  const across: 2 | 4 | 0 = space.width >= BOARD_FOUR ? 4 : space.width >= BOARD_TWO ? 2 : 0;
  const board =
    across !== 0 &&
    (!room.bounded ||
      boardHeight(slots, across, space.width) + (anything ? 0 : BOARD_HINT) <= space.height)
      ? across
      : 0;
  const openSlot = (slot: MealSlot) => {
    const s = slots[slot];
    if (s.kind === "fixed") setEditing({ kind: "meal", item: s.meals[0]! });
    else if (s.kind === "options") editOptions(slot, s.scope, s.options);
    else setEditing({ kind: "meal", slot });
  };

  const editOptions = (slot: MealSlot, scope: "day" | "week", options: MealOption[]) =>
    setEditing({ kind: "menu", slot, scope, options, days: data.menu?.[slot]?.days });

  // A meal tapped on the day's timeline opens its editor. (A slot with options has nothing to
  // edit there: the card is already scrolled into view, where an option is one tap away.)
  const tapped = useTapped(focus);
  if (tapped) {
    const meal = data.days[day].meals.find((candidate) => candidate.id === tapped);
    if (meal) setEditing({ kind: "meal", item: meal });
  }

  return (
    <>
      <ModuleCard
        icon={fuel.icon}
        title={t.name}
        meta={t.planned(planned, MEAL_SLOTS.length)}
        addLabel={dict.app.addTo(t.name)}
        onAdd={() => setEditing({ kind: "meal" })}
      >
        <div ref={measure} className="flex min-h-0 flex-1 flex-col">
          {board ? (
            <>
              <SlotBoard
                slots={slots}
                columns={board}
                current={current}
                times={times}
                t={t}
                picked={(slot) => pickOf(records, day, slot)}
                onPick={(slot, id) => records.set(day, pickKey(slot), id)}
                onSlot={(slot) => setEditing({ kind: "meal", slot })}
                onMeal={(meal) => setEditing({ kind: "meal", item: meal })}
                onOptions={editOptions}
              />
              {!anything ? <p className="type-caption pt-4 text-ink-muted">{t.empty}</p> : null}
              <Ahead gap={12} />
            </>
          ) : gauge === "full" ? (
            <SlotGauge
              slots={slots}
              current={current}
              times={times}
              t={t}
              picked={(slot) => pickOf(records, day, slot)}
              onSlot={openSlot}
            />
          ) : gauge === "mini" ? (
            <MiniGauge
              slots={slots}
              current={current}
              t={t}
              picked={(slot) => pickOf(records, day, slot)}
            />
          ) : null}
          {board ? null : !anything ? (
            <>
              <p className="type-body shrink-0 pt-3 text-ink-muted">{t.empty}</p>
              <Ahead />
            </>
          ) : (
            <FitList
              items={rows}
              densities={densities}
              keyOf={(row) => (row.kind === "meal" ? row.meal.id : row.slot)}
              heightOf={(row, density, width) => rowHeight(row, density, width)}
              label={t.name}
              gap={LIST_GAP}
              after={<Ahead />}
              row={(row, density) =>
                row.kind === "meal" ? (
                  <MealRow
                    meal={row.meal}
                    density={density}
                    narrow={narrow}
                    t={t}
                    onEdit={() => setEditing({ kind: "meal", item: row.meal })}
                  />
                ) : (
                  <OptionsRow
                    slot={row.slot}
                    scope={row.scope}
                    options={row.options}
                    density={density}
                    narrow={narrow}
                    chosen={pickOf(records, day, row.slot)}
                    t={t}
                    onPick={(id) => records.set(day, pickKey(row.slot), id)}
                    onEdit={() => editOptions(row.slot, row.scope, row.options)}
                  />
                )
              }
            />
          )}
        </div>
      </ModuleCard>

      <EditorDialog
        open={editing?.kind === "meal"}
        formKey={editing?.kind === "meal" ? (editing.item?.id ?? `new-${editing.slot}`) : "none"}
        title={editing?.kind === "meal" && editing.item ? t.editor.editMeal : t.editor.newMeal}
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) =>
          editing?.kind === "meal" && editing.item
            ? {
                op: "fuel.meal.update",
                id: editing.item.id,
                slot: form.text("slot"),
                title: form.text("title"),
                note: form.orNull("note"),
              }
            : {
                op: "fuel.meal.set",
                day,
                slot: form.text("slot"),
                title: form.text("title"),
                note: form.orUndefined("note"),
              }
        }
        onDelete={
          editing?.kind === "meal" && editing.item
            ? () => ({ op: "fuel.meal.remove", id: (editing.item as Meal).id })
            : undefined
        }
      >
        <Field label={t.editor.slot}>
          <select
            name="slot"
            defaultValue={
              editing?.kind === "meal" ? (editing.item?.slot ?? editing.slot ?? "lunch") : "lunch"
            }
            className={fieldClass}
          >
            {MEAL_SLOTS.map((slot) => (
              <option key={slot} value={slot}>
                {t.slots[slot]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t.editor.meal}>
          <input
            name="title"
            required
            maxLength={FUEL_LIMITS.title}
            defaultValue={editing?.kind === "meal" ? editing.item?.title : undefined}
            className={fieldClass}
          />
        </Field>
        <Field label={dict.editor.note} hint={dict.editor.optional}>
          <input
            name="note"
            maxLength={FUEL_LIMITS.note}
            defaultValue={editing?.kind === "meal" ? editing.item?.note : undefined}
            className={fieldClass}
          />
        </Field>
      </EditorDialog>

      <EditorDialog
        open={editing?.kind === "menu"}
        formKey={editing?.kind === "menu" ? `${editing.slot}-${editing.scope}` : "none"}
        title={
          editing?.kind === "menu" ? `${t.editor.optionsTitle} · ${t.slots[editing.slot]}` : ""
        }
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) => {
          const menu = editing as Extract<Editing, { kind: "menu" }>;
          const options = form
            .text("options")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          return form.raw("scope") === "week"
            ? { op: "fuel.menu.set", slot: menu.slot, options, days: menu.days }
            : { op: "fuel.options.set", day, slot: menu.slot, options };
        }}
        onDelete={() => {
          const menu = editing as Extract<Editing, { kind: "menu" }>;
          return menu.scope === "week"
            ? { op: "fuel.menu.clear", slot: menu.slot }
            : { op: "fuel.options.set", day, slot: menu.slot, options: [] };
        }}
      >
        <Field label={t.editor.optionsTitle} hint={t.editor.optionsHint}>
          <textarea
            name="options"
            required
            rows={4}
            defaultValue={
              editing?.kind === "menu"
                ? editing.options.map((option) => option.title).join("\n")
                : undefined
            }
            className={`${fieldClass} h-auto py-3 leading-relaxed`}
          />
        </Field>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="type-label mb-1.5 text-ink-muted">{t.editor.optionsScope}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["day", "week"] as const).map((scope) => (
              <label
                key={scope}
                className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-line text-[0.9375rem] font-bold text-ink-muted has-checked:border-tone has-checked:text-ink"
              >
                <input
                  type="radio"
                  name="scope"
                  value={scope}
                  defaultChecked={editing?.kind === "menu" && editing.scope === scope}
                  className="accent-(--tone)"
                />
                {scope === "day" ? t.editor.scopeThisDay : t.editor.scopeEveryDay}
              </label>
            ))}
          </div>
        </fieldset>
      </EditorDialog>
    </>
  );
}

/** One line of the list: a meal, or a slot with options to choose from. */
type Row =
  | { kind: "meal"; meal: Meal }
  | { kind: "options"; slot: MealSlot; scope: "day" | "week"; options: MealOption[] };

/** What a day holds, slot by slot: each meal, and each slot of options, in the order of the day. */
function rowsOf(slots: Record<MealSlot, SlotPlan>): Row[] {
  return MEAL_SLOTS.flatMap((slot): Row[] => {
    const s = slots[slot];
    if (s.kind === "fixed") return s.meals.map((meal) => ({ kind: "meal", meal }));
    if (s.kind === "options")
      return [{ kind: "options", slot, scope: s.scope, options: s.options }];
    return [];
  });
}

type Density = "roomy" | "rich" | "regular" | "dense";

/**
 * Four ways to draw a meal, richest first (lib/room.ts): the dish in up to two lines, with its
 * note; in one line with its note, and a slot's options as chips to tap (both); its slot beside
 * it; one line.
 */
const DENSITIES = [
  { name: "roomy", row: 82, column: 240 },
  { name: "rich", row: 66, column: 240 },
  { name: "regular", row: 48, column: 230 },
  { name: "dense", row: 40, column: 160 },
] as const satisfies readonly RoomDensity<Density>[];

/** In a narrow card (two columns of a phone) the slot goes above the dish. */
const STACKED = [
  { name: "roomy", row: 100, column: 140 },
  { name: "rich", row: 80, column: 140 },
  { name: "regular", row: 62, column: 140 },
  { name: "dense", row: 40, column: 120 },
] as const satisfies readonly RoomDensity<Density>[];

/** Chips to tap: how a slot's options show at these densities. */
const chips = (density: Density) => density === "roomy" || density === "rich";

/** Narrower than this, in pixels, rows stack. */
const STACK_BELOW = 230;
/** Between two columns of meals, in pixels. */
const LIST_GAP = 10;
/** How tall each gauge is, with its margin, and the least room each needs, in pixels. */
const FULL_GAUGE = 74;
const MINI_GAUGE = 20;
const FULL_GAUGE_FROM = 250;
const MINI_GAUGE_FROM = 140;

/**
 * How tall a row is at a density. A slot of options in a rich list shows them as chips, which
 * wrap: its label, then as many lines of chips as they need at this width.
 */
function rowHeight(row: Row, density: RoomDensity<Density>, width: number): number {
  if (row.kind === "meal" || !chips(density.name)) return density.row;
  const room = Math.max(1, width - 16);
  let lines = 1;
  let used = 0;
  for (const option of row.options) {
    const chip = Math.min(room, option.title.length * 7.6 + 46);
    if (used > 0 && used + chip > room) {
      lines += 1;
      used = 0;
    }
    used += chip + 6;
  }
  return 38 + lines * 46;
}

/** As wide as this, in pixels, the day is a board, one column per slot; two by two from `BOARD_TWO`. */
const BOARD_FOUR = 716;
const BOARD_TWO = 500;
/** Room for the hint under an empty board. */
const BOARD_HINT = 56;

/**
 * How tall a slot is on the board at this column width, in pixels: its head and bar, then its
 * dishes (each up to three lines, and two of note), its options as chips, or the button that plans
 * it. Text is measured by its length, generously, so that what is drawn is never taller.
 */
function slotHeight(plan: SlotPlan, width: number): number {
  const head = 30 + 8 + 8 + 8;
  const room = Math.max(1, width - 16);
  const lines = (text: string, char: number, most: number) =>
    Math.min(most, Math.max(1, Math.ceil((text.length * char) / room)));
  if (plan.kind === "empty") return head + 44;
  if (plan.kind === "options") return head + plan.options.length * 46;
  return (
    head +
    plan.meals.reduce(
      (sum, meal) =>
        sum + 16 + lines(meal.title, 8, 3) * 23 + (meal.note ? 2 + lines(meal.note, 7, 2) * 19 : 0),
      0,
    )
  );
}

/** How tall the board is: its tallest slot, or the tallest of each row of two. */
function boardHeight(slots: Record<MealSlot, SlotPlan>, columns: 2 | 4, width: number): number {
  const column = (width - 12 * (columns - 1)) / columns;
  const [a, b, c, d] = MEAL_SLOTS.map((slot) => slotHeight(slots[slot], column)) as [
    number,
    number,
    number,
    number,
  ];
  return columns === 4 ? Math.max(a, b, c, d) : Math.max(a, b) + 16 + Math.max(c, d);
}

/**
 * The day as a board, for a wide card: a column per slot, in order, each with its time and its
 * bar, then what it holds in full: dishes and their notes, options as chips to tap, or a button
 * to plan it.
 */
function SlotBoard({
  slots,
  columns,
  current,
  times,
  t,
  picked,
  onPick,
  onSlot,
  onMeal,
  onOptions,
}: {
  slots: Record<MealSlot, SlotPlan>;
  columns: 2 | 4;
  current: MealSlot | null;
  times: Record<MealSlot, number>;
  t: FuelMessages;
  picked: (slot: MealSlot) => string | null;
  onPick: (slot: MealSlot, id: string | null) => void;
  onSlot: (slot: MealSlot) => void;
  onMeal: (meal: Meal) => void;
  onOptions: (slot: MealSlot, scope: "day" | "week", options: MealOption[]) => void;
}) {
  const { dict } = useLocale();
  return (
    <ol
      aria-label={t.name}
      className={`grid shrink-0 gap-x-3 gap-y-4 ${columns === 4 ? "grid-cols-4" : "grid-cols-2"}`}
    >
      {MEAL_SLOTS.map((slot) => {
        const plan = slots[slot];
        const isNow = slot === current;
        const chosen = plan.kind === "options" ? picked(slot) : null;
        return (
          <li key={slot} className="flex min-w-0 flex-col gap-2">
            <div className="flex h-[30px] items-start justify-between gap-2">
              <span className="flex min-w-0 flex-col gap-1">
                <span className={`type-label truncate ${isNow ? "text-tone" : "text-ink-muted"}`}>
                  {t.slots[slot]}
                  {isNow ? ` · ${t.now}` : ""}
                </span>
                <span className="type-numeric truncate text-[0.6875rem] text-ink-muted">
                  {fromMinutes(times[slot])}
                  {plan.kind === "options"
                    ? ` · ${plan.scope === "week" ? t.scopeWeek : t.scopeDay}`
                    : ""}
                </span>
              </span>
              {plan.kind === "options" ? (
                <button
                  type="button"
                  onClick={() => onOptions(slot, plan.scope, plan.options)}
                  aria-label={`${t.editOptions} · ${t.slots[slot]}`}
                  className="-my-1.5 -mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
                >
                  <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <SlotBar plan={plan} chosen={chosen} now={isNow} className="h-2" />
            {plan.kind === "fixed" ? (
              plan.meals.map((meal) => (
                <button
                  key={meal.id}
                  type="button"
                  onClick={() => onMeal(meal)}
                  aria-label={dict.app.editItem(meal.title)}
                  className="-mx-2 flex flex-col gap-0.5 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-surface-raised"
                >
                  <span className="type-body line-clamp-3">{meal.title}</span>
                  {meal.note ? (
                    <span className="type-caption line-clamp-2 text-ink-muted">{meal.note}</span>
                  ) : null}
                </button>
              ))
            ) : plan.kind === "options" ? (
              <div
                role="radiogroup"
                aria-label={t.slots[slot]}
                className="flex flex-col items-start gap-1.5"
              >
                {plan.options.map((option) => (
                  <OptionChip
                    key={option.id}
                    option={option}
                    chosen={chosen}
                    t={t}
                    onPick={(id) => onPick(slot, id)}
                  />
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onSlot(slot)}
                className="flex h-11 min-w-0 items-center gap-2 rounded-[10px] border border-dashed border-tone/50 px-3 text-left text-[0.875rem] font-bold text-ink-muted transition-colors hover:border-tone hover:text-ink"
              >
                <Plus size={16} strokeWidth={2} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{t.addSlot(t.slots[slot])}</span>
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** One option of a slot, to choose for the day with a tap, or to tap again to undo. */
function OptionChip({
  option,
  chosen,
  t,
  onPick,
}: {
  option: MealOption;
  chosen: string | null;
  t: FuelMessages;
  onPick: (id: string | null) => void;
}) {
  const on = chosen === option.id;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={on ? t.unpickLabel(option.title) : t.pickLabel(option.title)}
      title={option.note}
      onClick={() => onPick(on ? null : option.id)}
      className={`inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-[0.875rem] transition-[background-color,border-color,color,opacity] duration-(--duration-quick) ${
        on
          ? "border-tone bg-tone font-semibold text-bg"
          : chosen
            ? "border-line text-ink-muted hover:border-tone/60 hover:text-ink"
            : "border-tone/45 hover:bg-tone/10"
      }`}
    >
      {on ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
      <span className="truncate">{option.title}</span>
    </button>
  );
}

/** The four slots of the day as bars that fill as they are planned; tap one to plan it. */
function SlotGauge({
  slots,
  current,
  times,
  t,
  picked,
  onSlot,
}: {
  slots: Record<MealSlot, SlotPlan>;
  current: MealSlot | null;
  times: Record<MealSlot, number>;
  t: FuelMessages;
  picked: (slot: MealSlot) => string | null;
  onSlot: (slot: MealSlot) => void;
}) {
  return (
    <ol className="mb-1.5 grid shrink-0 grid-cols-4 gap-1.5" style={{ height: FULL_GAUGE - 6 }}>
      {MEAL_SLOTS.map((slot) => {
        const s = slots[slot];
        const isNow = slot === current;
        const chosen = s.kind === "options" ? picked(slot) : null;
        return (
          <li key={slot}>
            <button
              type="button"
              onClick={() => onSlot(slot)}
              aria-label={
                s.kind === "fixed"
                  ? `${t.slots[slot]}: ${s.meals.map((m) => m.title).join(", ")}`
                  : s.kind === "options"
                    ? `${t.slots[slot]}: ${t.options(s.options.length)}`
                    : t.addSlot(t.slots[slot])
              }
              className="group flex w-full flex-col gap-2 rounded-[10px] px-0.5 py-1.5 text-left transition-colors hover:bg-surface-raised @min-[30rem]:px-1.5"
            >
              <span className="type-label h-3 text-tone" aria-hidden="true">
                {isNow ? t.now : ""}
              </span>
              <SlotBar plan={s} chosen={chosen} now={isNow} className="h-3" />
              <span className="flex flex-col gap-0.5">
                <span
                  className={`type-label truncate @max-[30rem]:tracking-[0.04em] ${isNow ? "text-tone" : "text-ink-muted"}`}
                >
                  {t.slots[slot]}
                </span>
                <span className="type-numeric text-[0.6875rem] text-ink-muted">
                  {fromMinutes(times[slot])}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The four slots as thin bars, for a card with less room: how much of the day is planned. */
function MiniGauge({
  slots,
  current,
  t,
  picked,
}: {
  slots: Record<MealSlot, SlotPlan>;
  current: MealSlot | null;
  t: FuelMessages;
  picked: (slot: MealSlot) => string | null;
}) {
  return (
    <div
      className="mb-1.5 grid shrink-0 grid-cols-4 items-center gap-1.5 px-0.5"
      style={{ height: MINI_GAUGE - 6 }}
      role="img"
      aria-label={MEAL_SLOTS.map(
        (slot) => `${t.slots[slot]}: ${slotState(slots[slot], picked(slot))}`,
      ).join(", ")}
    >
      {MEAL_SLOTS.map((slot) => (
        <SlotBar
          key={slot}
          plan={slots[slot]}
          chosen={slots[slot].kind === "options" ? picked(slot) : null}
          now={slot === current}
          className="h-1.5"
        />
      ))}
    </div>
  );
}

/** "planned", "to choose" or "empty", for a screen reader reading the thin bars. */
function slotState(plan: SlotPlan, chosen: string | null): string {
  if (plan.kind === "fixed") return plan.meals.map((meal) => meal.title).join(", ");
  if (plan.kind === "options")
    return chosen ? (plan.options.find((o) => o.id === chosen)?.title ?? "") : "—";
  return "—";
}

/** One slot's bar: a segment per meal, the options faint until one is chosen, dashed when empty. */
function SlotBar({
  plan,
  chosen,
  now,
  className,
}: {
  plan: SlotPlan;
  chosen: string | null;
  now: boolean;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`flex gap-[3px] rounded-full ${className} ${
        plan.kind === "empty" ? "border border-dashed border-tone/60 bg-tone/10" : ""
      } ${now ? "ring-2 ring-tone/40 ring-offset-2 ring-offset-surface" : ""}`}
    >
      {plan.kind === "fixed"
        ? plan.meals.map((meal) => (
            <span key={meal.id} className="h-full flex-1 rounded-full bg-tone" />
          ))
        : plan.kind === "options"
          ? chosen
            ? [<span key="chosen" className="h-full flex-1 rounded-full bg-tone" />]
            : plan.options.map((option) => (
                <span key={option.id} className="h-full flex-1 rounded-full bg-tone/35" />
              ))
          : null}
    </span>
  );
}

/** A meal: its slot and its dish, with its note when there is room. Tap it to change it. */
function MealRow({
  meal,
  density,
  narrow,
  t,
  onEdit,
}: {
  meal: Meal;
  density: Density;
  narrow: boolean;
  t: FuelMessages;
  onEdit: () => void;
}) {
  const { dict } = useLocale();
  const label = <span className="type-label shrink-0 text-tone">{t.slots[meal.slot]}</span>;
  const note =
    meal.note && chips(density) ? (
      <span className="type-caption truncate text-ink-muted">{meal.note}</span>
    ) : null;
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={dict.app.editItem(meal.title)}
      className={`h-full w-full rounded-[10px] px-2 text-left transition-colors hover:bg-surface-raised ${
        density === "dense"
          ? "flex items-center gap-3"
          : narrow
            ? "flex flex-col justify-center gap-1"
            : "grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3"
      }`}
    >
      {density === "dense" ? (
        <>
          {label}
          <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{meal.title}</span>
        </>
      ) : (
        <>
          {label}
          <span className="flex min-w-0 flex-col">
            <span className={`type-body ${density === "roomy" ? "line-clamp-2" : "truncate"}`}>
              {meal.title}
            </span>
            {note}
          </span>
        </>
      )}
    </button>
  );
}

/**
 * A slot with options to choose from. Rich, they are chips: tap one to choose it for the day.
 * Otherwise one line says what was chosen, or how many there are, and opens the whole module.
 */
function OptionsRow({
  slot,
  scope,
  options,
  density,
  narrow,
  chosen,
  t,
  onPick,
  onEdit,
}: {
  slot: MealSlot;
  scope: "day" | "week";
  options: MealOption[];
  density: Density;
  narrow: boolean;
  chosen: string | null;
  t: FuelMessages;
  onPick: (id: string | null) => void;
  onEdit: () => void;
}) {
  const full = useFullView();
  const pick = options.find((option) => option.id === chosen);
  if (!chips(density)) {
    const label = <span className="type-label shrink-0 text-tone">{t.slots[slot]}</span>;
    const value = pick ? (
      <span className="flex min-w-0 items-center gap-1.5">
        <Check size={14} strokeWidth={3} className="shrink-0 text-tone" aria-hidden="true" />
        <span className="truncate">{pick.title}</span>
      </span>
    ) : (
      <span className="truncate text-ink-muted">
        {t.options(options.length)} · {t.choose}
      </span>
    );
    return (
      <button
        type="button"
        onClick={full.open}
        aria-label={`${t.slots[slot]}: ${pick ? pick.title : t.options(options.length)}`}
        className={`h-full w-full rounded-[10px] px-2 text-left text-[0.9375rem] transition-colors hover:bg-surface-raised ${
          density === "dense"
            ? "flex items-center gap-3"
            : narrow
              ? "flex flex-col justify-center gap-1"
              : "grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3"
        }`}
      >
        {label}
        {value}
      </button>
    );
  }
  return (
    <div className="flex h-full flex-col gap-2 px-2 py-1">
      <div className="flex items-center justify-between gap-2">
        <span className="type-label truncate text-tone">
          {t.slots[slot]}
          <span className="text-ink-muted">
            {" · "}
            {scope === "week" ? t.scopeWeek : t.scopeDay}
            {chosen ? "" : ` · ${t.choose}`}
          </span>
        </span>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`${t.editOptions} · ${t.slots[slot]}`}
          className="-my-2 -mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-raised hover:text-ink"
        >
          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <div role="radiogroup" aria-label={t.slots[slot]} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <OptionChip key={option.id} option={option} chosen={chosen} t={t} onPick={onPick} />
        ))}
      </div>
    </div>
  );
}

/**
 * Meals at a glance. Today: the meal it is time for, and how much of the day is planned; the
 * lines are the other meals, in order. Another day: how many of its meals are planned.
 */
function fuelGlance({
  data,
  t,
  lang,
  day,
  relation,
  now,
  records,
}: CardProps<Fuel, FuelMessages>): Glance {
  const times = mealTimes(lang);
  const slots = mealSlots(data, day);
  const dish = (slot: MealSlot): string | null => {
    const s = slots[slot];
    if (s.kind === "fixed") return s.meals.map((meal) => meal.title).join(", ");
    if (s.kind === "options") {
      const chosen = pickOf(records, day, slot);
      return s.options.find((option) => option.id === chosen)?.title ?? t.options(s.options.length);
    }
    return null;
  };
  const planned = MEAL_SLOTS.filter((slot) => {
    const s = slots[slot];
    return s.kind === "fixed" || (s.kind === "options" && pickOf(records, day, slot));
  }).length;
  const progress = planned / MEAL_SLOTS.length;
  const line = (slot: MealSlot) => `${t.slots[slot]} · ${dish(slot) ?? "—"}`;
  if (relation === "today" && now !== null) {
    const current = currentMealSlot(now, times);
    const after = MEAL_SLOTS.slice(MEAL_SLOTS.indexOf(current) + 1);
    return {
      value: fromMinutes(times[current]),
      label: `${t.slots[current]} · ${dish(current) ?? "—"}`,
      progress,
      done: planned === MEAL_SLOTS.length,
      lines: after.filter((slot) => dish(slot)).map(line),
    };
  }
  const lines = MEAL_SLOTS.filter((slot) => dish(slot)).map(line);
  return {
    value: t.planned(planned, MEAL_SLOTS.length),
    label: t.name,
    progress,
    done: planned === MEAL_SLOTS.length,
    lines,
    // Where the days ahead list it, a day with nothing says so, not just "Meals".
    ...(lines.length === 0 ? { summary: t.none } : {}),
  };
}

function FuelCell({ data, t, day, records }: ViewProps<Fuel, FuelMessages>) {
  const { dict } = useLocale();
  const slots = mealSlots(data, day);
  const lines = MEAL_SLOTS.flatMap((slot) => {
    const s = slots[slot];
    if (s.kind === "fixed")
      return s.meals.map((meal) => ({ key: meal.id, slot, text: meal.title, pending: false }));
    if (s.kind !== "options") return [];
    const chosen = s.options.find((option) => option.id === pickOf(records, day, slot));
    return [
      { key: slot, slot, text: chosen?.title ?? t.options(s.options.length), pending: !chosen },
    ];
  });
  const planned = MEAL_SLOTS.filter((slot) => slots[slot].kind !== "empty").length;
  const shown = lines.slice(0, 3);
  const more = lines.length - shown.length;
  return (
    <>
      <CellHeader title={t.name} extra={t.planned(planned, MEAL_SLOTS.length)} />
      <span className="grid grid-cols-4 gap-1" aria-hidden="true">
        {MEAL_SLOTS.map((slot) => {
          const s = slots[slot];
          const full = s.kind === "fixed" || (s.kind === "options" && pickOf(records, day, slot));
          return (
            <span
              key={slot}
              className={`h-1.5 rounded-full ${full ? "bg-tone" : s.kind === "options" ? "bg-tone/45" : "bg-tone/15"}`}
            />
          );
        })}
      </span>
      <span className="flex flex-col gap-1">
        {shown.map((line) => (
          <span key={line.key} className="flex min-w-0 items-baseline gap-2">
            <span className="type-label w-[4.25rem] shrink-0 truncate text-[0.625rem] text-tone">
              {t.slots[line.slot]}
            </span>
            <span
              className={`truncate text-[0.875rem] ${line.pending ? "text-ink-muted italic" : ""}`}
            >
              {line.text}
            </span>
          </span>
        ))}
      </span>
      {more > 0 ? (
        <span className="type-label mt-auto text-ink-muted">{dict.week.more(more)}</span>
      ) : null}
    </>
  );
}

function FuelPeek({ data, t, day, records }: ViewProps<Fuel, FuelMessages>) {
  const slots = mealSlots(data, day);
  return (
    <ul className="flex flex-col gap-2.5">
      {MEAL_SLOTS.map((slot) => {
        const s = slots[slot];
        if (s.kind === "empty") return null;
        const chosen = s.kind === "options" ? pickOf(records, day, slot) : null;
        return (
          <li key={slot} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-3">
            <span className="type-label text-tone">{t.slots[slot]}</span>
            <span className="flex min-w-0 flex-col gap-1">
              {s.kind === "fixed"
                ? s.meals.map((meal) => (
                    <span key={meal.id} className="text-[0.9375rem] leading-snug">
                      {meal.title}
                    </span>
                  ))
                : s.options.map((option) => (
                    <span
                      key={option.id}
                      className={`text-[0.9375rem] leading-snug ${
                        chosen === option.id
                          ? "font-semibold text-tone"
                          : chosen
                            ? "text-ink-muted"
                            : ""
                      }`}
                    >
                      {chosen === option.id ? "✓ " : "· "}
                      {option.title}
                    </span>
                  ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export const views: ModuleViews<Fuel, FuelMessages> = {
  Card: FuelCard,
  glance: fuelGlance,
  WeekCell: FuelCell,
  weekWeight: 3,
  Peek: FuelPeek,
};

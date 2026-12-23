"use client";

import type { Operation } from "@tukkteam/modules";
import type { DayKey } from "@tukkteam/modules/week";
import { useState } from "react";
import { Ahead } from "@/components/app/ahead";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useFullView } from "@/components/app/module-sheet";
import { useSpace } from "@/components/app/room";
import { useTapped } from "@/components/app/use-tapped";
import { useLocale } from "@/components/i18n/locale-provider";
import type { CardProps, Glance, ModuleRecords, ModuleViews, ViewProps } from "../host";
import { MealsDay, type MealState } from "./day";
import type { FuelMessages } from "./messages";
import {
  eatenKey,
  FUEL_LIMITS,
  fuel,
  guessTimes,
  MEAL_SLOTS,
  mealSlots,
  nextSlot,
  pickKey,
  type Fuel,
  type Meal,
  type MealOption,
  type MealSlot,
} from "./module";
import { linesOf, planDay } from "./plan";
import { TimesDialog } from "./times-dialog";

interface MealEditing {
  kind: "meal";
  item?: Meal;
  slot?: MealSlot;
}
interface MenuEditing {
  kind: "menu";
  slot: MealSlot;
  scope: "day" | "week";
  options: MealOption[];
  /** Days the week options apply to, kept when they are edited. */
  days?: DayKey[];
}

/** The id of the option chosen for a slot on a day, if any. */
const pickOf = (records: ModuleRecords, day: DayKey, slot: MealSlot): string | null => {
  const value = records.get(day, pickKey(slot));
  return typeof value === "string" ? value : null;
};

const isEaten = (records: ModuleRecords, day: DayKey, slot: MealSlot): boolean =>
  Boolean(records.get(day, eatenKey(slot)));

/** The day's four slots with everything a view needs of each: dish, choice, time and tick. */
function mealsOf(
  data: Fuel,
  records: ModuleRecords,
  day: DayKey,
  t: FuelMessages,
): Record<MealSlot, MealState> {
  const slots = mealSlots(data, day);
  return Object.fromEntries(
    MEAL_SLOTS.map((slot) => {
      const plan = slots[slot];
      const picked = plan.kind === "options" ? pickOf(records, day, slot) : null;
      const option =
        plan.kind === "options" ? (plan.options.find((one) => one.id === picked) ?? null) : null;
      const eaten = plan.kind !== "empty" && isEaten(records, day, slot);
      const titles =
        plan.kind === "fixed"
          ? plan.meals.map((meal) => meal.title)
          : option
            ? [option.title]
            : plan.kind === "options" && eaten
              ? [t.options(plan.options.length)]
              : [];
      const state: MealState = {
        slot,
        plan,
        option,
        eaten,
        time: data.days[day].times?.[slot],
        facts: {
          slot,
          state: plan.kind === "empty" ? "empty" : titles.length > 0 ? "set" : "choose",
          titles,
          note: plan.kind === "fixed" ? plan.meals[0]!.note : option?.note,
          asks: plan.kind === "empty" ? t.askEmpty : option ? t.askOther : t.ask,
          options: plan.kind === "options" ? plan.options.map((one) => one.title) : [],
          chosen: option !== null,
        },
      };
      return [slot, state];
    }),
  ) as Record<MealSlot, MealState>;
}

/** The meal that is next, when the day is today. */
function upNext(
  { data, day, relation, now, lang }: CardProps<Fuel, FuelMessages>,
  meals: Record<MealSlot, MealState>,
): MealSlot | null {
  if (relation !== "today" || now === null) return null;
  return nextSlot(mealSlots(data, day), {
    now,
    times: guessTimes(data, day, lang),
    eaten: (slot) => meals[slot].eaten,
  });
}

/**
 * The day's meals, the next one first in sight (day.tsx draws them, plan.ts lays them out). A
 * slot holds one dish, or options to choose one from each day: while the next meal has none
 * chosen, its options are open, and choosing one closes them.
 */
function FuelCard(props: CardProps<Fuel, FuelMessages>) {
  const { data, t, day, relation, records, dispatch, focus } = props;
  const { dict } = useLocale();
  const full = useFullView();
  const [editing, setEditing] = useState<MealEditing | MenuEditing | null>(null);
  const [timing, setTiming] = useState(false);
  /** The slot opened by hand on a day (null: put away by hand); without one, it follows the day. */
  const [opened, setOpened] = useState<{ day: DayKey; slot: MealSlot | null } | null>(null);
  const [measure, space] = useSpace<HTMLDivElement>();

  const bySlot = mealsOf(data, records, day, t);
  const meals = MEAL_SLOTS.map((slot) => bySlot[slot]);
  const facts = meals.map((meal) => meal.facts);
  const next = upNext(props, bySlot);
  const own = opened?.day === day ? opened : null;
  const wanted = own ? own.slot : next && bySlot[next].facts.state === "choose" ? next : null;
  const open = wanted && bySlot[wanted].facts.options.length > 0 ? wanted : null;
  const hero = open ?? next;
  const plan = planDay(facts, space, { hero, open });

  const planned = facts.filter((one) => one.state !== "empty").length;
  const eaten = meals.filter((meal) => meal.eaten).length;

  const editOptions = (slot: MealSlot) => {
    const s = bySlot[slot].plan;
    if (s.kind === "options")
      setEditing({
        kind: "menu",
        slot,
        scope: s.scope,
        options: s.options,
        days: data.menu?.[slot]?.days,
      });
  };

  const timeOf = (slot: MealSlot) => bySlot[slot].time ?? "";

  // A meal tapped on the day's timeline opens its editor; one with options, its options.
  const tapped = useTapped(focus);
  if (tapped) {
    const meal = data.days[day].meals.find((candidate) => candidate.id === tapped);
    const slot = MEAL_SLOTS.find((candidate) => tapped === `options-${candidate}`);
    if (meal) setEditing({ kind: "meal", item: meal });
    else if (slot) setOpened({ day, slot });
  }

  /** What deleting means for what is being edited; options not written yet have nothing to delete. */
  let deletion: (() => Operation) | undefined;
  if (editing?.kind === "meal" && editing.item) {
    const { id } = editing.item;
    deletion = () => ({ op: "fuel.meal.remove", id });
  } else if (editing?.kind === "menu" && editing.options.length > 0) {
    const { slot, scope } = editing;
    deletion = () =>
      scope === "week"
        ? { op: "fuel.menu.clear", slot }
        : { op: "fuel.options.set", day, slot, options: [] };
  }

  return (
    <>
      <ModuleCard
        icon={fuel.icon}
        title={t.name}
        meta={
          planned === 0 ? undefined : relation === "future" ? planned : t.progress(eaten, planned)
        }
        addLabel={dict.app.addTo(t.name)}
        onAdd={() => setEditing({ kind: "meal" })}
        settingsLabel={t.times.open}
        onSettings={() => setTiming(true)}
      >
        <div ref={measure} className="flex min-h-0 flex-1 flex-col">
          {space.width > 0 ? (
            <>
              <MealsDay
                meals={meals}
                plan={plan}
                open={open}
                width={space.width}
                day={day}
                ticks={relation !== "future"}
                t={t}
                actions={{
                  toggle(slot) {
                    if (open === slot && plan.inPlace) return setOpened({ day, slot: null });
                    // Where its options do not fit, they open in the whole module.
                    if (planDay(facts, space, { hero: slot, open: slot }).inPlace)
                      setOpened({ day, slot });
                    else full.open();
                  },
                  pick(slot, option) {
                    records.set(day, pickKey(slot), option);
                    // A choice made, the card goes back to the meal that is next.
                    setOpened(option === null ? { day, slot } : null);
                  },
                  eat(slot, yes) {
                    records.set(day, eatenKey(slot), yes ? true : null);
                    setOpened(null);
                  },
                  add: (slot) => setEditing({ kind: "meal", slot }),
                  edit: (item) => setEditing({ kind: "meal", item }),
                  editOptions,
                }}
              />
              {planned === 0 &&
              space.height - plan.used >= 16 + 18 * linesOf(t.empty, 7, space.width, 9) ? (
                <p className="type-caption shrink-0 pt-4 text-ink-muted">{t.empty}</p>
              ) : null}
              {plan.more === 0 ? <Ahead gap={14} /> : null}
            </>
          ) : null}
        </div>
      </ModuleCard>

      <TimesDialog
        open={timing}
        data={data}
        t={t}
        onClose={() => setTiming(false)}
        dispatch={dispatch}
      />

      {/* One window for a dish and for options to choose from: going from one to the other changes
          what is in it. */}
      <EditorDialog
        open={editing !== null}
        formKey={
          editing?.kind === "menu"
            ? `menu-${editing.slot}-${editing.scope}`
            : (editing?.item?.id ?? `new-${editing?.slot}`)
        }
        title={
          editing?.kind === "menu"
            ? `${t.editor.optionsTitle} · ${t.slots[editing.slot]}`
            : editing?.item
              ? t.editor.editMeal
              : t.editor.newMeal
        }
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) => {
          if (editing?.kind === "menu") {
            const options = form
              .text("options")
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean);
            return form.raw("scope") === "week"
              ? { op: "fuel.menu.set", slot: editing.slot, options, days: editing.days }
              : { op: "fuel.options.set", day, slot: editing.slot, options };
          }
          const slot = form.text("slot") as MealSlot;
          const title = form.text("title");
          const meal = editing?.item
            ? {
                op: "fuel.meal.update",
                id: editing.item.id,
                slot,
                title,
                note: form.orNull("note"),
              }
            : { op: "fuel.meal.set", day, slot, title, note: form.orUndefined("note") };
          // The time is the slot's on this day: sent only when it was changed here.
          const time = form.text("time");
          return time === timeOf(slot)
            ? meal
            : [meal, { op: "fuel.times.set", slot, time: time || null, days: [day] }];
        }}
        onDelete={deletion}
      >
        {editing?.kind === "menu" ? (
          <MenuFields editing={editing} t={t} />
        ) : editing ? (
          <MealFields
            editing={editing}
            timeOf={timeOf}
            t={t}
            onSeveral={(slot) => setEditing({ kind: "menu", slot, scope: "day", options: [] })}
          />
        ) : null}
      </EditorDialog>
    </>
  );
}

/** One dish: when, what, its time that day if it has one, and a note. */
function MealFields({
  editing,
  timeOf,
  t,
  onSeveral,
}: {
  editing: MealEditing;
  /** The time a slot has on this day; "" for none. */
  timeOf: (slot: MealSlot) => string;
  t: FuelMessages;
  /** From one dish to several to choose from, for the slot picked so far. */
  onSeveral: (slot: MealSlot) => void;
}) {
  const { dict } = useLocale();
  const { item } = editing;
  const [slot, setSlot] = useState<MealSlot>(item?.slot ?? editing.slot ?? "lunch");
  return (
    <>
      <Field label={t.editor.slot}>
        <select
          name="slot"
          value={slot}
          onChange={(event) => setSlot(event.target.value as MealSlot)}
          className={fieldClass}
        >
          {MEAL_SLOTS.map((one) => (
            <option key={one} value={one}>
              {t.slots[one]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t.editor.meal}>
        <input
          name="title"
          required
          maxLength={FUEL_LIMITS.title}
          defaultValue={item?.title}
          className={fieldClass}
        />
      </Field>
      {item ? null : (
        <button
          type="button"
          onClick={() => onSeveral(slot)}
          className="-mt-2 self-start text-[0.875rem] font-semibold text-tone hover:underline"
        >
          {t.editor.several}
        </button>
      )}
      <Field label={dict.editor.time} hint={dict.editor.optional}>
        <input
          key={slot}
          name="time"
          type="time"
          defaultValue={timeOf(slot)}
          className={fieldClass}
        />
      </Field>
      <Field label={dict.editor.note} hint={dict.editor.optional}>
        <input
          name="note"
          maxLength={FUEL_LIMITS.note}
          defaultValue={item?.note}
          className={fieldClass}
        />
      </Field>
    </>
  );
}

/** Dishes to choose from, one per line, for this day or for the whole week. */
function MenuFields({ editing, t }: { editing: MenuEditing; t: FuelMessages }) {
  return (
    <>
      <Field label={t.editor.optionsTitle} hint={t.editor.optionsHint}>
        <textarea
          name="options"
          required
          autoFocus
          rows={4}
          defaultValue={editing.options.map((option) => option.title).join("\n")}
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
                defaultChecked={editing.scope === scope}
                className="accent-(--tone)"
              />
              {scope === "day" ? t.editor.scopeThisDay : t.editor.scopeEveryDay}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/**
 * Meals at a glance. Today: the meal that is next (its time, when it has one), and how much of
 * the day is eaten; the lines are the meals after it. Another day: how many meals it has, and in
 * cards for the days ahead, just the dishes.
 */
function fuelGlance(props: CardProps<Fuel, FuelMessages>): Glance {
  const { data, t, day, relation, records } = props;
  const meals = mealsOf(data, records, day, t);
  const planned = MEAL_SLOTS.filter((slot) => meals[slot].facts.state !== "empty");
  const eaten = planned.filter((slot) => meals[slot].eaten).length;
  const dish = (slot: MealSlot): string => {
    const { facts } = meals[slot];
    return (
      facts.titles.join(", ") || (facts.options.length ? t.options(facts.options.length) : "—")
    );
  };
  const line = (slot: MealSlot) => `${t.slots[slot]} · ${dish(slot)}`;
  // A dish says which meal it is well enough; "3 options" does not.
  const items = planned.map((slot) => ({
    text: meals[slot].facts.titles.length > 0 ? dish(slot) : line(slot),
  }));
  const progress = planned.length > 0 ? eaten / planned.length : 0;
  const next = upNext(props, meals);
  if (next) {
    const time = meals[next].time;
    return {
      value: time ?? t.progress(eaten, planned.length),
      label: planned.length > 0 ? line(next) : t.none,
      progress,
      lines: planned
        .filter((slot) => MEAL_SLOTS.indexOf(slot) > MEAL_SLOTS.indexOf(next))
        .map(line),
      items,
    };
  }
  const done = planned.length > 0 && eaten === planned.length;
  return {
    value: relation === "future" ? String(planned.length) : t.progress(eaten, planned.length),
    label: planned.length === 0 ? t.none : done ? t.allEaten : t.name,
    ...(relation === "future" ? {} : { progress }),
    done,
    lines: planned.map(line),
    items,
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
          const set = s.kind === "fixed" || (s.kind === "options" && pickOf(records, day, slot));
          const eaten = s.kind !== "empty" && isEaten(records, day, slot);
          return (
            <span
              key={slot}
              className={`h-1.5 rounded-full ${
                eaten
                  ? "bg-tone"
                  : set
                    ? "bg-tone/50"
                    : s.kind === "options"
                      ? "bg-tone/30"
                      : "bg-tone/12"
              }`}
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
            <span className="type-label flex flex-col gap-1 text-tone">
              {t.slots[slot]}
              {data.days[day].times?.[slot] ? (
                <span className="tracking-normal text-ink-muted">{data.days[day].times[slot]}</span>
              ) : null}
            </span>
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

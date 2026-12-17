"use client";

import { sameText } from "@tukkteam/modules";
import { DAY_KEYS, isDayKey, type DayKey } from "@tukkteam/modules/week";
import { Check, Minus, Pencil } from "lucide-react";
import { useState } from "react";
import { EditorDialog, Field, fieldClass, type FormReader } from "@/components/app/editor-dialog";
import { FitList } from "@/components/app/fit-list";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useRoom, useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import type { Density as RoomDensity } from "@/lib/room";
import { useJustDone } from "@/lib/use-just-done";
import type { CardProps, Glance, ModuleRecords, ModuleViews, ViewProps } from "../host";
import type { HabitsMessages } from "./messages";
import {
  amountOf,
  appliesOn,
  changesTo,
  fillOf,
  HABIT_LIMITS,
  habits,
  habitsOn,
  isDone,
  nextAmount,
  progressOf,
  recordOf,
  targetOf,
  tidy,
  type Habit,
  type HabitOperation,
  type Habits,
} from "./module";

type Editing = { item?: Habit } | null;

/** How much of a habit was done on a day of the visible week. */
const amountOn = (records: ModuleRecords, habit: Habit, day: DayKey): number =>
  amountOf(records.get(day, habit.id));

/** "2/5": how many of a day's habits are done. */
const tally = (records: ModuleRecords, list: readonly Habit[], day: DayKey): string =>
  `${list.filter((habit) => isDone(habit, amountOn(records, habit, day))).length}/${list.length}`;

/** The habit a submitted form states, as it would be stored. No day ticked means every day. */
function readForm(form: FormReader): Omit<Habit, "id"> {
  return tidy({
    title: form.text("title"),
    target: Number(form.text("target")) || undefined,
    unit: form.orUndefined("unit"),
    days: form.all("days").filter(isDayKey),
  });
}

type Density = "roomy" | "rich" | "regular" | "dense";

/**
 * Four ways to draw a habit, richest first (lib/room.ts): its bar, and below it the week day by
 * day; its bar with the week in miniature beside it (both with buttons to take one off and to
 * edit it); its bar; one line with its tick or count. Taking one off and editing are always in
 * the whole module.
 */
const DENSITIES = [
  { name: "roomy", row: 104, column: 230 },
  { name: "rich", row: 68, column: 300 },
  { name: "regular", row: 56, column: 200 },
  { name: "dense", row: 40, column: 140 },
] as const satisfies readonly RoomDensity<Density>[];

/**
 * In a narrow card (two columns of a phone) a row has no room beside it for buttons: the week,
 * when it shows, is its rings alone, and the whole module takes one off and edits.
 */
const NARROW = [
  { name: "roomy", row: 92, column: 140 },
  { name: "regular", row: 56, column: 140 },
  { name: "dense", row: 40, column: 120 },
] as const satisfies readonly RoomDensity<Density>[];

/** Narrower than this, in pixels, rows are narrow. */
const NARROW_BELOW = 200;

/** As wide as this, in pixels (three columns of a desktop), the habits are a table of the week. */
const BOARD_FROM = 640;
/** The table's head and each of its rows, in pixels. */
const BOARD_HEAD = 28;
const BOARD_ROW = 44;

/**
 * Habits as bars that fill: one row per habit of the day, as rich as the room allows. Tapping a
 * row adds one (a habit done once a day is ticked and unticked). In a wide card, the week as a
 * table: a column per day, as full as each day was.
 */
function HabitsCard({ data, t, day, records, dispatch }: CardProps<Habits, HabitsMessages>) {
  const { dict } = useLocale();
  const [editing, setEditing] = useState<Editing>(null);
  const today = habitsOn(data, day);
  const item = editing?.item;
  const room = useRoom();
  const [measure, space] = useSpace<HTMLDivElement>();
  const narrow = space.width > 0 && space.width < NARROW_BELOW;
  const board =
    space.width >= BOARD_FROM &&
    (!room.bounded || BOARD_HEAD + today.length * BOARD_ROW <= space.height);

  const taken = (title: string) =>
    data.items.some((other) => other.id !== item?.id && sameText(other.title, title.trim()));

  return (
    <>
      <ModuleCard
        icon={habits.icon}
        title={t.name}
        meta={today.length > 0 ? tally(records, today, day) : undefined}
        addLabel={data.items.length < HABIT_LIMITS.items ? dict.app.addTo(t.name) : undefined}
        onAdd={() => setEditing({})}
      >
        <div ref={measure} className="flex min-h-0 flex-1 flex-col">
          {today.length === 0 ? (
            <p className="type-body py-2 text-ink-muted">
              {data.items.length === 0 ? t.empty : t.noneToday}
            </p>
          ) : board ? (
            <WeekBoard
              habits={today}
              day={day}
              t={t}
              records={records}
              onEdit={(habit) => setEditing({ item: habit })}
            />
          ) : (
            <FitList
              items={today}
              densities={narrow ? NARROW : DENSITIES}
              keyOf={(habit) => habit.id}
              label={t.name}
              className="-mx-2"
              row={(habit, density) => (
                <HabitRow
                  habit={habit}
                  day={day}
                  density={density}
                  narrow={narrow}
                  t={t}
                  records={records}
                  onEdit={() => setEditing({ item: habit })}
                />
              )}
            />
          )}
        </div>
      </ModuleCard>

      <EditorDialog
        open={editing !== null}
        formKey={item?.id ?? "new"}
        title={item ? t.editor.editTitle : t.editor.newTitle}
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form): HabitOperation => {
          const fields = readForm(form);
          return item
            ? { op: "habits.update", id: item.id, ...changesTo(item, fields) }
            : { op: "habits.add", ...fields };
        }}
        onDelete={item ? (): HabitOperation => ({ op: "habits.remove", id: item.id }) : undefined}
      >
        <Field label={dict.editor.title}>
          <input
            name="title"
            required
            maxLength={HABIT_LIMITS.title}
            defaultValue={item?.title}
            onChange={(event) =>
              event.currentTarget.setCustomValidity(
                taken(event.currentTarget.value) ? t.editor.duplicate : "",
              )
            }
            className={fieldClass}
          />
        </Field>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label={t.editor.target} hint={dict.editor.optional}>
            <input
              name="target"
              type="number"
              inputMode="numeric"
              min={1}
              max={HABIT_LIMITS.target}
              step={1}
              defaultValue={item?.target}
              placeholder="1"
              className={fieldClass}
            />
          </Field>
          <Field label={t.editor.unit} hint={dict.editor.optional}>
            <input
              name="unit"
              maxLength={HABIT_LIMITS.unit}
              defaultValue={item?.unit}
              placeholder={t.editor.unitExample}
              className={fieldClass}
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="type-label mb-1.5 text-ink-muted">{t.editor.days}</legend>
          <div className="grid grid-cols-7 gap-1">
            {DAY_KEYS.map((key) => (
              <label
                key={key}
                className="relative flex h-11 cursor-pointer items-center justify-center rounded-[10px] border border-line text-[0.8125rem] font-bold text-ink-muted has-checked:border-tone has-checked:bg-tone has-checked:text-bg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
              >
                <input
                  type="checkbox"
                  name="days"
                  value={key}
                  defaultChecked={item ? appliesOn(item, key) : true}
                  className="sr-only"
                />
                {t.days[key]}
              </label>
            ))}
          </div>
        </fieldset>
      </EditorDialog>
    </>
  );
}

/** Log a habit on a day: what a tap on it does, and what it says it does. */
function useLog(habit: Habit, day: DayKey, records: ModuleRecords, t: HabitsMessages) {
  const { dict } = useLocale();
  const amount = amountOn(records, habit, day);
  const counted = targetOf(habit) > 1;
  const done = isDone(habit, amount);
  const log = (change: { value?: number; add?: number }) => {
    const next = nextAmount(habit, amount, change);
    if (next === amount) return;
    if (!done && isDone(habit, next)) buzz("done");
    records.set(day, habit.id, recordOf(next));
  };
  const action = counted
    ? t.addOne(habit.title, progressOf(habit, amount))
    : done
      ? dict.app.markUndone(habit.title)
      : dict.app.markDone(habit.title);
  return {
    amount,
    counted,
    done,
    action,
    tap: () => log(counted ? { add: 1 } : { value: done ? 0 : 1 }),
    takeOne: () => log({ add: -1 }),
  };
}

function HabitRow({
  habit,
  day,
  density,
  narrow,
  t,
  records,
  onEdit,
}: {
  habit: Habit;
  day: DayKey;
  density: Density;
  /** No room beside the row for its buttons. */
  narrow: boolean;
  t: HabitsMessages;
  records: ModuleRecords;
  onEdit: () => void;
}) {
  const { dict } = useLocale();
  const { amount, counted, done, action, tap, takeOne } = useLog(habit, day, records, t);
  const due = DAY_KEYS.filter((key) => appliesOn(habit, key));
  const kept = due.filter((key) => isDone(habit, amountOn(records, habit, key))).length;
  const label = `${action}. ${t.thisWeek(kept, due.length)}`;

  if (density === "dense")
    return (
      <button
        type="button"
        role={counted ? undefined : "checkbox"}
        aria-checked={counted ? undefined : done}
        aria-label={label}
        onClick={tap}
        className="flex h-full w-full items-center justify-between gap-3 rounded-[10px] px-2 text-left transition-colors hover:bg-surface-raised"
      >
        <span className={`truncate text-[0.9375rem] font-semibold ${done ? "text-ink-muted" : ""}`}>
          {habit.title}
        </span>
        <Amount habit={habit} amount={amount} t={t} short />
      </button>
    );

  if (density === "roomy")
    return (
      <div className="flex h-full flex-col justify-center gap-2.5 rounded-[10px] px-2 transition-colors hover:bg-surface-raised">
        <div className="flex items-center gap-1">
          <button
            type="button"
            role={counted ? undefined : "checkbox"}
            aria-checked={counted ? undefined : done}
            aria-label={label}
            onClick={tap}
            className="flex min-w-0 flex-1 flex-col gap-2 text-left"
          >
            <span className="flex min-h-6 items-center justify-between gap-3">
              <span className={`type-body truncate font-semibold ${done ? "text-ink-muted" : ""}`}>
                {habit.title}
              </span>
              <Amount habit={habit} amount={amount} t={t} short />
            </span>
            <Bar habit={habit} amount={amount} className="h-2" />
          </button>
          {!narrow && counted && amount > 0 ? (
            <button
              type="button"
              onClick={takeOne}
              aria-label={t.removeOne(habit.title)}
              className="-my-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
            >
              <Minus size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          {narrow ? null : (
            <button
              type="button"
              onClick={onEdit}
              aria-label={dict.app.editItem(habit.title)}
              className="-my-2 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
            >
              <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
        <WeekDays habit={habit} records={records} current={day} t={t} labels={!narrow} />
      </div>
    );

  const rich = density === "rich";
  return (
    <div className="flex h-full items-center gap-1 rounded-[10px] px-2 transition-colors hover:bg-surface-raised">
      <button
        type="button"
        role={counted ? undefined : "checkbox"}
        aria-checked={counted ? undefined : done}
        aria-label={label}
        onClick={tap}
        className="flex min-w-0 flex-1 flex-col gap-2 py-1.5 text-left"
      >
        <span className="flex min-h-6 items-center justify-between gap-3">
          <span className={`type-body truncate font-semibold ${done ? "text-ink-muted" : ""}`}>
            {habit.title}
          </span>
          <Amount habit={habit} amount={amount} t={t} short={!rich} />
        </span>
        <span className="flex items-center gap-3">
          <Bar habit={habit} amount={amount} className="h-2 flex-1" />
          {rich ? <WeekBars habit={habit} records={records} current={day} /> : null}
        </span>
      </button>
      {rich ? (
        <span className="flex items-center">
          {/* The place of "minus one" is kept on every row, so the bars line up down the card. */}
          {counted ? (
            <button
              type="button"
              onClick={takeOne}
              aria-label={t.removeOne(habit.title)}
              className={`flex size-11 items-center justify-center rounded-full text-ink-muted hover:text-ink ${
                amount > 0 ? "" : "invisible"
              }`}
            >
              <Minus size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            <span className="size-11" aria-hidden="true" />
          )}
          <button
            type="button"
            onClick={onEdit}
            aria-label={dict.app.editItem(habit.title)}
            className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:text-ink"
          >
            <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </span>
      ) : narrow ? null : (
        <button
          type="button"
          onClick={onEdit}
          aria-label={dict.app.editItem(habit.title)}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
        >
          <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** A habit's week, day by day: each day's name over a ring as full as that day was. */
function WeekDays({
  habit,
  records,
  current,
  t,
  labels,
}: {
  habit: Habit;
  records: ModuleRecords;
  current: DayKey;
  t: HabitsMessages;
  /** The days' names over the rings, where there is room for them. */
  labels: boolean;
}) {
  return (
    <span aria-hidden="true" className="grid grid-cols-7 gap-1">
      {DAY_KEYS.map((key) => (
        <span
          key={key}
          className={`flex flex-col items-center gap-1 rounded-[8px] py-0.5 ${
            key === current ? "bg-tone/10" : ""
          }`}
        >
          {labels ? (
            <span
              className={`type-label text-[0.625rem] ${key === current ? "text-tone" : "text-ink-muted"}`}
            >
              {t.days[key]}
            </span>
          ) : null}
          <DayMark
            habit={habit}
            amount={amountOn(records, habit, key)}
            due={appliesOn(habit, key)}
          />
        </span>
      ))}
    </span>
  );
}

/**
 * The week as a table, for a wide card: a row per habit and a column per day, each as full as
 * that day was, the day on screen marked. A row logs the day on screen, like a row of the list;
 * the days before and after are there to be read.
 */
function WeekBoard({
  habits: list,
  day,
  t,
  records,
  onEdit,
}: {
  habits: Habit[];
  day: DayKey;
  t: HabitsMessages;
  records: ModuleRecords;
  onEdit: (habit: Habit) => void;
}) {
  // The names as wide as they need, up to a point; the days beside them; today's amount and the
  // buttons at the far end, so a wide card does not leave the eye a gap to cross.
  const columns =
    "minmax(7rem, 18rem) repeat(7, minmax(2.25rem, 3rem)) minmax(0, 1fr) 6rem 3rem 5.5rem";
  return (
    <div className="-mx-2 flex flex-col">
      <div
        aria-hidden="true"
        className="grid shrink-0 items-end px-2"
        style={{ gridTemplateColumns: columns, height: BOARD_HEAD }}
      >
        <span />
        {DAY_KEYS.map((key) => (
          <span
            key={key}
            className={`type-label flex h-full items-center justify-center rounded-t-[8px] ${
              key === day ? "bg-tone/10 text-tone" : "text-ink-muted"
            }`}
          >
            {t.days[key]}
          </span>
        ))}
        <span />
      </div>
      <ul aria-label={t.name} className="flex flex-col">
        {list.map((habit, index) => (
          <BoardRow
            key={habit.id}
            habit={habit}
            day={day}
            t={t}
            records={records}
            columns={columns}
            last={index === list.length - 1}
            onEdit={() => onEdit(habit)}
          />
        ))}
      </ul>
    </div>
  );
}

function BoardRow({
  habit,
  day,
  t,
  records,
  columns,
  last,
  onEdit,
}: {
  habit: Habit;
  day: DayKey;
  t: HabitsMessages;
  records: ModuleRecords;
  columns: string;
  last: boolean;
  onEdit: () => void;
}) {
  const { dict } = useLocale();
  const { amount, counted, done, action, tap, takeOne } = useLog(habit, day, records, t);
  const due = DAY_KEYS.filter((key) => appliesOn(habit, key));
  const kept = due.filter((key) => isDone(habit, amountOn(records, habit, key))).length;
  return (
    <li
      className="grid items-center rounded-[10px] px-2 transition-colors hover:bg-surface-raised"
      style={{ gridTemplateColumns: columns, height: BOARD_ROW }}
    >
      <button
        type="button"
        role={counted ? undefined : "checkbox"}
        aria-checked={counted ? undefined : done}
        aria-label={`${action}. ${t.thisWeek(kept, due.length)}`}
        onClick={tap}
        className={`h-full min-w-0 truncate pr-3 text-left type-body font-semibold ${done ? "text-ink-muted" : ""}`}
      >
        {habit.title}
      </button>
      {DAY_KEYS.map((key) => (
        <span
          key={key}
          aria-hidden="true"
          className={`flex h-full items-center justify-center ${
            key === day ? `bg-tone/10 ${last ? "rounded-b-[8px]" : ""}` : ""
          }`}
        >
          <DayMark
            habit={habit}
            amount={amountOn(records, habit, key)}
            due={appliesOn(habit, key)}
          />
        </span>
      ))}
      <span />
      <span className="flex min-w-0 justify-end pl-2">
        <Amount habit={habit} amount={amount} t={t} short />
      </span>
      <span className="type-numeric text-right text-[0.75rem] text-ink-muted" aria-hidden="true">
        {kept}/{due.length}
      </span>
      <span className="flex items-center justify-end">
        {counted && amount > 0 ? (
          <button
            type="button"
            onClick={takeOne}
            aria-label={t.removeOne(habit.title)}
            className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:text-ink"
          >
            <Minus size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onEdit}
          aria-label={dict.app.editItem(habit.title)}
          className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:text-ink"
        >
          <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </span>
    </li>
  );
}

/**
 * A habit on one day of the table: a ring as full as it was, filled with a tick when done, and a
 * dash on a day it does not apply to.
 */
function DayMark({ habit, amount, due }: { habit: Habit; amount: number; due: boolean }) {
  if (!due) return <span className="h-0.5 w-2.5 rounded-full bg-tone/25" />;
  const fill = fillOf(habit, amount);
  if (fill >= 1)
    return (
      <span className="flex size-[1.125rem] items-center justify-center rounded-full bg-tone text-bg">
        <Check size={11} strokeWidth={3.5} />
      </span>
    );
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 18 18" className="size-[1.125rem] -rotate-90">
      <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2" className="stroke-tone/25" />
      {fill > 0 ? (
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${c * fill} ${c}`}
          className="stroke-tone"
        />
      ) : null}
    </svg>
  );
}

/** "3/8 vasos" for a counted habit; a tick for a habit done once a day. */
function Amount({
  habit,
  amount,
  t,
  short = false,
}: {
  habit: Habit;
  amount: number;
  t: HabitsMessages;
  /** "3/8" without its unit, where room is short. */
  short?: boolean;
}) {
  const done = isDone(habit, amount);
  const justDone = useJustDone(done);
  if (targetOf(habit) > 1)
    return (
      <span
        key={justDone ? "done" : "count"}
        className={`type-numeric max-w-[60%] shrink-0 truncate ${done ? "text-tone" : "text-ink-muted"} ${
          justDone ? "pw-pop" : ""
        }`}
      >
        {short ? `${amount}/${targetOf(habit)}` : progressOf(habit, amount)}
      </span>
    );
  return (
    <span
      role="img"
      aria-label={done ? t.done : t.notDone}
      className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
        done ? "border-tone bg-tone text-bg" : "border-tone/60"
      }`}
    >
      {done ? (
        <Check
          size={14}
          strokeWidth={3}
          aria-hidden="true"
          className={justDone ? "pw-pop" : undefined}
        />
      ) : null}
    </span>
  );
}

/** A bar as full as a habit is on a day. */
function Bar({ habit, amount, className }: { habit: Habit; amount: number; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative block overflow-hidden rounded-full bg-tone/15 ${className}`}
    >
      <span
        className="pw-fill absolute inset-y-0 left-0 rounded-full bg-tone"
        style={{ width: `${fillOf(habit, amount) * 100}%` }}
      />
    </span>
  );
}

/**
 * The visible week in miniature: one bar per weekday, as full as that day was. The day on screen
 * is the wide one; a day the habit does not apply to is a stub, so the difference does not hang
 * on a shade.
 */
function WeekBars({
  habit,
  records,
  current,
  className = "",
}: {
  habit: Habit;
  records: ModuleRecords;
  current: DayKey;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-end gap-[3px] ${className}`}>
      {DAY_KEYS.map((day) => {
        const fill = fillOf(habit, amountOn(records, habit, day));
        return (
          <span
            key={day}
            className={`pw-bar relative block overflow-hidden rounded-full bg-tone/15 ${
              day === current ? "w-2.5" : "w-1.5"
            } ${appliesOn(habit, day) ? "h-4" : "h-1.5"}`}
          >
            <span
              className="pw-bar absolute inset-x-0 bottom-0 bg-tone"
              // A little done still has to show in a bar this small.
              style={{ height: `${(fill > 0 ? Math.max(fill, 0.2) : 0) * 100}%` }}
            />
          </span>
        );
      })}
    </span>
  );
}

function HabitsCell({ data, t, day, records }: ViewProps<Habits, HabitsMessages>) {
  const { dict } = useLocale();
  const today = habitsOn(data, day);
  const shown = today.slice(0, 4);
  const more = today.length - shown.length;
  return (
    <>
      <CellHeader title={t.name} extra={tally(records, today, day)} />
      <span className="flex flex-col gap-2">
        {shown.map((habit) => (
          <span key={habit.id} className="flex flex-col gap-1">
            <span className="truncate text-[0.875rem] leading-snug font-semibold">
              {habit.title}
            </span>
            <Bar habit={habit} amount={amountOn(records, habit, day)} className="h-1" />
          </span>
        ))}
      </span>
      {more > 0 ? (
        <span className="type-label mt-auto text-ink-muted">{dict.week.more(more)}</span>
      ) : null}
    </>
  );
}

function HabitsPeek({ data, t, day, records }: ViewProps<Habits, HabitsMessages>) {
  return (
    <ul className="flex flex-col gap-3">
      {habitsOn(data, day).map((habit) => {
        const amount = amountOn(records, habit, day);
        return (
          <li key={habit.id} className="flex flex-col gap-1.5">
            <span className="flex min-h-6 items-center justify-between gap-3">
              <span className="min-w-0 text-[0.9375rem] leading-snug font-semibold">
                {habit.title}
              </span>
              <Amount habit={habit} amount={amount} t={t} />
            </span>
            <Bar habit={habit} amount={amount} className="h-1.5" />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Habits at a glance: how many of the day's are done, as a ring; the lines are the habits, the
 * ones done ticked.
 */
function habitsGlance({ data, t, day, records }: CardProps<Habits, HabitsMessages>): Glance {
  const list = habitsOn(data, day);
  const done = list.filter((habit) => isDone(habit, amountOn(records, habit, day))).length;
  if (list.length === 0)
    return { value: "–", label: data.items.length === 0 ? t.name : t.noneToday, lines: [] };
  return {
    value: `${done}/${list.length}`,
    label: t.name,
    progress: done / list.length,
    done: done === list.length,
    lines: list.map((habit) => {
      const amount = amountOn(records, habit, day);
      if (isDone(habit, amount)) return `✓ ${habit.title}`;
      return targetOf(habit) > 1 ? `${habit.title} · ${amount}/${targetOf(habit)}` : habit.title;
    }),
  };
}

export const views: ModuleViews<Habits, HabitsMessages> = {
  Card: HabitsCard,
  glance: habitsGlance,
  WeekCell: HabitsCell,
  weekWeight: 3,
  Peek: HabitsPeek,
};

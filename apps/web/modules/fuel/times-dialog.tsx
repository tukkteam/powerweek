"use client";

import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import type { Operation } from "@tukkteam/modules";
import { X } from "lucide-react";
import { useState } from "react";
import { EditorDialog, fieldClass, type FormReader } from "@/components/app/editor-dialog";
import { useLocale } from "@/components/i18n/locale-provider";
import type { FuelMessages } from "./messages";
import { MEAL_SLOTS, type Fuel, type MealSlot } from "./module";

/** The time a meal has on all of these days; "" for none; null when it depends on the day. */
export function sharedTime(data: Fuel, slot: MealSlot, days: readonly DayKey[]): string | null {
  const times = new Set(days.map((day) => data.days[day].times?.[slot] ?? ""));
  return times.size > 1 ? null : ([...times][0] ?? "");
}

/** The operations that leave the chosen days as the form says, one per meal that changes. */
export function timeOperations(data: Fuel, form: Pick<FormReader, "text" | "all">): Operation[] {
  const chosen = form.all("days");
  const days = DAY_KEYS.filter((day) => chosen.includes(day));
  const cleared = form.all("clear");
  return MEAL_SLOTS.flatMap((slot): Operation[] => {
    const time = form.text(slot);
    const now = sharedTime(data, slot, days);
    // Left empty where it depends on the day, it stays as it is unless cleared on purpose.
    if (!time && now === null && !cleared.includes(slot)) return [];
    if (time === now) return [];
    return [
      {
        op: "fuel.times.set",
        slot,
        time: time || null,
        ...(days.length < DAY_KEYS.length ? { days } : {}),
      },
    ];
  });
}

/**
 * The module's settings: when each meal is eaten, for whoever wants to say so. Every day at once,
 * or only some: pick the days, then the times.
 */
export function TimesDialog({
  open,
  data,
  t,
  onClose,
  dispatch,
}: {
  open: boolean;
  data: Fuel;
  t: FuelMessages;
  onClose: () => void;
  dispatch: (operations: Operation[]) => Promise<boolean>;
}) {
  return (
    <EditorDialog
      open={open}
      formKey="times"
      title={t.times.title}
      onClose={onClose}
      dispatch={dispatch}
      onSubmit={(form) => timeOperations(data, form)}
    >
      <TimesFields data={data} t={t} />
    </EditorDialog>
  );
}

function TimesFields({ data, t }: { data: Fuel; t: FuelMessages }) {
  const { dict } = useLocale();
  const [days, setDays] = useState<readonly DayKey[]>(DAY_KEYS);
  /** What was typed, by meal; it stays while the days are changed. */
  const [typed, setTyped] = useState<Partial<Record<MealSlot, string>>>({});
  const every = days.length === DAY_KEYS.length;
  const toggle = (day: DayKey) =>
    setDays((was) => {
      // From the whole week, a day means only that day; the last one cannot be left out.
      if (was.length === DAY_KEYS.length) return [day];
      if (!was.includes(day)) return DAY_KEYS.filter((key) => key === day || was.includes(key));
      return was.length > 1 ? was.filter((key) => key !== day) : was;
    });
  const chip = (on: boolean) =>
    `flex h-11 items-center justify-center rounded-full border text-[0.8125rem] font-bold transition-colors ${
      on ? "border-tone bg-tone text-bg" : "border-line-strong text-ink-muted hover:text-ink"
    }`;
  return (
    <>
      <p className="type-caption text-ink-muted">{t.times.intro}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="type-label mb-2 text-ink-muted">{t.times.days}</legend>
        <button
          type="button"
          aria-pressed={every}
          onClick={() => setDays(DAY_KEYS)}
          className={chip(every)}
        >
          {t.times.all}
        </button>
        <div className="grid grid-cols-7 gap-1">
          {DAY_KEYS.map((day) => (
            <button
              key={day}
              type="button"
              aria-pressed={days.includes(day)}
              aria-label={dict.days.long[day]}
              onClick={() => toggle(day)}
              className={chip(!every && days.includes(day))}
            >
              {dict.days.short[day].slice(0, 2)}
            </button>
          ))}
        </div>
        {days.map((day) => (
          <input key={day} type="hidden" name="days" value={day} />
        ))}
      </fieldset>
      <div className="flex flex-col gap-3">
        {MEAL_SLOTS.map((slot) => {
          const shared = sharedTime(data, slot, days);
          const value = typed[slot] ?? shared ?? "";
          const cleared = typed[slot] === "";
          const groups = timesOf(data, slot);
          return (
            <div key={slot} className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_9.25rem_2.5rem] items-center gap-2">
                <label htmlFor={`time-${slot}`} className="truncate font-semibold">
                  {t.slots[slot]}
                </label>
                <input
                  id={`time-${slot}`}
                  name={slot}
                  type="time"
                  value={value}
                  onChange={(event) => setTyped((was) => ({ ...was, [slot]: event.target.value }))}
                  className={fieldClass}
                  style={{ paddingInline: 12 }}
                />
                {value || (shared === null && !cleared) ? (
                  <button
                    type="button"
                    onClick={() => setTyped((was) => ({ ...was, [slot]: "" }))}
                    aria-label={t.times.clear(t.slots[slot])}
                    className="flex size-10 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
                  >
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                ) : null}
                {cleared ? <input type="hidden" name="clear" value={slot} /> : null}
              </div>
              {groups.length > 0 ? (
                <p className="type-caption text-ink-muted">
                  {groups
                    .map(
                      ({ time, on }) =>
                        `${time} ${on.map((day) => dict.days.short[day].toLowerCase()).join(" ")}`,
                    )
                    .join(" · ")}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** A meal's times across the week, each with its days; none when every day has the same. */
function timesOf(data: Fuel, slot: MealSlot): { time: string; on: DayKey[] }[] {
  const groups = new Map<string, DayKey[]>();
  for (const day of DAY_KEYS) {
    const time = data.days[day].times?.[slot] ?? "";
    groups.set(time, [...(groups.get(time) ?? []), day]);
  }
  if (groups.size === 1) return [];
  return [...groups].filter(([time]) => time).map(([time, on]) => ({ time, on }));
}

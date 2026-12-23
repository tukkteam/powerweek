"use client";

import {
  DEFAULT_WINDOW,
  position,
  spanOf,
  spanProgress,
  toMinutes,
  type DayKey,
  type DayRelation,
  type SpanState,
  type TimelineSpan,
} from "@tukkteam/modules/week";
import { Check } from "lucide-react";
import { useState } from "react";
import { EditorDialog, Field, fieldClass } from "@/components/app/editor-dialog";
import { Ahead } from "@/components/app/ahead";
import { FitList } from "@/components/app/fit-list";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useRoom, useSpace } from "@/components/app/room";
import { useTapped } from "@/components/app/use-tapped";
import { useLocale } from "@/components/i18n/locale-provider";
import { formatDuration } from "@/lib/format";
import { fitRows, type Density as RoomDensity } from "@/lib/room";
import { buzz } from "@/lib/haptics";
import { useJustDone } from "@/lib/use-just-done";
import type { CardProps, Glance, ModuleRecords, ModuleViews, ViewProps } from "../host";
import type { AgendaMessages } from "./messages";
import { AGENDA_LIMITS, agenda, type Agenda, type AgendaItem } from "./module";

type Editing = { item?: AgendaItem } | null;

type Density = "rich" | "regular" | "dense";

/**
 * Three ways to draw an item, richest first (lib/room.ts): with its end, status and note; with its
 * status and bar; one line. The list takes the richest at which every item fits.
 */
const DENSITIES = [
  { name: "rich", row: 84, column: 240 },
  { name: "regular", row: 58, column: 230 },
  { name: "dense", row: 40, column: 160 },
] as const satisfies readonly RoomDensity<Density>[];

/**
 * In a narrow card (two columns of a phone) the time goes above the title instead of beside it,
 * and the rows are taller for it.
 */
const STACKED = [
  { name: "rich", row: 94, column: 140 },
  { name: "regular", row: 70, column: 140 },
  { name: "dense", row: 40, column: 120 },
] as const satisfies readonly RoomDensity<Density>[];

/** Narrower than this, in pixels, rows stack. */
const STACK_BELOW = 230;

/** Height of the day strip above the list, in pixels. */
const STRIP = 40;

/**
 * Agenda as progress bars: each timed item fills from its start to its end as the day goes by.
 * Untimed items stay tasks with a tick.
 */
function AgendaCard({
  data,
  t,
  day,
  relation,
  now,
  records,
  dispatch,
  focus,
}: CardProps<Agenda, AgendaMessages>) {
  const { dict } = useLocale();
  const room = useRoom();
  const [editing, setEditing] = useState<Editing>(null);
  const [measure, space] = useSpace<HTMLDivElement>();
  const items = data.days[day];
  // The day at a glance above the list, when every item still shows at its richest beneath it.
  const stacked = space.width > 0 && space.width < STACK_BELOW;
  const densities = stacked ? STACKED : DENSITIES;
  const below = fitRows(
    items.length,
    { width: space.width, height: space.height - STRIP },
    densities,
  );
  const strip = room.form === "full" && below.density === "rich" && below.more === 0;

  // A block tapped on the day's timeline opens its editor here.
  const tapped = useTapped(focus);
  if (tapped) {
    const item = items.find((candidate) => candidate.id === tapped);
    if (item) setEditing({ item });
  }

  return (
    <>
      <ModuleCard
        icon={agenda.icon}
        title={t.name}
        meta={items.length}
        addLabel={dict.app.addTo(t.name)}
        onAdd={() => setEditing({})}
      >
        {items.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <p className="type-body shrink-0 py-2 text-ink-muted">{t.empty}</p>
            <Ahead />
          </div>
        ) : (
          <div ref={measure} className="-mx-2 flex min-h-0 flex-1 flex-col">
            {strip ? <DayStrip items={items} relation={relation} now={now} /> : null}
            <FitList
              items={items}
              densities={densities}
              keyOf={(item) => item.id}
              label={t.name}
              gap={8}
              after={
                <div className="flex min-h-0 flex-1 flex-col px-2">
                  <Ahead />
                </div>
              }
              row={(item, density) => {
                const span = spanOf(item);
                return span ? (
                  <TimedRow
                    item={item}
                    span={span}
                    density={density}
                    stacked={stacked}
                    t={t}
                    relation={relation}
                    now={now}
                    onEdit={() => setEditing({ item })}
                  />
                ) : (
                  <TaskRow
                    item={item}
                    density={density}
                    stacked={stacked}
                    day={day}
                    t={t}
                    records={records}
                    onEdit={() => setEditing({ item })}
                  />
                );
              }}
            />
          </div>
        )}
      </ModuleCard>

      <EditorDialog
        open={editing !== null}
        formKey={editing?.item?.id ?? "new"}
        title={editing?.item ? t.editTitle : t.newTitle}
        onClose={() => setEditing(null)}
        dispatch={dispatch}
        onSubmit={(form) =>
          editing?.item
            ? {
                op: "agenda.update",
                id: editing.item.id,
                title: form.text("title"),
                time: form.orNull("time"),
                endTime: form.orNull("endTime"),
                note: form.orNull("note"),
              }
            : {
                op: "agenda.add",
                day,
                title: form.text("title"),
                time: form.orUndefined("time"),
                endTime: form.orUndefined("endTime"),
                note: form.orUndefined("note"),
              }
        }
        onDelete={editing?.item ? () => ({ op: "agenda.remove", id: editing.item!.id }) : undefined}
      >
        <Field label={dict.editor.title}>
          <input
            name="title"
            required
            maxLength={AGENDA_LIMITS.title}
            defaultValue={editing?.item?.title}
            className={fieldClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={dict.editor.time} hint={dict.editor.optional}>
            <input
              name="time"
              type="time"
              defaultValue={editing?.item?.time}
              className={fieldClass}
            />
          </Field>
          <Field label={dict.editor.endTime} hint={dict.editor.optional}>
            <input
              name="endTime"
              type="time"
              defaultValue={editing?.item?.endTime}
              className={fieldClass}
            />
          </Field>
        </div>
        <Field label={dict.editor.note} hint={dict.editor.optional}>
          <input
            name="note"
            maxLength={AGENDA_LIMITS.note}
            defaultValue={editing?.item?.note}
            className={fieldClass}
          />
        </Field>
      </EditorDialog>
    </>
  );
}

function TimedRow({
  item,
  span,
  density,
  stacked,
  t,
  relation,
  now,
  onEdit,
}: {
  item: AgendaItem;
  span: TimelineSpan;
  density: Density;
  /** The time above the title, for a narrow card. */
  stacked: boolean;
  t: AgendaMessages;
  relation: DayRelation;
  now: number | null;
  onEdit: () => void;
}) {
  const { dict } = useLocale();
  const { state, progress } = spanProgress(span, now, relation);
  const status =
    state === "live"
      ? t.live
      : state === "past"
        ? t.done
        : relation === "today" && now !== null
          ? t.startsIn(formatDuration(span.start - now))
          : null;
  const meta = [
    span.open ? null : formatDuration(span.end - span.start),
    state === "live" && now !== null ? t.left(formatDuration(span.end - now)) : null,
    item.note,
  ]
    .filter(Boolean)
    .join(" · ");

  if (density === "dense")
    return (
      <button
        type="button"
        onClick={onEdit}
        aria-label={dict.app.editItem(item.title)}
        className="flex h-full w-full items-center gap-2.5 rounded-[10px] px-2 text-left transition-colors hover:bg-surface-raised"
      >
        <span
          className={`type-numeric w-11 shrink-0 ${state === "live" ? "text-tone" : "text-ink-muted"}`}
        >
          {item.time}
        </span>
        <span
          className={`min-w-0 flex-1 truncate text-[0.9375rem] font-semibold ${state === "past" ? "text-ink-muted" : ""}`}
        >
          {item.title}
        </span>
        <StateMark state={state} />
      </button>
    );

  const bar = (
    <span
      aria-hidden="true"
      className={`relative block h-2 shrink-0 overflow-hidden rounded-full bg-tone/15 ${
        span.open ? "w-1/4 min-w-12" : ""
      }`}
    >
      <span
        className="pw-fill absolute inset-y-0 left-0 rounded-full bg-tone"
        style={{ width: `${progress * 100}%` }}
      />
    </span>
  );

  if (stacked)
    return (
      <button
        type="button"
        onClick={onEdit}
        aria-label={dict.app.editItem(item.title)}
        className="flex h-full w-full flex-col gap-1.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-surface-raised"
      >
        <span className="flex items-center justify-between gap-2">
          <span className={`type-numeric ${state === "live" ? "text-tone" : "text-ink-muted"}`}>
            {item.time}
            {item.endTime && density === "rich" ? `–${item.endTime}` : ""}
          </span>
          <StateMark state={state} />
        </span>
        <span
          className={`text-[0.9375rem] leading-snug font-semibold ${density === "rich" ? "line-clamp-2" : "truncate"} ${
            state === "past" ? "text-ink-muted" : ""
          }`}
        >
          {item.title}
        </span>
        {bar}
      </button>
    );

  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={dict.app.editItem(item.title)}
      className="grid h-full w-full grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-3 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-surface-raised"
    >
      <span className="flex flex-col gap-1 pt-[3px]">
        <span className={`type-numeric ${state === "live" ? "text-tone" : ""}`}>{item.time}</span>
        {item.endTime && density === "rich" ? (
          <span className="type-numeric text-ink-muted">{item.endTime}</span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-col gap-2">
        <span className="flex items-baseline justify-between gap-3 @max-[14rem]:flex-col @max-[14rem]:gap-1">
          <span
            className={`type-body max-w-full truncate font-semibold ${state === "past" ? "text-ink-muted" : ""}`}
          >
            {item.title}
          </span>
          {status ? (
            <span
              className={`type-label flex shrink-0 items-center gap-1 @max-[14rem]:hidden ${
                state === "live" ? "text-tone" : "text-ink-muted"
              }`}
            >
              {state === "live" ? (
                <span className="pw-live size-1.5 rounded-full bg-tone" aria-hidden="true" />
              ) : state === "past" ? (
                <Check size={12} strokeWidth={3} aria-hidden="true" />
              ) : null}
              {status}
            </span>
          ) : null}
        </span>
        {bar}
        {meta && density === "rich" ? (
          <span className="type-caption truncate text-ink-muted">{meta}</span>
        ) : null}
      </span>
    </button>
  );
}

/** Where an item stands, in a mark small enough for a one-line row. */
function StateMark({ state }: { state: SpanState }) {
  if (state === "live")
    return <span className="pw-live size-2 shrink-0 rounded-full bg-tone" aria-hidden="true" />;
  if (state === "past")
    return (
      <Check size={14} strokeWidth={3} className="shrink-0 text-ink-muted" aria-hidden="true" />
    );
  return null;
}

/**
 * The day from 06:00 to midnight at a glance, above the list when there is room: each timed item
 * as a stretch of the bar, and where the day is now.
 */
function DayStrip({
  items,
  relation,
  now,
}: {
  items: readonly AgendaItem[];
  relation: DayRelation;
  now: number | null;
}) {
  const marker = relation === "today" && now !== null ? position(now, DEFAULT_WINDOW) : null;
  return (
    <div aria-hidden="true" className="mb-2 px-2" style={{ height: STRIP - 8 }}>
      <div className="relative h-3 rounded-full bg-tone/10">
        {items.map((item) => {
          const bar = miniBar(item);
          return bar ? (
            <span
              key={item.id}
              className="absolute inset-y-0 rounded-full bg-tone/70"
              style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%` }}
            />
          ) : null;
        })}
        {marker !== null ? (
          <span
            className="absolute -inset-y-1 w-0.5 rounded-full bg-ink"
            style={{ left: `${marker * 100}%` }}
          />
        ) : null}
      </div>
      <div className="type-numeric mt-1 flex justify-between text-[0.625rem] text-ink-muted">
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </div>
  );
}

function TaskRow({
  item,
  density,
  stacked,
  day,
  t,
  records,
  onEdit,
}: {
  item: AgendaItem;
  density: Density;
  stacked: boolean;
  day: DayKey;
  t: AgendaMessages;
  records: ModuleRecords;
  onEdit: () => void;
}) {
  const { dict } = useLocale();
  const done = Boolean(records.get(day, item.id));
  const justDone = useJustDone(done);
  return (
    <div
      className={`grid h-full items-center gap-3 rounded-[10px] px-2 ${
        density === "dense" || stacked
          ? "grid-cols-[minmax(0,1fr)_auto]"
          : "grid-cols-[3.25rem_minmax(0,1fr)_auto]"
      }`}
    >
      {density === "dense" || stacked ? null : (
        <span className="type-label text-ink-muted">{t.untimed}</span>
      )}
      <button
        type="button"
        onClick={onEdit}
        aria-label={dict.app.editItem(item.title)}
        className="flex min-w-0 flex-col items-start text-left"
      >
        {stacked && density !== "dense" ? (
          <span className="type-label text-ink-muted">{t.untimed}</span>
        ) : null}
        <span
          className={`max-w-full truncate font-semibold ${density === "dense" ? "text-[0.9375rem]" : "type-body"} ${
            done ? "text-ink-muted line-through" : ""
          }`}
        >
          {item.title}
        </span>
        {item.note && density === "rich" ? (
          <span className="type-caption max-w-full truncate text-ink-muted">{item.note}</span>
        ) : null}
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? dict.app.markUndone(item.title) : dict.app.markDone(item.title)}
        onClick={() => {
          if (!done) buzz("done");
          records.set(day, item.id, done ? null : true);
        }}
        className="flex size-10 items-center justify-center"
      >
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 transition-colors ${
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
      </button>
    </div>
  );
}

/** Where an item sits on a fixed 06:00–24:00 day, for mini timelines. */
function miniBar(item: AgendaItem): { left: number; width: number } | null {
  if (!item.time) return null;
  const start = toMinutes(item.time);
  const endRaw = item.endTime ? toMinutes(item.endTime) : start + 30;
  const end = endRaw > start ? endRaw : DEFAULT_WINDOW.end;
  const left = position(start, DEFAULT_WINDOW);
  return { left, width: Math.max(0.015, position(end, DEFAULT_WINDOW) - left) };
}

function AgendaCell({ data, t, day }: ViewProps<Agenda, AgendaMessages>) {
  const { dict } = useLocale();
  const items = data.days[day];
  const shown = items.slice(0, 3);
  const more = items.length - shown.length;
  return (
    <>
      <CellHeader title={t.name} extra={items.length} />
      <span className="flex flex-col gap-2">
        {shown.map((item) => {
          const bar = miniBar(item);
          return (
            <span key={item.id} className="flex flex-col gap-1">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="type-numeric shrink-0 text-[0.75rem] text-ink-muted">
                  {item.time ?? "··"}
                </span>
                <span className="truncate text-[0.875rem] leading-snug font-semibold">
                  {item.title}
                </span>
              </span>
              {bar ? (
                <span className="relative block h-1 rounded-full bg-tone/15" aria-hidden="true">
                  <span
                    className="absolute inset-y-0 rounded-full bg-tone"
                    style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%` }}
                  />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>
      {more > 0 ? (
        <span className="type-label mt-auto text-ink-muted">{dict.week.more(more)}</span>
      ) : null}
    </>
  );
}

function AgendaPeek({ data, t, day }: ViewProps<Agenda, AgendaMessages>) {
  return (
    <ol className="flex flex-col gap-3">
      {data.days[day].map((item) => {
        const bar = miniBar(item);
        return (
          <li key={item.id} className="flex flex-col gap-1.5">
            <span className="flex items-baseline gap-3">
              <span className="type-numeric w-[5.75rem] shrink-0 text-ink-muted">
                {item.time
                  ? item.endTime
                    ? `${item.time}–${item.endTime}`
                    : item.time
                  : t.untimed}
              </span>
              <span className="min-w-0">
                <span className="block text-[0.9375rem] leading-snug font-semibold">
                  {item.title}
                </span>
                {item.note ? (
                  <span className="type-caption text-ink-muted">{item.note}</span>
                ) : null}
              </span>
            </span>
            {bar ? (
              <span className="relative block h-1.5 rounded-full bg-tone/15">
                <span
                  className="absolute inset-y-0 rounded-full bg-tone"
                  style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%` }}
                />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The agenda at a glance: what is on now or next, today, with how much of the day is behind;
 * on another day, how many things it holds. The lines are the items still to come.
 */
function agendaGlance({
  data,
  t,
  day,
  relation,
  now,
  records,
}: CardProps<Agenda, AgendaMessages>): Glance {
  const items = data.days[day];
  if (items.length === 0) return { value: "0", label: t.free };
  const line = (item: AgendaItem) => (item.time ? `${item.time} ${item.title}` : item.title);
  if (relation !== "today" || now === null)
    return {
      value: String(items.length),
      label: t.summary(items.length),
      lines: items.map(line),
      items: items.map(({ title, time }) => ({ text: title, time })),
    };
  const states = items.map((item) => {
    const span = spanOf(item);
    return span ? spanProgress(span, now, relation).state : null;
  });
  const behind = items.filter((item, i) =>
    states[i] ? states[i] === "past" : Boolean(records.get(day, item.id)),
  ).length;
  const focus =
    items.find((_, i) => states[i] === "live") ?? items.find((_, i) => states[i] === "upcoming");
  const ahead = items.filter((_, i) => states[i] !== "past");
  return {
    value: focus?.time ?? `${behind}/${items.length}`,
    label: focus ? focus.title : t.summary(items.length),
    progress: behind / items.length,
    done: behind === items.length,
    lines: ahead.filter((item) => item !== focus).map(line),
  };
}

export const views: ModuleViews<Agenda, AgendaMessages> = {
  Card: AgendaCard,
  glance: agendaGlance,
  WeekCell: AgendaCell,
  weekWeight: 4,
  Peek: AgendaPeek,
};

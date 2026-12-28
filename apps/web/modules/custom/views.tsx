"use client";

import { DAY_KEYS } from "@tukkteam/modules/week";
import {
  Check,
  ChevronRight,
  ListFilter,
  Pencil,
  Plus,
  ListChecks,
  NotebookPen,
  LockKeyhole,
} from "lucide-react";
import { useState } from "react";
import { FitList } from "@/components/app/fit-list";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useFullView } from "@/components/app/module-sheet";
import { useRoom } from "@/components/app/room";
import { useTapped } from "@/components/app/use-tapped";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import { useJustDone } from "@/lib/use-just-done";
import type { CardProps, ModuleViews, ViewProps } from "../host";
import { MAX_ITEMS, type Item, type State } from "./definition";
import { ItemEditor, LogEditor, MetricEditor } from "./editors";
import type { Messages } from "./messages";
import { complete, measure, next, recordDay, type Measured, type Value } from "./program";

type Props = ViewProps<State, Messages>;
type Editor =
  | { type: "edit"; item?: Item; when?: string }
  | { type: "log"; row: Measured }
  | { type: "metric" };
const densities = [
  { name: "rich", row: 76, column: 255 },
  { name: "regular", row: 56, column: 184 },
  { name: "dense", row: 44, column: 128 },
] as const;
const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-tone/10 hover:text-tone";
const summary = ({ data, day, t, records }: Props) => measure(data, day, t.feed(), records.get);
const amount = (r: Measured) =>
  r.kind === "counter"
    ? String(r.value ?? 0) + (r.target ? "/" + r.target : "")
    : r.amount !== undefined
      ? String(r.amount)
      : "";
const quantity = (r: Measured) => [amount(r), r.unit].filter(Boolean).join(" ");
const line = (r: Measured) =>
  [r.title, quantity(r), typeof r.value === "string" ? r.value : ""].filter(Boolean).join(" · ");

function ItemRow({
  row: r,
  t,
  rich,
  small,
  edit,
  save,
}: {
  row: Measured;
  t: Messages;
  rich: boolean;
  small: boolean;
  edit: (editor: Editor) => void;
  save: (value: Value) => void;
}) {
  const { dict } = useLocale();
  const justDone = useJustDone(r.done);
  const check = r.kind === "check";
  const counter = r.kind === "counter";
  const log = () => edit({ type: "log", row: r });
  const settings = () => edit({ type: "edit", item: r.parts[0] });
  const derived = r.total !== undefined;
  const info = [
    r.time,
    r.from?.order ? t.recency(r.age) : "",
    r.priority ? "★ " + r.priority : "",
    r.group,
    t.origin(r.from?.module),
    r.suggested ? t.suggested : "",
    ...new Set(r.matches),
    r.detail,
  ]
    .filter(Boolean)
    .join(" · ");
  const value = typeof r.value === "string" ? r.value : quantity(r);
  const more = counter ? next(r, r.value, { add: 1 }) : undefined;
  const inline =
    small &&
    value &&
    [value, r.from?.order && r.priority && "★ " + r.priority].filter(Boolean).join(" · ");
  return (
    <div className="flex h-full min-h-11 items-center gap-1">
      {check && (
        <button
          type="button"
          className={iconButton + " -mx-1.5"}
          aria-label={r.title}
          aria-pressed={r.done}
          onClick={() => save(r.done ? null : true)}
        >
          <span
            className={
              "flex size-6 items-center justify-center rounded-full border-2 " +
              (r.done ? "border-tone bg-tone text-bg" : "border-line-strong")
            }
          >
            {r.done && <Check size={16} strokeWidth={3} className={justDone ? "pw-pop" : ""} />}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={check || derived ? settings : log}
        aria-label={check || derived ? dict.app.editItem(r.title) : t.record + " · " + r.title}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl text-left hover:bg-tone/[0.06]"
      >
        {rich &&
          !check &&
          !counter &&
          (r.kind === "note" ? (
            <NotebookPen aria-hidden size={16} className="shrink-0 text-tone" />
          ) : (
            <ListChecks aria-hidden size={16} className="shrink-0 text-tone" />
          ))}
        <span className="min-w-0 flex-1">
          <span
            className={
              "block truncate font-semibold " +
              (r.done && check ? "text-ink-muted line-through" : "text-ink")
            }
          >
            {r.title}
          </span>
          {inline || (rich && info) || r.suggested || r.group || r.time || r.from || r.priority ? (
            <span className="type-caption block truncate text-ink-muted">{inline || info}</span>
          ) : null}
          {counter && r.target && rich ? (
            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-tone/15">
              <span
                className="block h-full rounded-full bg-tone"
                style={{ width: Math.min(100, (Number(r.value) * 100) / r.target) + "%" }}
              />
            </span>
          ) : null}
        </span>
        {!small && value && (
          <span
            className={
              "max-w-[45%] truncate text-sm font-bold text-tone tabular-nums " +
              (justDone ? "pw-pop" : "")
            }
          >
            {value}
          </span>
        )}
        {!check && !counter && !value && (
          <ChevronRight size={16} className="text-ink-muted" aria-hidden />
        )}
      </button>
      {counter && !derived && (
        <button
          type="button"
          disabled={more === undefined}
          onClick={() => {
            if (more !== undefined) save(more);
          }}
          aria-label={"+1 · " + r.title}
          className={iconButton + " bg-tone/10 text-tone"}
        >
          <Plus size={18} />
        </button>
      )}
      {!check && !derived && rich && (
        <button
          type="button"
          className={iconButton}
          onClick={settings}
          aria-label={dict.app.editItem(r.title)}
        >
          <Pencil size={16} />
        </button>
      )}
    </div>
  );
}

/** Give a standalone counter room to show its week as well as today's value. */
function Tracker({
  props,
  row,
  open,
  save,
}: {
  props: CardProps<State, Messages>;
  row: Measured;
  open: () => void;
  save: (v: Value) => void;
}) {
  const room = useRoom();
  const { dict } = useLocale();
  const justDone = useJustDone(row.done);
  const more = next(row, row.value, { add: 1 });
  const bars = DAY_KEYS.map((day) => ({ day, value: props.records.get(day, row.key) }));
  const top = Math.max(
    1,
    row.target ?? 0,
    ...bars.map((b) => (typeof b.value === "number" ? b.value : 0)),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-3">
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 flex-col text-left"
          aria-label={props.t.record + " · " + row.title}
          onClick={open}
        >
          <span className="type-caption max-w-full truncate text-ink-muted">{row.title}</span>
          <span
            className={
              "type-numeric max-w-full truncate font-bold text-tone " +
              (room.narrow ? "text-2xl" : "text-4xl") +
              (justDone ? " pw-pop" : "")
            }
          >
            {row.value ?? 0}
            {row.target && <span className="text-base text-ink-muted">/{row.target}</span>}
          </span>
          {row.unit && row.unit !== row.title && (
            <span className="type-caption max-w-full truncate text-ink-muted">{row.unit}</span>
          )}
        </button>
        <button
          type="button"
          className={iconButton + " bg-tone/10 text-tone"}
          aria-label={"+1 · " + row.title}
          disabled={more === undefined}
          onClick={() => {
            if (more !== undefined) save(more);
          }}
        >
          <Plus size={22} />
        </button>
      </div>
      {row.target && (
        <span className="block h-1.5 shrink-0 overflow-hidden rounded-full bg-tone/15">
          <span
            className="block h-full rounded-full bg-tone"
            style={{ width: Math.min(100, (Number(row.value) * 100) / row.target) + "%" }}
          />
        </span>
      )}
      {props.data.period === "day" && room.height >= 280 && (
        <div className="grid min-h-0 max-h-36 flex-1 grid-cols-7 gap-1">
          {bars.map(({ day, value }) => {
            const count = typeof value === "number" ? value : 0;
            return (
              <span
                key={day}
                aria-label={dict.days.long[day] + " · " + count}
                className={
                  "flex min-w-0 flex-col items-center gap-1 " +
                  (props.day === day ? "text-tone" : "text-ink-muted")
                }
              >
                <span className="flex w-2 flex-1 items-end overflow-hidden rounded-full bg-tone/10">
                  <span
                    className="w-full rounded-full bg-tone"
                    style={{ height: (count * 100) / top + "%" }}
                  />
                </span>
                <span className="text-xs font-medium">{dict.days.short[day]?.[0]}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Card(props: CardProps<State, Messages>) {
  const { data, day, t, records, dispatch, focus } = props;
  const { dict } = useLocale();
  const { rows, broken, overflow, missing, pending, score, progress, unit, locked } =
    summary(props);
  const [editor, set] = useState<Editor | null>(null);
  const room = useRoom();
  const full = useFullView();
  const tapped = useTapped(focus);
  if (tapped) {
    const row = rows.find((r) => r.id === tapped);
    if (row)
      set(
        row.kind === "check" || row.total !== undefined
          ? { type: "edit", item: row.parts[0] }
          : { type: "log", row },
      );
  }
  const close = () => set(null);
  const save = (row: Measured, value: Value) => {
    if (!row.done && complete(row, value)) buzz("done");
    records.set(recordDay(data, day), row.key, value);
  };
  const canAdd = data.items.length < MAX_ITEMS;
  const expanded = !room.bounded;
  const tracker =
    room.bounded &&
    room.height >= 200 &&
    data.items.length === 1 &&
    !data.metric &&
    !data.source &&
    !data.items[0]?.from &&
    rows[0]?.kind === "counter"
      ? rows[0]
      : undefined;
  const highlights = !tracker && (expanded || (room.height >= 230 && room.width >= 230));
  const status = [
    data.source ? t[data.source] : "",
    ...new Set(data.items.map((i) => t.origin(i.from?.module)).filter(Boolean)),
    data.period === "week" ? t.week : "",
    data.metric ? t[data.metric.op] : "",
    locked ? t.waiting + " · " + locked : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const render = (r: Measured, density: string) => (
    <ItemRow
      row={r}
      t={t}
      edit={set}
      save={(v) => save(r, v)}
      rich={density === "rich"}
      small={density === "dense" || (expanded && room.width < 340)}
    />
  );
  return (
    <>
      <ModuleCard
        title={t.name}
        meta={!tracker && !highlights && room.width >= 230 && score.length < 10 ? score : undefined}
        addLabel={canAdd ? dict.app.addTo(t.name) : undefined}
        onAdd={() => set({ type: "edit" })}
        settingsLabel={t.total}
        onSettings={() => set({ type: "metric" })}
      >
        {highlights && (
          <div className="mb-2 flex shrink-0 items-center gap-3">
            <span className="type-numeric max-w-[70%] truncate text-lg text-tone">
              {score} {unit}
            </span>
            <span className="min-w-0 flex-1">
              {status && (
                <span className="type-caption block truncate text-ink-muted">{status}</span>
              )}
              {progress !== undefined && (
                <span className="my-1 block h-1.5 overflow-hidden rounded-full bg-tone/15">
                  <span
                    className="block h-full rounded-full bg-tone"
                    style={{ width: progress * 100 + "%" }}
                  />
                </span>
              )}
            </span>
          </div>
        )}
        {expanded && data.period === "week" && (
          <p className="type-caption text-ink-muted">{t.weekHint}</p>
        )}
        {(broken || overflow) && (
          <p role="status" className="type-caption mb-2 text-ink-muted">
            {broken ? t.broken : t.overflow}
          </p>
        )}
        {(missing.length > 0 || pending > 0) && (highlights || !rows.length) && (
          <div className="type-caption mb-1 text-ink-muted">
            {pending > 0 && (
              <p className="truncate">
                {t.pending} · {pending}
              </p>
            )}
            {missing.length > 0 &&
              (expanded ? (
                <div className="flex flex-col">
                  {missing.map((name) => (
                    <button
                      type="button"
                      key={name}
                      className="flex min-h-11 items-center gap-2 text-left text-tone"
                      disabled={!canAdd}
                      onClick={() => set({ type: "edit", when: name })}
                    >
                      <Plus size={16} />
                      {t.link} · {name}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={full.open}
                  className="block w-full truncate text-left text-tone"
                >
                  {t.unmapped} · {missing.join(", ")}
                </button>
              ))}
          </div>
        )}
        {data.source === "meals" && rows.some((r) => r.suggested) && expanded && (
          <p className="type-caption my-2 text-ink-muted">{t.review}</p>
        )}
        {tracker ? (
          <Tracker
            props={props}
            row={tracker}
            open={() => set({ type: "log", row: tracker })}
            save={(v) => save(tracker, v)}
          />
        ) : expanded ? (
          <>
            <ol className="divide-y divide-line">
              {rows.map((r) => (
                <li className="min-h-16 py-2" key={r.key}>
                  {render(r, "rich")}
                  {r.parts.length > 1 && (
                    <div className="flex flex-wrap">
                      {r.parts.map((part) => (
                        <button
                          key={part.id}
                          type="button"
                          className="type-caption min-h-11 px-2 text-tone"
                          onClick={() => set({ type: "edit", item: part })}
                        >
                          {part.when} · {part.amount} {part.unit}{" "}
                          <Pencil size={12} className="inline" />
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {!!locked && (
              <p className="type-caption flex items-center gap-2 text-ink-muted">
                <LockKeyhole size={15} />
                {t.waiting} · {locked}
              </p>
            )}
            <details className="mt-3 border-t border-line">
              <summary className="type-label flex min-h-11 cursor-pointer items-center gap-2 text-ink-muted">
                <ListFilter size={16} />
                {t.all} · {data.items.length}
              </summary>
              {data.items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
                  onClick={() => set({ type: "edit", item })}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {[
                      item.group,
                      item.title,
                      item.when,
                      t.origin(item.from?.module),
                      item.after && t.after + " " + item.after,
                      item.equals,
                      item.detail,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <Pencil size={15} className="shrink-0 text-ink-muted" />
                </button>
              ))}
            </details>
          </>
        ) : rows.length ? (
          <FitList
            items={rows}
            densities={densities}
            label={t.name}
            keyOf={(r) => r.key}
            row={render}
          />
        ) : (
          <p className="type-body text-ink-muted">
            {data.items.some((i) => i.from) ? t.linkedEmpty : t.empty}
          </p>
        )}
      </ModuleCard>
      {editor?.type === "edit" && (
        <ItemEditor
          data={data}
          t={t}
          dispatch={dispatch}
          item={editor.item}
          when={editor.when}
          close={close}
        />
      )}
      {editor?.type === "log" && (
        <LogEditor row={editor.row} t={t} close={close} save={(v) => save(editor.row, v)} />
      )}
      {editor?.type === "metric" && (
        <MetricEditor data={data} t={t} dispatch={dispatch} close={close} />
      )}
    </>
  );
}

function Details(props: Props) {
  return (
    <span className="flex flex-col gap-1">
      {summary(props).rows.map((r) => (
        <span className="break-words" key={r.key}>
          {r.done ? "✓ " : ""}
          {line(r)}
        </span>
      ))}
    </span>
  );
}
export const views: ModuleViews<State, Messages> = {
  Card,
  glance(props) {
    const { score, unit, rows, progress, done } = summary(props);
    return {
      value: score,
      label: unit ?? props.t.name,
      progress,
      done: !!rows.length && done === rows.length,
      lines: rows.map(line),
      items: rows.map((r) => ({ text: line(r), time: r.time })),
    };
  },
  WeekCell(props) {
    const { score, rows, unit } = summary(props);
    return (
      <>
        <CellHeader title={props.t.name} />
        <span className="type-numeric text-tone">
          {score} {unit}
        </span>
        {rows.slice(0, 3).map((r) => (
          <span key={r.key} className="block truncate">
            {r.done ? "✓ " : ""}
            {line(r)}
          </span>
        ))}
      </>
    );
  },
  Peek: Details,
};

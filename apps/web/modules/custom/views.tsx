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
import { useId, useState } from "react";
import { FitList } from "@/components/app/fit-list";
import { CellHeader, ModuleCard } from "@/components/app/module-card";
import { useFullView } from "@/components/app/module-sheet";
import { useRoom } from "@/components/app/room";
import { useTapped } from "@/components/app/use-tapped";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import { useJustDone } from "@/lib/use-just-done";
import type { CardProps, ModuleViews, ViewProps } from "../host";
import { belongsTo, canOwn, fieldName, MAX_ITEMS, type Item, type State } from "./definition";
import { ItemEditor, LogEditor, MetricEditor } from "./editors";
import { describeChange, formatChange, type Messages } from "./messages";
import { directionOf, progress } from "./measurement";
import { MeasurementMark } from "./measurement-mark";
import {
  complete,
  measure,
  next,
  recordDay,
  propertyValue,
  readingChange,
  type Measured,
  type Value,
} from "./program";

type Props = ViewProps<State, Messages>;
type Editor =
  | { type: "edit"; item?: Item; when?: string; owner?: string }
  | { type: "log"; row: Measured }
  | { type: "metric" };
const densities = [
  { name: "rich", row: 76, column: 255 },
  { name: "regular", row: 56, column: 184 },
  { name: "dense", row: 44, column: 128 },
] as const;
// Before folding extra fields into +N, try two field lines with less spacing.
const fieldDensities = [
  densities[0],
  { name: "double", row: 56, column: 128 },
  densities[1],
  densities[2],
] as const;
type DensityName = (typeof fieldDensities)[number]["name"];
const fieldLines = { rich: 3, double: 2, regular: 1, dense: 1 };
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
  [
    r.title,
    quantity(r),
    typeof r.value === "string" ? r.value : "",
    ...r.properties.map((p) => p.title + " " + propertyValue(p)),
  ]
    .filter(Boolean)
    .join(" · ");

function PropertyValue({
  field,
  t,
  edit,
  save,
  full,
  day,
  period,
}: {
  field: Measured;
  t: Messages;
  edit: (editor: Editor) => void;
  save: (v: Value) => void;
  full: boolean;
  day: Props["day"];
  period: State["period"];
}) {
  const { dict } = useLocale();
  const descriptionId = useId();
  const isCheck = field.kind === "check";
  const label = fieldName(field);
  const reading = propertyValue(field);
  const delta = readingChange(field, period, day, t.feed());
  const goal = progress(field, typeof field.value === "number" ? field.value : null);
  const goalText = field.goal
    ? [
        goal ? (goal.reached ? t.reached : t.pendingGoal) : t.target,
        directionOf(field) === "lower" ? "≤" : "≥",
        field.goal,
        field.unit,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const description = [reading, describeChange(t.lang, field, delta), goalText]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-w-0 items-center gap-1">
      <button
        type="button"
        title={field.title + " · " + description}
        className={
          "@container relative flex min-h-11 min-w-0 flex-1 items-center rounded-xl px-2.5 text-left ring-1 ring-tone/10 ring-inset hover:bg-tone/15 " +
          (field.value === null ? "bg-box-soft" : "bg-box")
        }
        aria-label={t.record + " · " + label}
        aria-describedby={descriptionId}
        aria-pressed={isCheck ? field.done : undefined}
        onClick={() =>
          isCheck ? save(field.done ? null : true) : edit({ type: "log", row: field })
        }
      >
        <span className="flex w-full min-w-0 items-center gap-2 @max-[10rem]:flex-col @max-[10rem]:gap-0">
          <span className="contents @max-[10rem]:flex @max-[10rem]:w-full @max-[10rem]:items-center @max-[10rem]:justify-center @max-[10rem]:gap-1">
            <span
              className={
                "min-w-0 max-w-full text-sm font-medium @max-[10rem]:text-xs " +
                (full ? "py-1 [overflow-wrap:anywhere]" : "truncate")
              }
            >
              {field.title}
            </span>
            {field.display && field.display !== "number" && (
              <MeasurementMark field={field} period={period} day={day} feed={t.feed()} />
            )}
          </span>
          <span className="contents @max-[10rem]:flex @max-[10rem]:w-full @max-[10rem]:items-center @max-[10rem]:justify-center @max-[10rem]:gap-1">
            {delta && delta.change !== 0 && (
              <span
                className={
                  "type-caption order-1 hidden max-w-[27%] shrink-0 truncate tabular-nums @[7rem]:block @[10rem]:hidden @[15rem]:block @max-[10rem]:max-w-[46%] " +
                  (delta.improved ? "rounded-md bg-tone/10 px-1 text-tone" : "text-ink-muted")
                }
              >
                {formatChange(t.lang, field, delta)}
              </span>
            )}
            <span className="order-3 ml-auto max-w-[50%] shrink-0 truncate font-bold text-tone tabular-nums @max-[10rem]:order-none @max-[10rem]:ml-0 @max-[10rem]:max-w-full @max-[10rem]:shrink @max-[10rem]:text-sm">
              {reading}
            </span>
          </span>
          {!isCheck && field.display !== "indicator" && field.display !== "trend" && (
            <ChevronRight
              className="order-4 shrink-0 text-ink-muted @max-[12rem]:hidden"
              size={14}
              aria-hidden
            />
          )}
        </span>
      </button>
      <span hidden id={descriptionId}>
        {description}
      </span>
      {full && (
        <button
          type="button"
          aria-label={dict.app.editItem(label)}
          className={iconButton}
          onClick={() => edit({ type: "edit", item: field.parts[0] })}
        >
          <Pencil size={16} />
        </button>
      )}
    </div>
  );
}

function ItemRow({
  row: r,
  t,
  rich,
  small,
  paired,
  edit,
  save,
}: {
  row: Measured;
  t: Messages;
  rich: boolean;
  small: boolean;
  paired: boolean;
  edit: (editor: Editor) => void;
  save: (value: Value) => void;
}) {
  const { dict } = useLocale();
  const captionId = useId();
  const justDone = useJustDone(r.done);
  const full = !useRoom().bounded;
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
  const caption =
    inline ||
    ((paired || rich || r.suggested || r.group || r.time || r.from || r.priority) && info);
  const captionStyle =
    full && paired
      ? "block [overflow-wrap:anywhere]"
      : paired && rich && !r.target
        ? "line-clamp-2 leading-4 text-balance [overflow-wrap:anywhere]"
        : "block truncate";
  const titleStyle = full
    ? "block [overflow-wrap:anywhere]"
    : !paired
      ? "block truncate"
      : "leading-5 [overflow-wrap:anywhere] " +
        (rich || !caption ? "line-clamp-2" : "line-clamp-1");
  return (
    <div className="flex h-full min-h-11 min-w-0 items-center gap-1">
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
              (r.done
                ? "border-tone bg-tone text-bg"
                : paired
                  ? "border-mark"
                  : "border-line-strong")
            }
          >
            {r.done && <Check size={16} strokeWidth={3} className={justDone ? "pw-pop" : ""} />}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={check || derived ? settings : log}
        title={paired && !full ? [r.title, info].filter(Boolean).join(" · ") : undefined}
        aria-label={check || derived ? dict.app.editItem(r.title) : t.record + " · " + r.title}
        aria-describedby={paired && caption ? captionId : undefined}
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
              titleStyle +
              " font-semibold " +
              (r.done && check ? "text-ink-muted line-through" : "text-ink")
            }
          >
            {r.title}
          </span>
          {caption ? (
            <span id={captionId} className={"type-caption text-ink-muted " + captionStyle}>
              {caption}
            </span>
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
  const roots = data.items.filter((i) => !i.propertyOf);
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
  const highlights =
    data.items.length > 0 && !tracker && (expanded || (room.height >= 230 && room.width >= 230));
  const status = [
    data.source ? t[data.source] : "",
    ...new Set(data.items.map((i) => t.origin(i.from?.module)).filter(Boolean)),
    data.period === "week" ? t.week : "",
    data.metric ? t[data.metric.op] : "",
    locked ? t.waiting + " · " + locked : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // Use one list for all the activities. Space on the right belongs to their fields,
  // even when a neighbouring activity has none. Measure the card, not the viewport.
  const maxFields = Math.max(0, ...rows.map((r) => r.properties.length));
  const paired = maxFields > 0;
  // Allow ~200px per cell plus the card margins. When height runs out, a
  // compact control can show its reading under its label in a narrower cell.
  const columns = room.width >= 900 && maxFields > 1 ? 2 : 1;
  const layout = (r: Measured, density: DensityName) => {
    const beside = room.width >= 464 || (density === "dense" && room.width >= 350);
    const capacity = expanded ? maxFields : columns * fieldLines[density];
    const shown = Math.min(r.properties.length, capacity);
    const extra = r.properties.length - shown;
    const lines = Math.ceil(shown / columns);
    return { beside, shown, extra, lines, reserveMore: maxFields > capacity && !extra };
  };
  const render = (r: Measured, density: DensityName) => {
    const row = (
      <ItemRow
        row={r}
        t={t}
        edit={set}
        save={(v) => save(r, v)}
        paired={paired}
        rich={density === "rich"}
        small={density === "dense" || (paired && room.narrow) || (expanded && room.width < 340)}
      />
    );
    if (!paired) return row;
    const { beside, shown, extra, reserveMore } = layout(r, density);
    return (
      <div
        className={
          beside
            ? "grid h-full grid-cols-2 items-center gap-4"
            : "flex h-full flex-col justify-center gap-1"
        }
      >
        <div className="min-w-0">{row}</div>
        {shown > 0 && (
          <div
            className={
              "flex min-w-0 items-center gap-1 " +
              (reserveMore ? "pr-12 " : "") +
              (!beside && r.kind === "check" && room.width >= 300 ? "pl-9" : "")
            }
          >
            <div
              className={
                "grid min-w-0 flex-1 gap-1 " + (columns === 2 ? "grid-cols-2" : "grid-cols-1")
              }
            >
              {r.properties.slice(0, shown).map((field) => (
                <PropertyValue
                  key={field.key}
                  field={field}
                  t={t}
                  edit={set}
                  save={(v) => save(field, v)}
                  full={expanded}
                  period={data.period}
                  day={day}
                />
              ))}
            </div>
            {extra > 0 && (
              <button
                type="button"
                className={iconButton}
                onClick={full.open}
                aria-label={t.properties + " · " + r.title}
              >
                +{extra}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };
  return (
    <>
      <ModuleCard
        title={t.name}
        meta={
          data.items.length > 0 && !tracker && !highlights && room.width >= 230 && score.length < 10
            ? score
            : undefined
        }
        addLabel={canAdd && data.items.length ? dict.app.addTo(t.name) : undefined}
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
        {!data.items.length ? (
          <button
            type="button"
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong px-2 text-sm font-bold text-tone hover:bg-tone/10"
            onClick={() => set({ type: "edit" })}
          >
            <Plus size={18} aria-hidden="true" />
            {t.startItem}
          </button>
        ) : tracker ? (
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
                {t.all} · {roots.length}
              </summary>
              {roots.map((item) => (
                <div className="border-t border-line py-1" key={item.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-semibold"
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
                  {data.items
                    .filter((field) => belongsTo(field, item))
                    .map((field) => (
                      <button
                        type="button"
                        key={field.id}
                        aria-label={t.editProperty + " · " + fieldName(field)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 pl-4 text-left text-sm"
                        onClick={() => set({ type: "edit", item: field })}
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {[
                            field.title,
                            field.capture ? t.optionsFor.capture[field.capture] : undefined,
                            field.unit,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <Pencil size={15} className="shrink-0 text-ink-muted" />
                      </button>
                    ))}
                  {canAdd && canOwn(item, data.items) && (
                    <button
                      type="button"
                      onClick={() => set({ type: "edit", owner: item.title })}
                      aria-label={t.addProperty + " · " + item.title}
                      className="flex min-h-11 items-center gap-2 pl-4 text-sm font-semibold text-tone"
                    >
                      <Plus size={16} aria-hidden />
                      {t.addProperty}
                    </button>
                  )}
                </div>
              ))}
            </details>
          </>
        ) : rows.length ? (
          <FitList
            items={rows}
            densities={maxFields > columns ? fieldDensities : densities}
            singleColumn={paired}
            className={paired ? "[&_ol]:divide-y [&_ol]:divide-line" : ""}
            heightOf={
              paired
                ? (r, d) => {
                    // A field line takes a 44px control and a 4px gap. Beside the
                    // activity the first line shares its height.
                    const { lines, beside } = layout(r, d.name);
                    return Math.max(52, d.row) + 48 * Math.max(0, lines - (beside ? 1 : 0));
                  }
                : undefined
            }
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
          owner={editor.owner}
          item={editor.item}
          when={editor.when}
          close={close}
        />
      )}
      {editor?.type === "log" && (
        <LogEditor
          today={props.today}
          day={day}
          period={data.period}
          row={editor.row}
          t={t}
          close={close}
          save={(v) => save(editor.row, v)}
        />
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

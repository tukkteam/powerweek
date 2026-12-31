"use client";

import { sameText, MAX_NAME, compact, type Operation } from "@tukkteam/modules";
import { DAY_KEYS, isDayKey, type DayKey } from "@tukkteam/modules/week";
import { useState } from "react";
import { EditorDialog, Field, fieldClass, type FormReader } from "@/components/app/editor-dialog";
import { useLocale } from "@/components/i18n/locale-provider";
import {
  belongsTo,
  canOwn,
  fieldName,
  MAX_VALUE,
  kinds,
  sources,
  metrics,
  type Item,
  type State,
} from "./definition";
import type { Port } from "./links";
import { copy, describeChange, type Messages } from "./messages";
import { MeasurementFields, measurementFrom } from "./measurement-fields";
import { directionOf, extreme, lowerBest, progress, round } from "./measurement";
import { series, readingChange, next, type Measured, type Value } from "./program";

type Dispatch = (ops: Operation[]) => Promise<boolean>;
const decimal = {
  type: "number",
  inputMode: "decimal",
  min: 0.001,
  step: 0.001,
  max: MAX_VALUE,
  className: fieldClass,
} as const;
const area = fieldClass + " min-h-24 py-3";
const number = (form: FormReader, name: string) =>
  form.text(name) ? Number(form.text(name)) : undefined;
const lines = (s: string) =>
  s
    .split("\n")
    .map((v) => v.trim())
    .filter(Boolean);

function itemFrom(form: FormReader) {
  const days = form.all("days").filter(isDayKey);
  return compact({
    kind: form.text("kind"),
    propertyOf: form.orUndefined("propertyOf"),
    ...measurementFrom(form),
    priority: number(form, "priority"),
    from: form.text("origin")
      ? compact({
          module: form.text("origin"),
          item: form.orUndefined("field"),
          mode: form.text("mode"),
          state: form.orUndefined("status"),
          group: form.orUndefined("sourceGroup"),
          equals: form.orUndefined("filterChoice"),
          min: number(form, "min"),
          order: form.text("practice") ? "practice" : undefined,
        })
      : undefined,
    title: form.text("title"),
    detail: form.orUndefined("detail"),
    days: days.length && days.length < 7 ? days : undefined,
    group: form.orUndefined("group"),
    time: form.orUndefined("time"),
    target: number(form, "target"),
    amount: number(form, "amount"),
    unit: form.orUndefined("unit"),
    options: form.text("options") ? lines(form.text("options")) : undefined,
    after: form.orUndefined("after"),
    equals: form.orUndefined("equals"),
    when: form.orUndefined("when"),
    suggested: form.text("suggested") ? true : undefined,
  });
}

function LinkFields({
  port,
  item,
  period,
  kind,
}: {
  port: Port;
  item?: Item;
  period: string;
  kind: string;
}) {
  const { lang } = useLocale();
  const t = copy[lang];
  const initial = item?.from?.module === port.id ? item.from : undefined;
  const [picked, pick] = useState(initial?.item ?? "");
  const fields = port.fields.filter((f) => (picked ? f.id === picked : !f.propertyOf));
  const counters = fields.some((f) => f.kind === "counter");
  const choices = [...new Set(fields.flatMap((f) => f.options ?? []))];
  const [mode, setMode] = useState<string>(initial ? (initial.mode ?? "gate") : "each");
  const sum = kind === "counter" && counters;
  const selectedMode = mode === "sum" && !sum ? "each" : mode;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-3">
      <input type="hidden" name="origin" value={port.id} />
      {!!port.fields.length && (
        <Field label={t.field}>
          <select
            className={fieldClass}
            name="field"
            value={picked}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">{t.anyItem}</option>
            {port.fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field
        label={t.mode}
        hint={selectedMode === "each" ? t.eachHint : selectedMode === "sum" ? t.sumHint : undefined}
      >
        <select
          className={fieldClass}
          name="mode"
          value={selectedMode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="each">{t.each}</option>
          <option value="gate">{t.gate}</option>
          {sum && <option value="sum">{t.sumMode}</option>}
        </select>
      </Field>
      <Field label={t.state}>
        <select name="status" className={fieldClass} defaultValue={initial?.state ?? ""}>
          <option value="">{t.anyItem}</option>
          <option value="done">{t.finished}</option>
          <option value="pending">{t.unfinished}</option>
          <option value="logged">{t.logged}</option>
        </select>
      </Field>
      {selectedMode === "each" && period === "day" && (
        <label className="type-caption flex min-h-11 items-center gap-2">
          <input type="checkbox" name="practice" defaultChecked={!!initial?.order} />
          <span>
            {t.practice}
            <span className="block text-ink-muted">{t.practiceHint}</span>
          </span>
        </label>
      )}
      {choices.length > 0 && selectedMode !== "sum" && (
        <Field label={t.equals}>
          <select
            className={fieldClass}
            name="filterChoice"
            key={picked}
            defaultValue={initial?.equals ?? ""}
          >
            <option value="">{t.none}</option>
            {choices.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
      )}
      {counters && (
        <Field label={t.min}>
          <input {...decimal} name="min" min={0} defaultValue={initial?.min} />
        </Field>
      )}
      {(initial?.group || port.fields.some((f) => f.group)) && (
        <Field label={t.filter}>
          <input
            name="sourceGroup"
            className={fieldClass}
            maxLength={36}
            defaultValue={initial?.group}
          />
        </Field>
      )}
    </div>
  );
}

function Fields({
  ports,
  item,
  period,
  linked,
  when,
  titles = [],
  parents = [],
  owners,
  defaultOwner,
}: {
  ports: Port[];
  parents?: Item[];
  owners: Item[];
  defaultOwner?: string;
  item?: Item;
  period: string;
  linked: boolean;
  when?: string;
  titles?: string[];
}) {
  const { lang, dict } = useLocale();
  const t = copy[lang];
  const [owner, setOwner] = useState(
    owners.find((o) => item && belongsTo(item, o))?.title ?? defaultOwner ?? "",
  );
  const [after, setAfter] = useState(item?.after ?? "");
  const [origin, connect] = useState(item?.from?.module ?? "");
  const port = ports.find((p) => p.id === origin);
  const [match, setMatch] = useState(item?.when ?? when ?? "");
  const options = parents.find((p) => sameText(p.title, after))?.options;
  const [kind, pick] = useState<string>(item?.kind ?? (defaultOwner ? "counter" : "check"));
  return (
    <>
      {owners.length > 0 && (
        <Field label={t.owner}>
          <select
            className={fieldClass}
            name="propertyOf"
            value={owner}
            onChange={(e) => {
              const next = e.currentTarget.value;
              if (next && !owner && !item) pick("counter");
              setOwner(next);
            }}
          >
            <option value="">{t.standalone}</option>
            {owners.map((o) => (
              <option key={o.id} value={o.title}>
                {o.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t.title}>
        <input
          className={fieldClass}
          name="title"
          required
          maxLength={96}
          defaultValue={item?.title}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.kind}>
          <select
            className={fieldClass}
            name="kind"
            value={kind}
            onChange={(e) => pick(e.target.value)}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {owner && k === "counter" ? t.measure : t[k]}
              </option>
            ))}
          </select>
        </Field>
        {owner ? (
          kind === "counter" && (
            <Field label={t.unit}>
              <input className={fieldClass} name="unit" maxLength={16} defaultValue={item?.unit} />
            </Field>
          )
        ) : (
          <Field label={t.group}>
            <input className={fieldClass} name="group" maxLength={36} defaultValue={item?.group} />
          </Field>
        )}
      </div>
      {kind === "choice" && (
        <Field label={t.options}>
          <textarea
            className={area}
            required
            name="options"
            defaultValue={item?.options?.join("\n")}
            onChange={(e) => {
              const list = lines(e.currentTarget.value);
              e.currentTarget.setCustomValidity(
                list.length >= 2 &&
                  list.length <= 8 &&
                  !list.some((a, i) => list.slice(i + 1).some((b) => sameText(a, b))) &&
                  list.every((o) => o.length <= 48)
                  ? ""
                  : t.types,
              );
            }}
          />
        </Field>
      )}
      {owner && kind === "counter" && <MeasurementFields field={item} period={period} />}
      {!owner && (
        <>
          {(kind === "counter" || kind === "check") && (
            <div key={kind} className="grid grid-cols-2 gap-3">
              <Field label={kind === "counter" ? t.target : t.amount}>
                <input
                  {...decimal}
                  name={kind === "counter" ? "target" : "amount"}
                  defaultValue={kind === "counter" ? item?.target : item?.amount}
                />
              </Field>
              <Field label={t.unit}>
                <input
                  className={fieldClass}
                  maxLength={16}
                  name="unit"
                  defaultValue={item?.unit}
                />
              </Field>
            </div>
          )}
          {!after && !when && (
            <Field label={t.source}>
              <select
                className={fieldClass}
                value={origin}
                onChange={(e) => connect(e.target.value)}
              >
                <option value="">{t.none}</option>
                {origin && !port && <option value={origin}>{t.broken}</option>}
                {ports.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name[lang]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {port && <LinkFields key={port.id} port={port} item={item} period={period} kind={kind} />}
          {!port && parents.length > 0 && (
            <Field label={t.after}>
              <select
                className={fieldClass}
                name="after"
                value={after}
                onChange={(e) => setAfter(e.target.value)}
              >
                <option value="">{t.always}</option>
                {parents.map((p) => (
                  <option key={p.id} value={p.title}>
                    {p.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {options && (
            <Field label={t.equals}>
              <select
                className={fieldClass}
                key={after}
                name="equals"
                defaultValue={item?.equals ?? ""}
              >
                <option value="">{t.none}</option>
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </Field>
          )}
          {linked && !port && !after && (
            <Field label={t.when} hint={t.sourceHint}>
              <input
                className={fieldClass}
                name="when"
                list="pw-titles"
                maxLength={140}
                placeholder={t.always}
                value={match}
                onChange={(e) => setMatch(e.target.value)}
              />
              <datalist id="pw-titles">
                {titles.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </Field>
          )}
          {period === "day" && (
            <Field label={t.time}>
              <input type="time" className={fieldClass} name="time" defaultValue={item?.time} />
            </Field>
          )}
          {(period === "day" || (linked && !port && !after && match.trim().length > 0)) && (
            <fieldset>
              <legend className="type-label mb-2 text-ink-muted">{t.days}</legend>
              <div className="grid grid-cols-7 gap-1">
                {DAY_KEYS.map((day) => (
                  <label
                    key={day}
                    className="relative flex h-11 cursor-pointer items-center justify-center rounded-xl border border-line text-sm has-checked:bg-ink has-checked:text-bg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus"
                  >
                    <input
                      className="sr-only"
                      type="checkbox"
                      name="days"
                      value={day}
                      defaultChecked={item?.days?.includes(day) ?? true}
                    />
                    {dict.days.short[day]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Field label={t.priority}>
            <input
              type="number"
              className={fieldClass}
              name="priority"
              min={1}
              max={5}
              defaultValue={item?.priority}
            />
          </Field>
        </>
      )}
      <Field label={t.detail}>
        <input className={fieldClass} name="detail" maxLength={160} defaultValue={item?.detail} />
      </Field>
      {item?.suggested && (
        <label className="flex min-h-11 items-center gap-2">
          <input name="suggested" type="checkbox" defaultChecked />
          {t.confirm}
        </label>
      )}
    </>
  );
}

export function Builder({
  close,
  dispatch,
  taken,
}: {
  close: () => void;
  dispatch: Dispatch;
  taken: (s: string) => boolean;
}) {
  const { lang } = useLocale();
  const t = copy[lang];
  const [period, setPeriod] = useState("day");
  const [source, setSource] = useState("");
  return (
    <EditorDialog
      open
      formKey="module"
      title={t.create}
      onClose={close}
      dispatch={dispatch}
      onSubmit={(form) => {
        const name = form.text("name");
        return {
          op: "modules.start",
          definition: compact({
            name: { es: name, en: name },
            period,
            source: source || undefined,
            tone: "teal",
            icon: "list-checks",
            items: [],
          }),
        };
      }}
    >
      <Field label={t.name}>
        <input
          className={fieldClass}
          name="name"
          required
          maxLength={MAX_NAME}
          onChange={(e) =>
            e.currentTarget.setCustomValidity(taken(e.target.value) ? t.duplicate : "")
          }
        />
      </Field>
      <Field label={t.period}>
        <select className={fieldClass} value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="day">{t.day}</option>
          <option value="week">{t.week}</option>
        </select>
      </Field>
      <details className="rounded-2xl border border-line px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium">
          {t.mapping}
          {source && " · " + t[source as (typeof sources)[number]]}
        </summary>
        <div className="flex flex-col gap-3 pb-3">
          <Field label={t.source}>
            <select
              className={fieldClass}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">{t.none}</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {t[s]}
                </option>
              ))}
            </select>
          </Field>
          <p className="type-caption text-ink-muted">{t.mappingHint}</p>
        </div>
      </details>
      <p className="type-body rounded-2xl border border-line bg-surface p-4 text-ink">{t.start}</p>
    </EditorDialog>
  );
}

export function ItemEditor({
  owner,
  data,
  t,
  item,
  when,
  close,
  dispatch,
}: {
  data: State;
  t: Messages;
  owner?: string;
  item?: Item;
  when?: string;
  close: () => void;
  dispatch: Dispatch;
}) {
  const hasFields = item && data.items.some((i) => belongsTo(i, item));
  const parents = data.items
    .slice(0, item ? data.items.indexOf(item) : undefined)
    .filter(
      (p) =>
        !p.propertyOf &&
        p.from?.mode !== "each" &&
        data.items.filter((i) => !i.propertyOf && sameText(p.title, i.title)).length === 1,
    );
  const dependent =
    item && !item.propertyOf && data.items.some((i) => i.after && sameText(i.after, item.title));
  return (
    <EditorDialog
      open
      formKey={item?.id ?? "add"}
      title={item ? (item.propertyOf ? t.editProperty : t.edit) : owner ? t.addProperty : t.add}
      onClose={close}
      dispatch={dispatch}
      onDelete={
        item && !dependent && !hasFields ? () => ({ op: t.id + ".remove", id: item.id }) : undefined
      }
      onSubmit={(form) => compact({ op: t.id + ".put", id: item?.id, item: itemFrom(form) })}
    >
      {hasFields && <p className="type-caption text-ink-muted">{t.keepOwner}</p>}
      {dependent && <p className="type-caption text-ink-muted">{t.depends}</p>}
      <Fields
        ports={t.feed().links?.ports ?? []}
        defaultOwner={owner}
        owners={
          hasFields || when || dependent
            ? []
            : data.items.filter((i) => i !== item && canOwn(i, data.items))
        }
        parents={parents}
        item={item}
        period={data.period}
        when={when}
        linked={!!data.source}
        titles={[...new Set(t.feed().events.map((e) => e.title))]}
      />
    </EditorDialog>
  );
}

function History({
  today,
  row,
  period,
  t,
  day,
}: {
  row: Measured;
  period: State["period"];
  t: Messages;
  day: DayKey;
  today: DayKey;
}) {
  const { dict } = useLocale();
  const values = series(row, period, day, t.feed());
  const samples = values.flatMap((v, i) =>
    v === null ? [] : [{ value: v, ago: values.length - i - 1 }],
  );
  if (!samples.length) return <p className="type-caption text-ink-muted">{t.noHistory}</p>;
  const numbers = samples.map((s) => s.value);
  const peak = Math.max(...numbers);
  const label = t.optionsFor.capture[lowerBest(row) ? "min" : "max"];
  const when = (ago: number) => {
    if (period === "week") return t.weeklyAgo(ago);
    const index = DAY_KEYS.indexOf(day) - ago;
    const age = DAY_KEYS.indexOf(today) - index;
    return age < 0 ? dict.days.long[DAY_KEYS[index]!] : t.recency(age);
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4" aria-label={t.history}>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-ink-muted">{period === "week" ? t.lastWeeks : t.lastDays}</span>
        <strong className="text-tone tabular-nums">
          {label} {extreme(row, numbers)} {row.unit}
        </strong>
      </div>
      <div className="my-3 flex h-16 items-end gap-1" aria-hidden="true">
        {values.map((n, i) => (
          <span
            key={i}
            className={"flex-1 rounded-t-md " + (n === null ? "bg-line" : "bg-tone")}
            style={{ height: n === null ? "2px" : Math.max(6, (100 * n) / (peak || 1)) + "%" }}
          />
        ))}
      </div>
      <ol className="flex max-h-32 flex-col gap-1 overflow-y-auto text-sm">
        {samples.reverse().map((s) => (
          <li key={s.ago} className="flex justify-between gap-2">
            <span className="text-ink-muted">{when(s.ago)}</span>
            <span className="font-bold tabular-nums">
              {s.value} {row.unit}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function LogEditor({
  today,
  period,
  day,
  row,
  t,
  close,
  save,
}: {
  period: State["period"];
  day: DayKey;
  today: DayKey;
  row: Measured;
  t: Messages;
  close: () => void;
  save: (v: Value) => void;
}) {
  const value = String(row.value ?? "");
  const [correct, setCorrect] = useState(false);
  const current = typeof row.value === "number" ? row.value : null;
  const sum = row.capture === "sum";
  const add = sum && !correct;
  const min = row.capture === "min";
  const change = describeChange(t.lang, row, readingChange(row, period, day, t.feed()));
  const goal = progress(row, current);
  const canCorrect = row.capture && row.capture !== "last" && current !== null;
  const maxInput = add
    ? round(MAX_VALUE - (current ?? 0))
    : min && !correct
      ? (current ?? MAX_VALUE)
      : MAX_VALUE;
  return (
    <EditorDialog
      open
      formKey={row.id}
      title={fieldName(row)}
      onClose={close}
      dispatch={async ([op]) => {
        const input = op!.value as Value;
        const result =
          row.propertyOf && row.kind === "counter" && input !== null
            ? next(row, row.value, { value: input, correct })
            : input;
        if (result === undefined) return false;
        save(result);
        return true;
      }}
      onDelete={row.value !== null ? () => ({ op: "clear", value: null }) : undefined}
      deleteLabel={t.clear}
      onSubmit={(form) => ({
        op: "log",
        value: row.kind === "counter" ? Number(form.text("value")) : form.text("value"),
      })}
    >
      {row.detail && <p className="type-body text-ink-muted">{row.detail}</p>}
      {(change || row.goal || sum) && (
        <div className="rounded-2xl border border-line bg-surface p-3 text-sm tabular-nums">
          {sum && (
            <p className="font-semibold">
              {t.optionsFor.capture.sum} · {current ?? 0} {row.unit}
            </p>
          )}
          {row.goal && (
            <p>
              {goal ? (goal.reached ? t.reached : t.pendingGoal) : t.target} ·{" "}
              {directionOf(row) === "lower" ? "≤" : "≥"} {row.goal} {row.unit}
            </p>
          )}
          {change && <p>{change}</p>}
        </div>
      )}
      {(canCorrect || sum) && (
        <p className="type-caption text-ink-muted">
          {sum ? t.keepSum : min ? t.keepMin : t.keepMax}
        </p>
      )}
      {canCorrect && (
        <label className="flex items-center gap-2 min-h-11">
          <input
            type="checkbox"
            className="size-5"
            checked={correct}
            onChange={(e) => setCorrect(e.target.checked)}
          />
          {sum ? t.correctSum : min ? t.correctMin : t.correction}
        </label>
      )}
      <Field
        label={
          add
            ? [t.addAmount, row.unit].filter(Boolean).join(" · ")
            : (row.unit ?? (row.propertyOf && row.kind === "counter" ? t.measure : t[row.kind]))
        }
      >
        {row.kind === "choice" ? (
          <select className={fieldClass} name="value" required defaultValue={value}>
            <option value="">{t.choose}</option>
            {row.options?.map((opt) => (
              <option key={opt}>{opt}</option>
            ))}
          </select>
        ) : row.kind === "counter" ? (
          <input
            {...decimal}
            name="value"
            key={add ? "add" : "value"}
            min={!correct && row.capture === "max" ? (current ?? 0) : 0}
            max={maxInput}
            defaultValue={add ? "" : value}
            required
          />
        ) : (
          <textarea className={area} name="value" maxLength={400} defaultValue={value} required />
        )}
      </Field>
      {row.propertyOf && row.kind === "counter" && row.history !== false && (
        <History today={today} row={row} period={period} day={day} t={t} />
      )}
    </EditorDialog>
  );
}

export function MetricEditor({
  data,
  t,
  close,
  dispatch,
}: {
  data: State;
  t: Messages;
  close: () => void;
  dispatch: Dispatch;
}) {
  const [op, set] = useState(data.metric?.op ?? "");
  return (
    <EditorDialog
      open
      formKey="metric"
      title={t.total}
      onClose={close}
      dispatch={dispatch}
      onSubmit={(form) => ({
        op: t.id + ".metric",
        metric: op
          ? compact({
              op,
              group: form.orUndefined("group"),
              unit: form.orUndefined("unit"),
              goal: number(form, "goal"),
            })
          : null,
      })}
    >
      <Field label={t.total}>
        <select className={fieldClass} value={op} onChange={(e) => set(e.target.value)}>
          <option value="">{t.none}</option>
          {metrics.map((m) => (
            <option key={m} value={m}>
              {t[m]}
            </option>
          ))}
        </select>
      </Field>
      {op && (
        <>
          <Field label={t.filter} hint={t.groupHint}>
            <input
              className={fieldClass}
              name="group"
              maxLength={36}
              defaultValue={data.metric?.group}
            />
          </Field>
          <Field label={t.unit}>
            <input
              className={fieldClass}
              name="unit"
              maxLength={16}
              defaultValue={data.metric?.unit}
            />
          </Field>
          <Field label={t.goal}>
            <input
              {...decimal}
              name="goal"
              required={op === "remaining"}
              defaultValue={data.metric?.goal}
            />
          </Field>
        </>
      )}
    </EditorDialog>
  );
}

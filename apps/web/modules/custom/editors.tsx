"use client";

import { sameText, MAX_NAME, compact, type Operation } from "@tukkteam/modules";
import { DAY_KEYS, isDayKey } from "@tukkteam/modules/week";
import { useState } from "react";
import { EditorDialog, Field, fieldClass, type FormReader } from "@/components/app/editor-dialog";
import { useLocale } from "@/components/i18n/locale-provider";
import { MAX_VALUE, kinds, sources, metrics, type Item, type State } from "./definition";
import type { Port } from "./links";
import { copy, type Messages } from "./messages";
import type { Measured, Value } from "./program";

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
  const fields = port.fields.filter((f) => !picked || f.id === picked);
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
  preset,
  item,
  period,
  linked,
  when,
  titles = [],
  parents = [],
}: {
  ports: Port[];
  preset?: string;
  parents?: Item[];
  item?: Item;
  period: string;
  linked: boolean;
  when?: string;
  titles?: string[];
}) {
  const { lang, dict } = useLocale();
  const t = copy[lang];
  const [after, setAfter] = useState(item?.after ?? "");
  const [origin, connect] = useState(item?.from?.module ?? "");
  const port = ports.find((p) => p.id === (preset ?? origin));
  const [match, setMatch] = useState(item?.when ?? when ?? "");
  const options = parents.find((p) => sameText(p.title, after))?.options;
  const [kind, pick] = useState<string>(item?.kind ?? "check");
  return (
    <>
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
                {t[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t.group}>
          <input className={fieldClass} name="group" maxLength={36} defaultValue={item?.group} />
        </Field>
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
            <input className={fieldClass} maxLength={16} name="unit" defaultValue={item?.unit} />
          </Field>
        </div>
      )}
      {preset === undefined && !after && !when && (
        <Field label={t.source}>
          <select className={fieldClass} value={origin} onChange={(e) => connect(e.target.value)}>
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
  ports,
  close,
  dispatch,
  taken,
}: {
  close: () => void;
  dispatch: Dispatch;
  ports: Port[];
  taken: (s: string) => boolean;
}) {
  const { lang } = useLocale();
  const t = copy[lang];
  const [period, setPeriod] = useState("day");
  const [source, setSource] = useState("");
  const legacy = source.startsWith("title:") ? source.slice(6) : undefined;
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
          op: "modules.create",
          definition: compact({
            name: { es: name, en: name },
            period,
            source: legacy,
            tone: "teal",
            icon: "list-checks",
            items: [itemFrom(form)],
          }),
        };
      }}
    >
      <p className="type-body text-ink-muted">{t.builder}</p>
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
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.period}>
          <select className={fieldClass} value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="day">{t.day}</option>
            <option value="week">{t.week}</option>
          </select>
        </Field>
        <Field label={t.source}>
          <select className={fieldClass} value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{t.none}</option>
            <optgroup label={t.typed}>
              {ports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name[lang]}
                </option>
              ))}
            </optgroup>
            <optgroup label={t.byTitle}>
              {sources.map((s) => (
                <option key={s} value={"title:" + s}>
                  {t[s]}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      </div>
      <h3 className="type-heading border-t border-line pt-4">{t.start}</h3>
      <Fields ports={ports} preset={source} period={period} linked={!!legacy} />
    </EditorDialog>
  );
}

export function ItemEditor({
  data,
  t,
  item,
  when,
  close,
  dispatch,
}: {
  data: State;
  t: Messages;
  item?: Item;
  when?: string;
  close: () => void;
  dispatch: Dispatch;
}) {
  const parents = data.items
    .slice(0, item ? data.items.indexOf(item) : undefined)
    .filter(
      (p) =>
        p.from?.mode !== "each" &&
        data.items.filter((i) => sameText(p.title, i.title)).length === 1,
    );
  const dependent = item && data.items.some((i) => i.after && sameText(i.after, item.title));
  return (
    <EditorDialog
      open
      formKey={item?.id ?? "add"}
      title={item ? t.edit : t.add}
      onClose={close}
      dispatch={dispatch}
      onDelete={item && !dependent ? () => ({ op: t.id + ".remove", id: item.id }) : undefined}
      onSubmit={(form) => compact({ op: t.id + ".put", id: item?.id, item: itemFrom(form) })}
    >
      {dependent && <p className="type-caption text-ink-muted">{t.depends}</p>}
      <Fields
        ports={t.feed().links?.ports ?? []}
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

export function LogEditor({
  row,
  t,
  close,
  save,
}: {
  row: Measured;
  t: Messages;
  close: () => void;
  save: (v: Value) => void;
}) {
  const value = String(row.value ?? "");
  return (
    <EditorDialog
      open
      formKey={row.id}
      title={row.title}
      onClose={close}
      dispatch={async ([op]) => {
        save(op!.value as Value);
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
      <Field label={row.unit ?? t[row.kind]}>
        {row.kind === "choice" ? (
          <select className={fieldClass} name="value" required defaultValue={value}>
            <option value="">{t.choose}</option>
            {row.options?.map((opt) => (
              <option key={opt}>{opt}</option>
            ))}
          </select>
        ) : row.kind === "counter" ? (
          <input {...decimal} name="value" min={0} defaultValue={value} required />
        ) : (
          <textarea className={area} name="value" maxLength={400} defaultValue={value} required />
        )}
      </Field>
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

import { sameText, type Json } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import { z } from "zod";
import { comparison, extreme, lowerBest, progress, round } from "./measurement";
import { linkedRows, type Connections } from "./links";
import { belongsTo, MAX_ITEMS, MAX_VALUE, type Item, type State } from "./definition";

/** The only information allowed across the boundary. One selected title per occurrence. */
export type Occurrence = { day: DayKey; title: string };
export type Feed = {
  events: Occurrence[];
  pending: DayKey[];
  links?: Connections;
  beforeWeek?: (key: string, lower: boolean) => number | null | undefined;
  past?: (day: DayKey, key: string, daysAgo: number) => Json | undefined;
};
export const emptyFeed: Feed = { events: [], pending: [] };
export type Row = Item & {
  key: string;
  parts: Item[];
  matches: string[];
  total?: number;
  hasRecords?: boolean;
  age?: number;
};
export const recordDay = (data: State, day: DayKey) => (data.period === "week" ? "mon" : day);
// The model can copy "1 tomate" and "2 tomates" literally. Only fold a final s
// after a vowel, and only on a pair of linked check labels. No fuzzy recipe joins.
const sameLabel = (a: string, b: string) =>
  sameText(a, b) ||
  (/[aeiou]$/i.test(a) && sameText(a + "s", b)) ||
  (/[aeiou]$/i.test(b) && sameText(b + "s", a));
const unitKey = (s?: string) =>
  s
    ?.trim()
    .toLowerCase()
    .replace(/^(uds?\.?|unidad(?:es)?|units?|pcs?)$/, "unit");
const sameBucket = (a: Item, b: Item) =>
  a.kind === "check" &&
  b.kind === "check" &&
  a.when &&
  b.when &&
  sameLabel(a.title, b.title) &&
  unitKey(a.unit) === unitKey(b.unit) &&
  a.group === b.group &&
  a.time === b.time &&
  (a.amount === undefined) === (b.amount === undefined);
const accepts = (item: Item, event: Occurrence) =>
  (!item.days || item.days.includes(event.day)) &&
  (item.when === "*" || (item.when && sameText(item.when, event.title)));

/** Filter by day, join on title, multiply by occurrences, then coalesce compatible checks.
 * Keep the original rows for editing. No generated row is ever written back to the plan. */
export function project(
  data: State,
  day: DayKey,
  feed: Feed,
  get?: (key: string) => Json | undefined,
) {
  const weekly = data.period === "week";
  const events = feed.events.filter((e) => weekly || e.day === day);
  const rows: Row[] = [];
  let broken = false;
  let overflow = false;
  for (const item of data.items) {
    if (item.propertyOf) continue;
    if (!weekly && item.days && !item.days.includes(day)) continue;
    if (item.from) {
      const result = linkedRows(item, day, weekly, feed);
      // A single sum can carry the goal on its row or on the card's metric.
      const metric = data.metric;
      const row = result.rows[0];
      if (
        data.items.filter((i) => !i.propertyOf).length === 1 &&
        row?.total !== undefined &&
        row.target === undefined &&
        metric?.op === "sum" &&
        metric.goal &&
        (!metric.unit || metric.unit === row.unit) &&
        (!metric.group || metric.group === row.group)
      )
        row.target = metric.goal;
      broken ||= result.broken;
      const space = Math.max(0, MAX_ITEMS - rows.length);
      overflow ||= result.rows.length > space;
      rows.push(...result.rows.slice(0, space));
      continue;
    }
    const matches = item.when ? events.filter((e) => accepts(item, e)).map((e) => e.title) : [];
    if (item.when && !matches.length) continue;
    const amount =
      item.amount === undefined ? undefined : round(item.amount * (matches.length || 1));
    const existing = rows.find((row) => sameBucket(item, row));
    if (existing) {
      if (amount !== undefined) existing.amount = round((existing.amount ?? 0) + amount);
      existing.parts.push(item);
      existing.matches.push(...matches);
      if (item.suggested) existing.suggested = true;
    } else {
      rows.push({ ...item, amount, key: item.id, matches, parts: [item] });
    }
  }
  for (const row of rows) {
    if (row.when && row.kind === "check") {
      // A purchase of two is not a purchase of four. Keep unrelated checks across replans.
      const owner = data.items.find((i) => sameBucket(row, i)) ?? row;
      row.key = owner.id + "-" + (row.amount ?? row.matches.length);
    }
  }
  // Evaluate in declaration order, before display sorting. An invisible parent can
  // never unlock its children, even if a previous choice left a record behind.
  if (rows.length > MAX_ITEMS) {
    overflow = true;
    rows.length = MAX_ITEMS;
  }
  const active: Row[] = [];
  for (const row of rows) {
    if (get && row.after) {
      const parent = active.find((r) => r.parts.some((p) => sameText(p.title, row.after!)));
      if (!parent) continue;
      const answer = answerFor(parent, get(parent.key));
      if (
        row.equals
          ? typeof answer !== "string" || !sameText(row.equals, answer)
          : !complete(parent, answer)
      )
        continue;
    }
    active.push(row);
  }
  const groups = [...new Set(rows.map((r) => r.group))];
  active.sort(
    (a, b) =>
      groups.indexOf(a.group) - groups.indexOf(b.group) ||
      (a.time ?? "99").localeCompare(b.time ?? "99"),
  );
  const missing = [
    ...new Set(events.filter((e) => !data.items.some((i) => accepts(i, e))).map((e) => e.title)),
  ];
  const pending = weekly ? feed.pending.length : feed.pending.filter((d) => d === day).length;
  return { rows: active, broken, overflow, missing, pending, locked: rows.length - active.length };
}

export const Value = z.union([
  z.boolean(),
  z
    .string()
    .trim()
    .min(1)
    .max(400)
    .refine(
      (s) => !s.includes("\u0000") && new TextEncoder().encode(JSON.stringify(s)).length <= 2000,
    ),
  z.number().min(0).max(MAX_VALUE),
  z.null(),
]);
export type Value = z.infer<typeof Value>;
export function read(item: Item, raw: Json | undefined): Value {
  if (raw === undefined || raw === null) return null;
  const parsed = Value.safeParse(raw);
  if (!parsed.success) return null;
  const v = parsed.data;
  switch (item.kind) {
    case "check":
      return v === true ? true : null;
    case "counter":
      return typeof v === "number" ? round(v) : null;
    case "note":
      return typeof v === "string" ? v : null;
    case "choice":
      return typeof v === "string" ? (item.options?.find((o) => sameText(o, v)) ?? null) : null;
  }
}
export function answerFor(row: Row, raw: Json | undefined): Value {
  if (row.total !== undefined) return row.hasRecords ? row.total : null;
  return read(row, raw);
}
export function next(
  item: Item,
  before: Value,
  input: { value?: Value; add?: number; correct?: boolean },
): Value | undefined {
  if (
    input.correct &&
    (!item.capture || item.capture === "last" || typeof input.value !== "number")
  )
    return undefined;
  if (item.propertyOf && input.add !== undefined && (item.capture !== "sum" || input.add < 0))
    return undefined;
  if (input.add !== undefined) {
    if (item.kind !== "counter" || input.value !== undefined) return undefined;
    const value = round(Number(before) + input.add);
    return value >= 0 && value <= MAX_VALUE ? value : undefined;
  }
  if (input.value === null || (input.value === false && item.kind === "check")) return null;
  if (input.value === undefined) return item.kind === "check" ? true : undefined;
  const value = read(item, input.value);
  if (!input.correct && typeof value === "number" && typeof before === "number") {
    if (item.capture === "max") return Math.max(value, before);
    if (item.capture === "min") return Math.min(value, before);
    if (item.capture === "sum") {
      const total = round(value + before);
      return total <= MAX_VALUE ? total : undefined;
    }
  }
  return value ?? undefined;
}
export function complete(item: Item, value: Value) {
  if (typeof value !== "number") return value !== null;
  if (item.target !== undefined) return value >= item.target;
  // A pinned link can distinguish a measurement being logged from its goal
  // being reached. The owning activity still has its own independent check.
  return progress(item, value)?.reached ?? true;
}
export type Measured = Row & { value: Value; done: boolean; properties: Measured[] };

export function propertyValue(r: Measured) {
  return [r.value === null ? "—" : r.value === true ? "✓" : String(r.value), r.unit]
    .filter(Boolean)
    .join(" ");
}

const propertyRow = (item: Item): Row => ({
  ...item,
  key: item.id,
  parts: [item],
  matches: [],
});

export function propertiesFor(data: State, owner: Row) {
  // A property follows the visibility of its owner, never a similarly named generated row.
  return owner.from?.mode === "each" || owner.when
    ? []
    : data.items.filter((i) => belongsTo(i, owner)).map(propertyRow);
}

/** Last four weeks or 28 days, oldest first. Missing observations stay missing. */
export function series(row: Item, period: State["period"], day: DayKey, feed: Feed) {
  const weekly = period === "week";
  const length = weekly ? 4 : 28;
  return Array.from({ length }, (_, i) => {
    const ago = length - 1 - i;
    const value = read(row, feed.past?.(weekly ? "mon" : day, row.id, ago * (weekly ? 7 : 1)));
    return typeof value === "number" ? value : null;
  });
}

export function readingChange(
  row: Item & { value: Value },
  period: State["period"],
  day: DayKey,
  feed: Feed,
) {
  if (typeof row.value !== "number" || row.compare === "none") return;
  const weekly = period === "week";
  if (row.compare === "best") {
    // Pre-week result is stable. Fold in live values before the selected day,
    // including optimistic edits and clears. Undefined means not available yet.
    const older = feed.beforeWeek?.(row.id, lowerBest(row));
    if (older === undefined) return;
    const values = older === null ? [] : [older];
    if (!weekly) {
      for (const d of DAY_KEYS.slice(0, DAY_KEYS.indexOf(day))) {
        const n = read(row, feed.past?.(d, row.id, 0));
        if (typeof n === "number") values.push(n);
      }
    }
    return comparison(row, row.value, [], values.length ? extreme(row, values) : undefined);
  }
  const prior = series(row, period, day, feed).slice(0, -1);
  const first = read(row, feed.past?.(weekly ? "mon" : day, row.id, 28));
  if (typeof first === "number") prior.unshift(first);
  return comparison(
    row,
    row.value,
    prior.filter((n) => n !== null),
  );
}
export function measure(
  data: State,
  day: DayKey,
  feed: Feed,
  get: (day: DayKey, key: string) => Json | undefined,
) {
  const date = recordDay(data, day);
  const { rows, broken, overflow, missing, pending, locked } = project(data, day, feed, (key) =>
    get(date, key),
  );
  const observed = (r: Row, properties: Measured[] = []): Measured => {
    const value = answerFor(r, get(date, r.key));
    return { ...r, value, done: complete(r, value), properties };
  };
  const measured = rows.map((r) =>
    observed(
      r,
      propertiesFor(data, r).map((field) => observed(field)),
    ),
  );
  const done = measured.filter((r) => r.done).length;
  const metric = data.metric;
  const selected = measured.filter(
    (r) =>
      (!metric?.group || r.group === metric.group) && (!metric?.unit || r.unit === metric.unit),
  );
  const numbers = selected.flatMap((r) => (typeof r.value === "number" ? [r.value] : []));
  const sum = round(numbers.reduce((a, b) => a + b, 0));
  const total =
    metric?.op === "done"
      ? selected.filter((r) => r.done).length
      : metric?.op === "average"
        ? round(sum / (numbers.length || 1))
        : metric?.op === "remaining"
          ? round((metric.goal ?? 0) - sum)
          : sum;
  const single = measured.length === 1 && measured[0]?.kind === "counter" ? measured[0] : undefined;
  const amount = metric ? total : single ? Number(single.value) : done;
  const goal = metric ? metric.goal : single ? single.target : rows.length;
  const unit = metric
    ? metric.op === "done"
      ? undefined
      : (metric.unit ?? selected.find((r) => r.kind === "counter")?.unit)
    : single?.unit;
  const progress = goal
    ? Math.max(0, Math.min(1, (metric?.op === "remaining" ? sum : amount) / goal))
    : undefined;
  const score = String(amount) + (goal && metric?.op !== "remaining" ? "/" + goal : "");
  return {
    rows: measured,
    broken,
    overflow,
    missing,
    pending,
    score,
    progress,
    unit,
    done,
    locked,
  };
}

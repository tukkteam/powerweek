import { sameText, type Doc, type Json } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import {
  fieldName,
  isCustom,
  MAX_CUSTOM,
  StateSchema,
  type State,
  type Item,
} from "./custom/definition";
import { LOOKBACK, type Port, type Signal } from "./custom/links";
import { lowerBest } from "./custom/measurement";
import { measure, type Feed } from "./custom/program";
import { eatenKey, mealSlots, MEAL_SLOTS, pickKey } from "./fuel/module";
import { amountOf, habitsOn, isDone } from "./habits/module";
import { agenda, fuel, habits, notes, kernel, train } from "./index";
import { WORKOUT_DONE } from "./train/module";

export type ReadFact = ((
  moduleId: string,
  day: DayKey,
  key: string,
  daysAgo?: number,
) => Json | undefined) & {
  beforeWeek?: (module: string, key: string, lower: boolean) => number | null | undefined;
};
export function definitions(doc: Doc) {
  const valid = new Map<string, State>();
  for (const [id, entry] of Object.entries(doc.modules)) {
    if (!isCustom(id) || entry.v !== 1) continue;
    if (valid.size === MAX_CUSTOM) break;
    const parsed = StateSchema.safeParse(entry.data);
    if (parsed.success) valid.set(id, parsed.data);
  }
  return valid;
}
type Definitions = ReturnType<typeof definitions>;
export function practiceSources(doc: Doc) {
  return [...definitions(doc)]
    .filter(([, state]) =>
      state.items.some((i) => i.from?.order || (i.propertyOf && i.kind === "counter")),
    )
    .map(([id]) => id);
}

export function recordSources(doc: Doc, only?: string) {
  return [...definitions(doc)].flatMap(([module, data]) =>
    only && only !== module
      ? []
      : [true, false].flatMap((lower) => {
          const keys = data.items
            .filter((i) => i.compare === "best" && lowerBest(i) === lower)
            .map((i) => i.id);
          return keys.length ? [{ module, keys, lower }] : [];
        }),
  );
}

function reaches(
  defs: Definitions,
  start: string,
  target: string,
  seen = new Set<string>(),
): boolean {
  if (start === target) return true;
  if (seen.has(start)) return false;
  seen.add(start);
  return (
    defs.get(start)?.items.some((i) => !!i.from && reaches(defs, i.from.module, target, seen)) ??
    false
  );
}

export function catalog(doc: Doc, defs = definitions(doc)): Port[] {
  const native: Port[] = kernel.modules
    .filter((m) => !kernel.unreadable(doc).has(m.id))
    .map((m) => ({
      id: m.id,
      name: { es: kernel.look(m.id, doc, "es").name, en: kernel.look(m.id, doc, "en").name },
      fields:
        m.id === "habits"
          ? kernel
              .state(doc, habits)
              .items.map((h) => ({ id: h.id, title: h.title, kind: "counter", unit: h.unit }))
          : [],
    }));
  return native.concat(
    [...defs].map(([id, data]) => {
      const alias = doc.looks?.[id]?.name;
      return {
        id,
        name: alias ? { es: alias, en: alias } : data.name,
        fields: data.items.map((item) => ({
          id: item.id,
          title: fieldName(item),
          kind: item.kind,
          unit: item.unit,
          options: item.options,
          group: item.group,
          propertyOf: item.propertyOf,
        })),
      };
    }),
  );
}

function compatible(item: Item, port: Port) {
  const link = item.from!;
  if (!isCustom(port.id) && port.id !== "habits")
    return (
      !link.item && !link.group && !link.equals && link.min === undefined && link.mode !== "sum"
    );
  const fields = port.fields.filter(
    (f) =>
      (link.item ? f.id === link.item : !f.propertyOf) && (!link.group || f.group === link.group),
  );
  if (link.equals) return fields.some((f) => f.options?.some((o) => sameText(o, link.equals!)));
  if (link.mode === "sum" || link.min !== undefined)
    return fields.some(
      (f) => f.kind === "counter" && (link.mode !== "sum" || f.unit === item.unit),
    );
  return (!link.item && !link.group) || fields.length > 0;
}

/** Validate the graph independently of the object order in the saved document.
 * Also handles old, corrupt or future plans without chasing recursive links. */
export function graph(doc: Doc, defs = definitions(doc)) {
  const ports = catalog(doc, defs);
  const errors = new Map<string, Set<string>>();
  const allowed = (id: string) => ports.filter((p) => !reaches(defs, p.id, id));
  for (const [id, data] of defs) {
    const choices = allowed(id);
    for (const item of data.items) {
      if (!item.from) continue;
      const port = choices.find((p) => p.id === item.from!.module);
      if (!port || !compatible(item, port)) {
        if (!errors.has(id)) errors.set(id, new Set());
        errors.get(id)!.add(item.id);
      }
    }
  }
  return { defs, ports, errors, allowed };
}

const legacy = { meals: "fuel", training: "train", agenda: "agenda" };
/** Adapters are owned by the host. A note exports presence, never its text. */
function nativeOutput(doc: Doc, id: string, read: ReadFact) {
  const signals: Signal[] = [];
  const pending: DayKey[] = [];
  for (const day of DAY_KEYS) {
    const checked = (item: string, title: string, key: string) => {
      const done = !!read(id, day, key);
      signals.push({ day, item, key: item, title, done, logged: done });
    };
    if (id === "agenda") {
      for (const row of kernel.state(doc, agenda).days[day]) checked(row.id, row.title, row.id);
    } else if (id === "train") {
      const row = kernel.state(doc, train).days[day];
      if (row) checked(day, row.title, WORKOUT_DONE);
    } else if (id === "notes") {
      if (kernel.state(doc, notes).days[day]?.trim())
        signals.push({ day, key: day, item: day, title: day, done: true, logged: true });
    } else if (id === "habits") {
      for (const h of habitsOn(kernel.state(doc, habits), day)) {
        const n = amountOf(read(id, day, h.id));
        signals.push({
          day,
          key: h.id,
          item: h.id,
          title: h.title,
          number: n,
          unit: h.unit,
          logged: n > 0,
          done: isDone(h, n),
        });
      }
    } else if (id === "fuel") {
      const slots = mealSlots(kernel.state(doc, fuel), day);
      for (const slot of MEAL_SLOTS) {
        const plan = slots[slot];
        if (plan.kind === "fixed")
          for (const row of plan.meals) checked(row.id, row.title, eatenKey(slot));
        if (plan.kind === "options") {
          const chosen = plan.options.find((o) => o.id === read(id, day, pickKey(slot)));
          if (chosen) checked(chosen.id, chosen.title, eatenKey(slot));
          else pending.push(day);
        }
      }
    }
  }
  return { signals, pending };
}

function legacyFeed(output: ReturnType<typeof nativeOutput>): Feed {
  return {
    events: output.signals.map((s) => ({ day: s.day!, title: s.title })),
    pending: output.pending,
  };
}
export function sourceFeed(
  doc: Doc,
  source: State["source"],
  pick?: (day: DayKey, key: string) => Json | undefined,
): Feed {
  return source
    ? legacyFeed(nativeOutput(doc, legacy[source], (_, day, key) => pick?.(day, key)))
    : { events: [], pending: [] };
}

/** One bounded evaluation per source per snapshot. Only the host sees the
 * store. Consumers get typed outputs and write solely in their own namespace. */
export function bindFeeds(doc: Doc, read: ReadFact = () => undefined, defs = definitions(doc)) {
  const { allowed, errors } = graph(doc, defs);
  const feeds = new Map<string, Feed>();
  const outputs = new Map<string, Signal[] | null>();
  const builtins = new Map<string, ReturnType<typeof nativeOutput>>();
  const native = (id: string) => {
    if (!builtins.has(id)) builtins.set(id, nativeOutput(doc, id, read));
    return builtins.get(id)!;
  };
  function output(id: string): Signal[] | null {
    if (!isCustom(id)) return native(id).signals;
    if (outputs.has(id)) return outputs.get(id)!;
    outputs.set(id, null);
    const data = defs.get(id);
    if (!data) return null;
    const source = feed(id, data);
    const signals: Signal[] = [];
    for (const day of data.period === "week" ? (["mon"] as const) : DAY_KEYS) {
      const result = measure(data, day, source, (d, k) => read(id, d, k));
      if (result.broken || result.overflow) return null;
      for (const row of result.rows)
        for (const r of [row, ...row.properties]) {
          signals.push({
            day: data.period === "week" ? undefined : day,
            key: r.key,
            item: r.parts[0]!.id,
            title: fieldName(r),
            property: !!r.propertyOf,
            group: r.group,
            priority: r.priority,
            done: r.done,
            logged: r.value !== null,
            number: r.kind === "counter" ? Number(r.value) : undefined,
            unit: r.unit,
            choice: r.kind === "choice" && typeof r.value === "string" ? r.value : undefined,
          });
        }
    }
    outputs.set(id, signals);
    return signals;
  }
  function feed(id: string, data: State): Feed {
    if (feeds.has(id)) return feeds.get(id)!;
    const base: Feed = data.source
      ? legacyFeed(native(legacy[data.source]))
      : { events: [], pending: [] };
    const broken = errors.get(id) ?? new Set<string>();
    const inputs = new Map<string, Signal[]>();
    const ages = new Map<string, number | undefined>();
    const age = (day: DayKey, key: string) => {
      const token = day + ":" + key;
      if (!ages.has(token)) {
        ages.set(token, undefined);
        for (let n = 0; n <= LOOKBACK; n++) {
          const value = read(id, day, key, n);
          if (value !== undefined && value !== null && value !== false && value !== 0) {
            ages.set(token, n);
            break;
          }
        }
      }
      return ages.get(token);
    };
    const result: Feed = {
      ...base,
      beforeWeek: (key, lower) => read.beforeWeek?.(id, key, lower),
      past: (day, key, ago) => read(id, day, key, ago),
      links: { ports: allowed(id), inputs, broken, age },
    };
    feeds.set(id, result);
    for (const item of data.items) {
      if (!item.from || broken.has(item.id)) continue;
      const target = item.from.module;
      const signals = output(target);
      if (signals) inputs.set(target, signals);
      else broken.add(item.id);
    }
    if (!data.source && inputs.has("fuel")) result.pending = native("fuel").pending;
    return result;
  }
  for (const [id, data] of defs) feed(id, data);
  return feeds;
}

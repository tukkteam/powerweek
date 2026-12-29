import { sameText } from "@tukkteam/modules";
import type { DayKey } from "@tukkteam/modules/week";
import { MAX_ITEMS, type Item } from "./definition";
import type { Feed, Row } from "./program";

export const LOOKBACK = 28;
export type Port = {
  id: string;
  name: { es: string; en: string };
  fields: Pick<Item, "id" | "title" | "kind" | "unit" | "options" | "group" | "propertyOf">[];
};

/** A weekly output has no day. Text notes reveal only the presence of a note. */
export type Signal = {
  key: string;
  item: string;
  property?: boolean;
  title: string;
  day?: DayKey;
  group?: string;
  done: boolean;
  logged: boolean;
  number?: number;
  unit?: string;
  choice?: string;
  priority?: number;
};

export type Connections = {
  ports: Port[];
  inputs: Map<string, Signal[]>;
  broken: Set<string>;
  age: (day: DayKey, key: string) => number | undefined;
};

/** Compile one input rule into rows owned by the recipient. The source never
 * receives writes, even when a downstream row is ticked or edited. */
export function linkedRows(item: Item, day: DayKey, weekly: boolean, feed: Feed) {
  const link = item.from!;
  const signals = feed.links?.inputs.get(link.module);
  if (!signals || feed.links?.broken.has(item.id)) return { rows: [], broken: true };
  const matches = signals.filter(
    (s) =>
      (weekly || !s.day || s.day === day) &&
      (link.item ? link.item === s.item : !s.property) &&
      (!link.group || link.group === s.group) &&
      (!link.state || (link.state === "logged" ? s.logged : s.done === (link.state === "done"))) &&
      (!link.equals || (s.choice && sameText(s.choice, link.equals))) &&
      (link.min === undefined || (s.logged && s.number !== undefined && s.number >= link.min)),
  );
  const base: Row = { ...item, key: item.id, parts: [item], matches: [] };
  if (link.mode === "sum") {
    const values = matches.filter((s) => s.unit === item.unit && s.number !== undefined);
    if (!values.length) return { rows: [], broken: false };
    const total = Math.round(values.reduce((acc, s) => acc + s.number!, 0) * 1000) / 1000;
    return { rows: [{ ...base, total, hasRecords: values.some((s) => s.logged) }], broken: false };
  }
  if (link.mode !== "each") return { rows: matches.length ? [base] : [], broken: false };
  // One weekly check per distinct source row, even if it recurs seven times.
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const s of matches) {
    const key = item.id + ":" + s.key;
    if (key.length > 96) return { rows: [], broken: true };
    if (seen.has(key)) continue;
    seen.add(key);
    if (rows.length > MAX_ITEMS) break;
    const age = link.order ? feed.links?.age(day, key) : undefined;
    rows.push({
      ...base,
      key,
      id: key,
      title: s.title,
      priority: s.priority ?? item.priority,
      age,
    });
  }
  if (link.order) {
    // Each priority point is worth two idle days. An older item can overtake
    // a harder one. A missing log means no entry in the lookback window.
    const rank = (r: Row) => (r.age ?? LOOKBACK + 1) + 2 * (r.priority ?? 1);
    rows.sort((a, b) => rank(b) - rank(a));
  }
  return { rows, broken: false };
}

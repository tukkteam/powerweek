import { sameText, type Doc } from "@tukkteam/modules";
import type { Context } from "./conversation";
import { addDays, DayKeySchema, dayKeyOf, weekDates } from "@tukkteam/modules/week";
import { z } from "zod";
import type { Locale } from "@/lib/i18n/config";
import { factsFor, type Bests, type Entries } from "@/lib/plan-api";
import { isCustom, StateSchema } from "@/modules/custom/definition";
import { extreme, lowerBest } from "@/modules/custom/measurement";
import { copy, describeChange } from "@/modules/custom/messages";
import {
  measure,
  series,
  propertyValue,
  readingChange,
  read as readValue,
} from "@/modules/custom/program";
import { bindFeeds } from "@/modules/connections";
import { kernelFor } from "@/modules/registry";

export const Report = z
  .strictObject({
    op: z.literal("modules.report"),
    module: z.union([
      z.string().refine(isCustom),
      z.enum(["agenda", "train", "notes", "fuel", "habits", "profile", "moves", "revisions"]),
    ]),
    date: z.iso.date().optional(),
    week: z.boolean().optional(),
    version: z.number().int().nonnegative().optional(),
    day: DayKeySchema.optional(),
    item: z.string().trim().min(1).max(96).optional(),
    property: z.string().trim().min(1).max(96).optional(),
    view: z.enum(["pending", "summary", "all", "history"]).default("summary"),
  })
  .refine((q) => !(q.day && (q.week || q.date)));

export function previousWeek(input: string, history?: Context) {
  if (
    !/^[¿\s]*(?:y (?:la )?semana (?:anterior|pasada)|(?:and |what about )?(?:the )?(?:previous|last) week)[?.\s]*$/i.test(
      input,
    )
  )
    return;
  const last = history?.at(-1);
  if (!last?.report || history?.some((t) => t.referenced)) return;
  try {
    const query = Report.parse(JSON.parse(last.report));
    if (["profile", "revisions", "moves"].includes(query.module)) return;
    return { ...query, day: undefined, week: true, date: addDays(query.date ?? last.date, -7) };
  } catch {
    return;
  }
}
/** The model chooses a query. Only PowerWeek sees the user's dated answers. */
export function report(
  doc: Doc,
  query: z.infer<typeof Report>,
  lang: Locale,
  today: string,
  entries: Entries,
  bests?: Bests,
) {
  const registry = kernelFor(doc);
  const id = query.module;
  if (!registry.get(id))
    return lang === "es" ? "No encuentro ese módulo." : "I couldn't find that module.";
  const data = StateSchema.parse(doc.modules[id]!.data);
  const dates = weekDates(today);
  const day = query.day ?? dayKeyOf(today);
  const t = copy[lang];
  const read = factsFor(entries, dates, bests);
  const feed = bindFeeds(doc, read).get(id)!;
  const result = measure(data, day, feed, (d, key) => read(id, d, key));
  const name = registry.look(id, doc, lang).name;
  if (query.view === "history") {
    const matches = (r: { id: string; title: string }, filter?: string) =>
      !filter || r.id === filter || sameText(r.title, filter);
    const history: string[] = [];
    for (const owner of data.items.filter((i) => !i.propertyOf && matches(i, query.item))) {
      for (const field of data.items.filter(
        (i) =>
          i.propertyOf &&
          sameText(i.propertyOf, owner.title) &&
          i.kind === "counter" &&
          matches(i, query.property),
      )) {
        const values = series(field, data.period, day, feed).filter((v) => v !== null);
        const unit = field.unit ? " " + field.unit : "";
        const value = readValue(field, read(id, data.period === "week" ? "mon" : day, field.id));
        const change = readingChange({ ...field, value }, data.period, day, feed);
        const label = t.optionsFor.capture[lowerBest(field) ? "min" : "max"];
        const trend = values.length
          ? [
              values.slice(-7).join(" → ") + unit,
              label + " " + extreme(field, values) + unit,
              describeChange(lang, field, change),
            ]
              .filter(Boolean)
              .join(" · ")
          : t.noHistory;
        const line = owner.title + " · " + field.title + " · " + trend;
        if (history.join(" · ").length + line.length > 360) {
          history.push("…");
          break;
        }
        history.push(line);
      }
      if (history.at(-1) === "…") break;
    }
    return [
      name,
      data.period === "week" ? t.lastWeeks : t.lastDays,
      ...(history.length ? history : [t.noMeasure]),
    ].join(" · ");
  }
  const lines = [
    name,
    data.metric && t[data.metric.op],
    result.score + (result.unit ? " " + result.unit : ""),
    result.missing.length && t.unmapped + " " + result.missing.length,
    result.pending && t.pending + " " + result.pending,
    result.broken && t.broken,
    result.overflow && t.overflow,
    result.locked && t.waiting + " " + result.locked,
  ].filter(Boolean);
  if (query.view !== "summary") {
    const rows = result.rows.filter((row) => query.view === "all" || !row.done);
    if (!result.rows.length && !result.broken && data.items.some((i) => i.from))
      lines.push(t.linkedEmpty);
    if (
      query.view === "pending" &&
      !rows.length &&
      result.rows.length &&
      !result.missing.length &&
      !result.pending &&
      !result.broken &&
      !result.overflow &&
      !result.locked
    )
      lines.push(t.allDone);
    for (const [index, row] of rows.entries()) {
      const value =
        row.kind === "counter"
          ? String(row.value ?? 0) + (row.target ? "/" + row.target : "")
          : (row.amount ?? (typeof row.value === "string" ? row.value : ""));
      const line = [
        row.done ? "✓" : "",
        index === 0 && query.view === "pending" && row.from?.order ? t.startWith : "",
        row.title,
        row.priority ? "★ " + row.priority : "",
        value,
        row.unit,
        ...row.properties.map((field) => field.title + " " + propertyValue(field)),
        row.from?.order && t.recency(row.age),
        row.suggested ? t.suggested : "",
      ]
        .filter(Boolean)
        .join(" ");
      if (lines.join(" · ").length + line.length > 360) {
        lines.push("+" + (rows.length - index));
        break;
      }
      lines.push(line);
    }
  }
  return lines.join(" · ");
}

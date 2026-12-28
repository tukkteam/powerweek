import type { Doc } from "@tukkteam/modules";
import { DayKeySchema, dayKeyOf, weekDates } from "@tukkteam/modules/week";
import { z } from "zod";
import type { Locale } from "@/lib/i18n/config";
import { factsFor, type Entries } from "@/lib/plan-api";
import { isCustom, StateSchema } from "@/modules/custom/definition";
import { copy } from "@/modules/custom/messages";
import { measure } from "@/modules/custom/program";
import { bindFeeds } from "@/modules/connections";
import { kernelFor } from "@/modules/registry";

export const Report = z.strictObject({
  op: z.literal("modules.report"),
  module: z.string().refine(isCustom),
  day: DayKeySchema.optional(),
  view: z.enum(["pending", "summary", "all"]).default("summary"),
});

/** The model chooses a query. Only PowerWeek sees the user's dated answers. */
export function report(
  doc: Doc,
  query: z.infer<typeof Report>,
  lang: Locale,
  today: string,
  entries: Entries,
) {
  const registry = kernelFor(doc);
  const id = query.module;
  if (!registry.get(id))
    return lang === "es" ? "No encuentro ese módulo." : "I couldn't find that module.";
  const data = StateSchema.parse(doc.modules[id]!.data);
  const dates = weekDates(today);
  const day = query.day ?? dayKeyOf(today);
  const t = copy[lang];
  const read = factsFor(entries, dates);
  const feed = bindFeeds(doc, read).get(id)!;
  const result = measure(data, day, feed, (d, key) => read(id, d, key));
  const name = registry.look(id, doc, lang).name;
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

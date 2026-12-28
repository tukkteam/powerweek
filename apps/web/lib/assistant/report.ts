import type { Doc } from "@tukkteam/modules";
import { DayKeySchema, dayKeyOf, weekDates } from "@tukkteam/modules/week";
import { z } from "zod";
import type { Locale } from "@/lib/i18n/config";
import { entryKey, type Entries } from "@/lib/plan-api";
import { isCustom, StateSchema } from "@/modules/custom/definition";
import { copy } from "@/modules/custom/messages";
import { measure } from "@/modules/custom/program";
import { kernelFor, sourceFeed } from "@/modules/registry";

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
  const feed = sourceFeed(doc, data.source, (d, key) =>
    entries.get(entryKey(dates[d], "fuel", key)),
  );
  const result = measure(data, day, feed, (d, key) => entries.get(entryKey(dates[d], id, key)));
  const name = registry.look(id, doc, lang).name;
  const lines = [
    name,
    data.metric && t[data.metric.op],
    result.score + (result.unit ? " " + result.unit : ""),
    result.missing.length && t.unmapped + " " + result.missing.length,
    result.pending && t.pending + " " + result.pending,
    result.locked && t.waiting + " " + result.locked,
  ].filter(Boolean);
  if (query.view !== "summary") {
    const rows = result.rows.filter((row) => query.view === "all" || !row.done);
    if (
      query.view === "pending" &&
      !rows.length &&
      result.rows.length &&
      !result.missing.length &&
      !result.pending &&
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
        row.title,
        value,
        row.unit,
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

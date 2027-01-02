import type { Doc } from "@tukkteam/modules";
import {
  DAY_KEYS,
  dayKeyOf,
  weekDates,
  spanOf,
  spanProgress,
  zonedMinutes,
} from "@tukkteam/modules/week";
import { getDictionary, type Locale } from "@/lib/i18n";
import {
  factsFor,
  fetchBests,
  fetchEntries,
  readPlan,
  type Db,
  type Entries,
} from "@/lib/plan-api";
import { agenda, fuel, habits, kernel, notes, train } from "@/modules";
import { definitions, practiceSources, recordSources } from "@/modules/connections";
import { isCustom } from "@/modules/custom/definition";
import { messages as meals } from "@/modules/fuel/messages";
import { MEAL_SLOTS, eatenKey, mealSlots, pickKey } from "@/modules/fuel/module";
import { amountOf, habitsOn, isDone } from "@/modules/habits/module";
import { messages as training } from "@/modules/train/messages";
import { WORKOUT_DONE } from "@/modules/train/module";
import { MOVES, matchMove } from "@/modules/train/moves";
import { report, type Report } from "./report";

type Query = ReturnType<typeof Report.parse>;

export function nativeReport(
  doc: Doc,
  query: Query,
  lang: Locale,
  today: string,
  entries: Entries,
  currentDate = today,
  minutes: number | null = null,
) {
  const { module: id, view } = query;
  const day = query.day ?? dayKeyOf(today);
  const dates = weekDates(today);
  const read = factsFor(entries, dates);
  const historical = query.version !== undefined || dates[day] < currentDate;
  const lines: string[] = [];
  const dict = getDictionary(lang);
  if (kernel.unreadable(doc).has(id)) return dict.errors.outdated;
  const add = (done: boolean | undefined, ...parts: (string | number | undefined)[]) => {
    if (view === "pending" && done) return;
    const line = parts.filter((p) => p !== undefined && p !== "").join(" · ");
    if (query.item && !line.toLowerCase().includes(query.item.toLowerCase())) return;
    lines.push((done === undefined ? "" : done ? "✓ " : "○ ") + line);
  };
  if (id === "agenda") {
    for (const row of kernel.state(doc, agenda).days[day]) {
      const span = spanOf(row);
      if (
        view === "pending" &&
        span &&
        (dates[day] < currentDate ||
          (dates[day] === currentDate && spanProgress(span, minutes, "today").state === "past"))
      )
        continue;
      add(
        row.time ? undefined : !!read(id, day, row.id),
        row.time,
        row.endTime,
        row.title,
        row.note,
      );
    }
  } else if (id === "habits") {
    for (const h of habitsOn(kernel.state(doc, habits), day)) {
      const n = amountOf(read(id, day, h.id));
      add(isDone(h, n), h.title, h.target ? `${n}/${h.target}` : undefined, h.unit);
    }
  } else if (id === "notes") {
    const note = kernel.state(doc, notes).days[day];
    if (note) add(undefined, note);
  } else if (id === "train") {
    const row = kernel.state(doc, train).days[day];
    const done = !!read(id, day, WORKOUT_DONE);
    if (historical && done) add(true, dict.chat.trained);
    if (row && !(done && view === "pending"))
      add(
        historical ? undefined : done,
        row.time,
        row.title,
        row.note,
        ...row.exercises.map((e) =>
          [e.name, e.sets, e.reps, e.load, e.note].filter(Boolean).join(" "),
        ),
      );
  } else if (id === "fuel") {
    const state = kernel.state(doc, fuel);
    const slots = mealSlots(state, day);
    for (const slot of MEAL_SLOTS) {
      const plan = slots[slot];
      const eaten = !!read(id, day, eatenKey(slot));
      if (historical && eaten) add(true, meals[lang].slots[slot], dict.chat.eaten);
      if (plan.kind === "empty" || (eaten && view === "pending")) continue;
      const chosen = read(id, day, pickKey(slot));
      const dishes = plan.kind === "fixed" ? plan.meals : plan.options;
      const selection = plan.kind === "options" ? dishes.find((o) => o.id === chosen) : undefined;
      add(
        historical ? undefined : eaten,
        meals[lang].slots[slot],
        state.days[day].times?.[slot],
        selection ? dict.chat.picked + ": " + selection.title : undefined,
        dishes.map((d) => [d.title, d.note].filter(Boolean).join(" ")).join(" / "),
      );
    }
  }
  return [
    kernel.look(id, doc, lang).name + " · " + dates[day],
    ...(lines.length ? lines : [dict.chat.emptyReport]),
  ].join("\n");
}

// These reads use the caller's RLS client, never a provider tool or a service key.
export async function resolveReport(db: Db, doc: Doc, query: Query, lang: Locale, today: string) {
  const dict = getDictionary(lang);
  if (query.module === "profile") {
    const { data, error } = await db
      .from("profiles")
      .select("display_name, locale, time_zone")
      .maybeSingle();
    if (error) return null;
    return data
      ? [data.display_name, data.locale, data.time_zone].filter(Boolean).join(" · ")
      : dict.chat.emptyReport;
  }
  if (query.module === "revisions") {
    const { data, error } = await db
      .from("plan_revisions")
      .select("version, created_at")
      .order("version", { ascending: false })
      .limit(10);
    if (error) return null;
    return (
      data.map((r) => `#${r.version} · ${r.created_at.slice(0, 10)}`).join("\n") ||
      dict.chat.emptyReport
    );
  }
  if (query.module === "moves") {
    const t = training[lang],
      term = query.item?.toLowerCase() ?? "";
    const match = matchMove(term);
    return (
      MOVES.map((m) => ({
        m,
        line: [m.name, t.equipment[m.equipment], ...m.primary.map((k) => t.muscles[k])].join(" · "),
      }))
        .filter(
          ({ m, line }) =>
            m === match ||
            [line, m.slug, m.equipment, ...m.primary].join(" ").toLowerCase().includes(term),
        )
        .map(({ line }) => line)
        .join("\n") || dict.chat.emptyReport
    );
  }
  if (query.version !== undefined) {
    const { data, error } = await db
      .from("plan_revisions")
      .select("doc")
      .eq("version", query.version)
      .maybeSingle();
    if (error) return null;
    if (!data) return dict.chat.emptyReport;
    doc = readPlan(data.doc);
  }
  const date = query.date ?? today;
  const week = weekDates(date);
  const custom = isCustom(query.module);
  const [entries, bests] = await Promise.all([
    fetchEntries(db, week.mon, week.sun, custom ? practiceSources(doc) : []),
    query.view === "history" && custom
      ? fetchBests(db, week.mon, recordSources(doc, query.module))
      : undefined,
  ]);
  if (!entries) return null;
  let minutes: number | null = null;
  if (query.module === "agenda" && query.view === "pending") {
    const { data, error } = await db.from("profiles").select("time_zone").maybeSingle();
    if (error || !data) return null;
    minutes = zonedMinutes(data.time_zone);
  }
  const shared = custom && definitions(doc).get(query.module)?.period === "week";
  const days = query.week ? (shared ? ["mon" as const] : DAY_KEYS) : [query.day ?? dayKeyOf(date)];
  if (custom && !query.week && !query.date && query.version === undefined)
    return report(doc, query, lang, today, entries, bests);
  const lines = days.map((day) => {
    const daily = { ...query, day };
    return custom
      ? `${week[day]} · ${report(doc, daily, lang, date, entries, bests)}`
      : nativeReport(doc, daily, lang, date, entries, today, minutes);
  });
  const historical = query.version !== undefined || days.some((day) => week[day]! < today);
  return [historical ? dict.chat.template : "", ...lines].filter(Boolean).join("\n\n");
}

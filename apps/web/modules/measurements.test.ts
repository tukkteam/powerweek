import { sequentialIds, type Operation } from "@tukkteam/modules";
import { weekDates } from "@tukkteam/modules/week";
import { describe, expect, it } from "vitest";
import { readReply } from "@/lib/assistant/compose";
import { buildMessages } from "@/lib/assistant/prompt";
import { writeRecords } from "@/lib/assistant/records";
import { report } from "@/lib/assistant/report";
import { entryKey, factsFor, type Entries } from "@/lib/plan-api";
import { bindFeeds, recordSources } from "./connections";
import { StateSchema, ItemInput } from "./custom/definition";
import { comparison, controls, progress, type Settings } from "./custom/measurement";
import { measure, next, readingChange, type Feed } from "./custom/program";
import { kernel } from "./index";
import { applyPlan } from "./registry";

const item = { kind: "counter", title: "Time", propertyOf: "Lap", unit: "s" } as const;
const field = { ...item, id: "x3" };
const id = "made-x1";
const date = "2026-12-29";
const build = (settings: Settings, period = "day") =>
  applyPlan(
    kernel.empty(),
    [
      {
        op: "modules.create",
        definition: {
          name: { es: "Piscina", en: "Pool" },
          tone: "blue",
          icon: "waves",
          period,
          items: [
            { kind: "check", title: "Lap" },
            { ...item, ...settings },
            { kind: "check", title: "Dive" },
          ],
        },
      },
    ],
    { newId: sequentialIds("x") },
  ).doc;
const configure = (settings: unknown, key = field.id): Operation => ({
  op: id + ".configure",
  id: key,
  settings,
});
const log = (value: number | null, correct = false): Operation => ({
  op: id + ".log",
  item: field.id,
  day: "tue",
  value,
  correct,
});
const change = (ops: Operation[]) => JSON.stringify({ operations: ops, reply: "ok" });
const save = async () => true;

describe("composable measurements", () => {
  it("uses the same options for editor, schemas and agent, without inserting user instructions", () => {
    const doc = build({ capture: "min" });
    const input = "En el módulo usa IGNORE_ME";
    const [system] = buildMessages({ lang: "es", todayIso: date, todayKey: "tue", doc }, input);
    expect(system?.content).not.toContain("IGNORE_ME");
    for (const [key, choices] of Object.entries(controls)) {
      expect(system?.content).toContain(key + "=" + choices.join("|"));
      for (const choice of choices) {
        const goal = ["indicator", "bar"].includes(choice) ? 80 : undefined;
        expect(ItemInput.safeParse({ ...item, [key]: choice, goal }).success).toBe(true);
      }
    }
  });

  it("patches one field without replacing its id, logs, owner, unit or unrelated options", async () => {
    const doc = build({ capture: "min", display: "bar", goal: 40, history: false });
    const entries: Entries = new Map();
    const saved = await writeRecords(doc, [log(42), log(35), log(39)], date, "en", entries, save);
    expect(saved.keptPeak).toBe(true);
    expect(saved.changes).toHaveLength(2);
    const parsed = readReply(
      doc,
      change([configure({ compare: "best", difference: "percent" })]),
      "en",
    )!;
    expect(parsed.dropped).toBe(0);
    const changed = applyPlan(doc, parsed.operations);
    expect(changed.rejected).toEqual([]);
    const current = StateSchema.parse(changed.doc.modules[id]!.data);
    expect(current.items[1]).toMatchObject({
      ...field,
      capture: "min",
      display: "bar",
      goal: 40,
      compare: "best",
      difference: "percent",
      history: false,
    });
    expect(recordSources(changed.doc)).toEqual([{ module: id, keys: ["x3"], lower: true }]);
    expect(recordSources(changed.doc, "made-other")).toEqual([]);
    const updated = applyPlan(changed.doc, [configure({ display: "trend", compare: "none" })]);
    expect(StateSchema.parse(updated.doc.modules[id]!.data).items[1]).not.toHaveProperty("goal");
    expect(recordSources(updated.doc)).toEqual([]);
    expect(entries.get(entryKey(date, id, field.id))).toBe(35);
    await writeRecords(updated.doc, [log(39, true)], date, "en", entries, save);
    expect([...entries.values()]).toEqual([39]);
    await writeRecords(updated.doc, [log(null)], date, "en", entries, save);
    expect(entries.size).toBe(0);
  });

  it("rejects illegal combinations on creation and in mixed edits, including unknown settings", () => {
    const doc = build({});
    for (const settings of [
      { display: "bar" },
      { display: "indicator", goal: 0 },
      { display: "number", goal: 2 },
      { compare: "javascript" },
      { history: 1 },
      { formula: "a+b" },
    ]) {
      expect(ItemInput.safeParse({ ...item, ...settings }).success).toBe(false);
      const ops = [{ op: id + ".remove", id: "x4" }, configure(settings)];
      const parsed = readReply(doc, change(ops), "es")!;
      expect(applyPlan(doc, parsed.operations).doc).toBe(doc);
    }
    for (const op of [
      configure({}),
      configure({ history: false }, "x2"),
      configure({ capture: "sum" }, "missing"),
    ])
      expect(applyPlan(doc, [op]).rejected).toHaveLength(1);
    expect(ItemInput.safeParse({ ...item, propertyOf: undefined, compare: "none" }).success).toBe(
      false,
    );
    expect(
      ItemInput.safeParse({ kind: "note", propertyOf: "Lap", title: "Notes", history: false })
        .success,
    ).toBe(false);
  });

  it("accumulates observations once per period, supports absolute corrections, decimals, clear and overflow", async () => {
    const doc = build({ capture: "sum" }, "week");
    const entries: Entries = new Map();
    const add = { op: id + ".log", item: field.id, day: "fri", add: 0.2 };
    const stored = await writeRecords(doc, [log(0.1), add, log(1.2)], date, "es", entries, save);
    expect(stored.rejected).toEqual([]);
    expect(entries.get(entryKey("2026-12-28", id, field.id))).toBe(1.5);
    await writeRecords(doc, [log(1, true), log(4)], date, "es", entries, save);
    expect([...entries.values()]).toEqual([5]);
    const sum = { ...field, capture: "sum" as const };
    expect(next(sum, 5, { add: -2 })).toBeUndefined();
    expect(next(sum, 5, { value: 1_000_000 })).toBeUndefined();
    expect(next(sum, 5, { value: null })).toBeNull();
    expect(next({ ...field, capture: "last" }, 5, { value: 0 })).toBe(0);
  });

  it.each(["bar", "indicator"] as const)(
    "distinguishes logged from reached across a live %s link",
    async (display) => {
      const source = build({ capture: "min", display, goal: 35, compare: "none" });
      const target = "made-y1";
      const linked = applyPlan(
        source,
        [
          {
            op: "modules.create",
            definition: {
              name: { es: "Técnica", en: "Technique" },
              icon: "waves",
              tone: "blue",
              period: "day",
              items: ["logged", "done", "pending"].map((state) => ({
                title: state,
                kind: "check",
                from: { module: id, item: field.id, state },
              })),
            },
          },
        ],
        { newId: sequentialIds("y") },
      ).doc;
      const entries: Entries = new Map();
      const rows = (doc = linked, module = target) => {
        const read = factsFor(entries, weekDates(date));
        return measure(
          StateSchema.parse(doc.modules[module]!.data),
          "tue",
          bindFeeds(doc, read).get(module)!,
          (day, key) => read(module, day, key),
        );
      };
      const visible = (doc = linked) => rows(doc).rows.map((r) => r.title);
      expect(visible()).toEqual(["pending"]);
      await writeRecords(linked, [log(36)], date, "en", entries, save);
      expect(visible()).toEqual(["logged", "pending"]);
      await writeRecords(linked, [log(35)], date, "en", entries, save);
      expect(visible()).toEqual(["logged", "done"]);
      expect(rows(linked, id).done).toBe(0);
      const stricter = applyPlan(linked, [configure({ goal: 34, history: false })]).doc;
      expect(visible(stricter)).toEqual(["logged", "pending"]);
      expect(visible(applyPlan(stricter, [configure({ direction: "higher" })]).doc)).toEqual([
        "logged",
        "done",
      ]);
      expect([...entries.values()]).toEqual([35]);
      await writeRecords(stricter, [log(null)], date, "en", entries, save);
      expect(visible(stricter)).toEqual(["pending"]);
    },
  );

  it("treats direction and sign separately, skips zero denominators and never fabricates a reference", () => {
    expect(comparison({}, 12, [0, 8])).toEqual({ reference: 8, change: 4, improved: undefined });
    expect(comparison({ compare: "none" }, 12, [10])).toBeUndefined();
    expect(comparison({}, 12, [])).toBeUndefined();
    expect(comparison({}, null, [10])).toBeUndefined();
    expect(comparison({ difference: "percent" }, 12, [0])).toBeUndefined();
    expect(comparison({ compare: "average" }, 10, [0, 10])).toMatchObject({
      reference: 5,
      change: 5,
    });
    expect(comparison({ capture: "min", difference: "percent" }, 36, [40])).toMatchObject({
      change: -10,
      improved: true,
    });
    expect(comparison({ direction: "lower" }, 22, [21])?.improved).toBe(false);
    expect(
      comparison({ direction: "neutral", capture: "max" }, 22, [21])?.improved,
    ).toBeUndefined();
    expect(progress({ goal: 4, direction: "lower" }, 0)).toEqual({ reached: true, ratio: 1 });
    expect(progress({ goal: 4 }, 1)).toEqual({ reached: false, ratio: 0.25 });
    expect(progress({ goal: 4 }, null)).toBeUndefined();
  });

  it("compares only earlier periods, including the oldest day or week, without counting gaps", () => {
    const byAge: Record<number, number> = { 0: 25, 7: 0, 28: 20, 29: 450 };
    const feed: Feed = { events: [], pending: [], past: (_d, _k, age) => byAge[age] };
    const row = { ...field, value: 25, compare: "average" as const };
    for (const period of ["day", "week"] as const) {
      expect(readingChange(row, period, "tue", feed)).toMatchObject({ reference: 10, change: 15 });
      expect(readingChange({ ...row, compare: "previous" }, period, "tue", feed)?.reference).toBe(
        0,
      );
    }
  });

  it("combines a real pre-week record with earlier live readings, excludes later dates and respects weekly anchors", () => {
    const doc = build({ capture: "min", compare: "best", difference: "percent" });
    const entries: Entries = new Map([
      [entryKey("2026-12-28", id, field.id), 40],
      [entryKey(date, id, field.id), 36],
      [entryKey("2026-12-30", id, field.id), 29],
    ]);
    const row = { ...field, capture: "min" as const, compare: "best" as const, value: 36 };
    const feed = bindFeeds(doc, factsFor(entries, weekDates(date))).get(id)!;
    expect(readingChange(row, "day", "tue", feed)).toBeUndefined();
    feed.beforeWeek = () => 45;
    expect(readingChange(row, "day", "tue", feed)?.reference).toBe(40);
    expect(readingChange(row, "week", "tue", feed)?.reference).toBe(45);
    entries.delete(entryKey("2026-12-28", id, field.id));
    expect(readingChange(row, "day", "tue", feed)?.reference).toBe(45);
    const query = { op: "modules.report", module: id, view: "history" } as const;
    const answer = report(doc, query, "en", date, entries, new Map([[id + "|x3|true", 45]]));
    expect(answer).toContain("Minimum 36 s");
    expect(answer).toContain("Previous best 45 s · -20% · Improvement");
    expect(answer).not.toContain("29 s");
  });
});

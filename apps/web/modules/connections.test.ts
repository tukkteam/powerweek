import { sequentialIds, type Doc, type Operation } from "@tukkteam/modules";
import { checkModule } from "@tukkteam/modules/testing";
import { weekDates, type DayKey } from "@tukkteam/modules/week";
import { describe, it, expect } from "vitest";
import { readReply } from "@/lib/assistant/compose";
import { buildMessages } from "@/lib/assistant/prompt";
import { report } from "@/lib/assistant/report";
import { writeRecords } from "@/lib/assistant/records";
import { entryKey, factsFor, type Entries } from "@/lib/plan-api";
import { locales } from "@/lib/i18n/config";
import { bindFeeds, catalog, definitions, graph, practiceSources } from "./connections";
import { StateSchema, type Definition } from "./custom/definition";
import { measure } from "./custom/program";
import { createAppKernel, kernel } from "./index";
import { applyPlan, kernelFor } from "./registry";
import { week } from "./test-kit";

type Items = Definition["items"];
const today = "2026-12-28";
const a = "made-a1",
  b = "made-b1",
  c = "made-c1";
function op(prefix: string, items: Items, period = "day"): Operation {
  return {
    op: "modules.create",
    definition: {
      name: { es: "Tarjeta " + prefix, en: "Card " + prefix },
      tone: "teal",
      icon: "music",
      period,
      items,
    },
  };
}
function add(doc: Doc, prefix: string, items: Items, period = "day") {
  const next = applyPlan(doc, [op(prefix, items, period)], { newId: sequentialIds(prefix) });
  expect(next.rejected).toEqual([]);
  return next.doc;
}
function edit(doc: Doc, operations: Operation[]) {
  const result = applyPlan(doc, operations);
  expect(result.rejected).toEqual([]);
  return result.doc;
}
function view(doc: Doc, id: string, entries: Entries = new Map(), day: DayKey = "mon") {
  const read = factsFor(entries, weekDates(today));
  const feed = bindFeeds(doc, read).get(id)!;
  return measure(StateSchema.parse(doc.modules[id]!.data), day, feed, (d, key) => read(id, d, key));
}
const songs = () =>
  add(kernel.empty(), "a", [
    { kind: "check", title: "Bruma", priority: 5 },
    { kind: "check", title: "Faro", priority: 2 },
    { kind: "check", title: "Sur", priority: 3 },
  ]);
const practice = () =>
  add(songs(), "b", [
    {
      kind: "counter",
      title: "Ensayar",
      target: 20,
      unit: "min",
      from: { module: a, mode: "each", order: "practice" },
    },
  ]);
const chain = () =>
  add(practice(), "c", [
    { kind: "check", title: "Grabar", from: { module: b, mode: "each", state: "done" } },
  ]);
const log = (id: string, item: string, value?: number | boolean | string | null) => ({
  op: id + ".log",
  item,
  day: "mon",
  value,
});

describe("live connections", () => {
  it("binds by identity after reload, rename, hide, add and removal", () => {
    let doc = chain();
    for (const id of [a, b, c])
      expect(checkModule(kernelFor(doc).get(id)!, { locales, kernel: createAppKernel })).toEqual(
        [],
      );
    const entries: Entries = new Map([[entryKey(today, b, "b2:a2"), 20]]);
    expect(view(doc, c, entries).rows.map((r) => r.title)).toEqual(["Bruma"]);
    doc = edit(doc, [
      { op: "look.set", module: a, name: "Mi música" },
      { op: "layout.remove", module: a },
      { op: a + ".put", id: "a2", item: { title: "Duna", kind: "check" } },
      { op: a + ".put", item: { title: "Tarde", kind: "check" } },
      { op: a + ".remove", id: "a3" },
    ]);
    // Applying a module operation makes it visible again. Hide it on purpose.
    doc = applyPlan(doc, [{ op: "layout.remove", module: a }]).doc;
    const saved = kernel.read(JSON.parse(JSON.stringify(doc)))!;
    expect(catalog(saved).find((p) => p.id === a)?.name.en).toBe("Mi música");
    expect(view(saved, b, entries).rows.map((r) => r.title)).toEqual(["Sur", "Tarde", "Duna"]);
    expect(view(saved, c, entries).rows[0]).toMatchObject({ key: "c2:b2:a2", title: "Duna" });
    expect(view(saved, c, entries, "tue").rows).toHaveLength(0);
    expect(view(saved, c).rows).toHaveLength(0);
    const messages = buildMessages(
      { doc: saved, todayIso: today, todayKey: "mon", lang: "es" },
      "Recomiéndame una canción",
    );
    expect(messages[1]!.content).toContain('"id":"made-a1","name":"Mi música"');
    expect(messages[1]!.content).not.toContain("Duna");
    expect(messages[0]!.content).toContain('"mode":"each"');
  });
  it("ranks by idle days across a week boundary, then by difficulty", () => {
    const doc = chain();
    const entries: Entries = new Map([
      [entryKey("2026-12-27", b, "b2:a2"), 5],
      [entryKey("2026-12-18", b, "b2:a3"), 20],
      [entryKey("2026-11-25", b, "b2:a4"), 20],
    ]);
    expect(practiceSources(doc)).toEqual([b]);
    expect(view(doc, b, entries).rows.map((r) => [r.title, r.age])).toEqual([
      ["Sur", undefined],
      ["Faro", 10],
      ["Bruma", 1],
    ]);
    const reply = report(
      doc,
      { op: "modules.report", module: b, view: "pending" },
      "es",
      today,
      entries,
    );
    expect(reply).toContain("Hace 10 días");
    expect(reply).toContain("Empieza por Sur ★ 3");
    expect(reply.indexOf("Sur")).toBeLessThan(reply.indexOf("Faro"));
  });
  it("logs by actual song, unlocks once saved, and never writes to the original", async () => {
    const doc = chain();
    const entries: Entries = new Map();
    const ops = [log(b, "Bruma", 20), log(c, "Bruma", true), log(c, "Faro", true)];
    const result = await writeRecords(doc, ops, today, "es", entries, async () => true);
    expect(result.rejected).toMatchObject([{ index: 2, reason: "not_found" }]);
    expect([...entries.keys()]).toEqual([
      entryKey(today, b, "b2:a2"),
      entryKey(today, c, "c2:b2:a2"),
    ]);
    expect(view(doc, c, entries).done).toBe(1);
    expect(view(doc, a, entries).done).toBe(0);
    const failed = await writeRecords(
      doc,
      ops,
      today,
      "es",
      new Map(),
      async (e) => e.module !== b,
    );
    expect(failed.changes).toEqual([]);
    expect(failed.rejected).toHaveLength(3);
  });
  it("combines several sources, filters choices and sums only matching units, read-only", () => {
    const doc = add(
      add(
        practice(),
        "c",
        [{ kind: "choice", title: "Estilo", options: ["Jazz", "Rock"] }],
        "week",
      ),
      "d",
      [
        {
          kind: "counter",
          title: "Total",
          target: 30,
          unit: "min",
          from: { module: b, mode: "sum" },
        },
        { kind: "check", title: "Mezclar", after: "Total" },
        { kind: "check", title: "Improvisar", from: { module: c, item: "c2", equals: "Jazz" } },
        { kind: "note", title: "Balance", from: { module: b, min: 20 } },
      ],
      "week",
    );
    const d = "made-d1";
    const entries: Entries = new Map<string, string | number>([
      [entryKey(today, c, "c2"), "Jazz"],
      [entryKey(today, b, "b2:a2"), 20],
      [entryKey("2026-12-29", b, "b2:a2"), 10],
    ]);
    const result = view(doc, d, entries, "sat");
    expect(result.rows.map((r) => r.title)).toEqual(["Total", "Mezclar", "Improvisar", "Balance"]);
    expect(result.rows[0]!.value).toBe(30);
    expect(
      kernelFor(doc, factsFor(entries, weekDates(today))).resolveRecords(
        doc,
        [log(d, "Total", 99)],
        { get: () => undefined },
      ).rejected[0]?.reason,
    ).toBe("invalid");
    expect(
      applyPlan(doc, [
        op("e", [{ kind: "counter", title: "X", unit: "BPM", from: { module: b, mode: "sum" } }]),
      ]).doc,
    ).toBe(doc);
    entries.delete(entryKey(today, c, "c2"));
    expect(view(doc, d, entries).rows).toHaveLength(3);
  });
});

describe("connection boundaries", () => {
  it("normalises omitted optional filters on model output while enforcing a card-level goal", () => {
    const root = practice();
    const operation = op(
      "c",
      [{ kind: "counter", title: "Total", unit: "min", from: { module: b, mode: "sum" } }],
      "week",
    );
    const definition = operation.definition as Definition;
    definition.metric = { op: "sum", goal: 90, unit: "min" };
    const from = definition.items[0]!.from!;
    const testReply = (extra: object) =>
      readReply(
        root,
        JSON.stringify({ operations: [operation], reply: "ok" }, (key, value) =>
          key === "from" ? { ...from, ...extra } : value,
        ),
        "es",
      )!;
    expect(testReply({ module: null }).invalidCreation).toBe(true);
    expect(testReply({ other: null }).invalidCreation).toBe(true);
    const good = testReply({ group: null, item: null });
    expect(good.operations).toEqual([operation]);
    const created = applyPlan(root, good.operations, { newId: sequentialIds("c") });
    const doc = add(created.doc, "d", [
      { kind: "check", title: "Close", from: { module: c, state: "done" } },
    ]);
    const entries: Entries = new Map();
    const key = entryKey(today, b, "b2:a2");
    expect(view(doc, "made-d1", entries).rows).toHaveLength(0);
    entries.set(key, 89);
    expect(view(doc, "made-d1", entries).rows).toHaveLength(0);
    entries.set(key, 90);
    expect(view(doc, "made-d1", entries).rows).toHaveLength(1);
    const put = readReply(
      doc,
      JSON.stringify({
        operations: [
          {
            op: c + ".put",
            item: { kind: "note", title: "Read", from: { module: a, group: null } },
          },
        ],
      }),
      "en",
    );
    expect(put?.operations).toHaveLength(1);
  });
  it("supports all five built-ins, without copying private notes into signals", () => {
    const initial = week((w) => {
      w.agenda.days.mon.push({ id: "trip", title: "Viaje" });
      w.fuel.days.mon.meals.push({ id: "dish", title: "Arroz", slot: "lunch" });
      w.train.days.mon = { title: "Cardio", exercises: [] };
      w.notes.days.mon = "private text";
    });
    const withHabit = edit(initial, [{ op: "habits.add", title: "Agua", unit: "ml", target: 8 }]);
    const habit = catalog(withHabit).find((p) => p.id === "habits")!.fields[0]!;
    const doc = add(withHabit, "a", [
      { title: "Plan", kind: "check", from: { module: "agenda", mode: "each", state: "pending" } },
      { title: "Lavar", kind: "check", from: { module: "fuel", state: "done" } },
      { title: "Estirar", kind: "check", from: { module: "train", state: "done" } },
      { title: "Revisar", kind: "check", from: { module: "notes", state: "logged" } },
      {
        title: "Total",
        kind: "counter",
        unit: "ml",
        from: { module: "habits", item: habit.id, mode: "sum" },
      },
    ]);
    const entries: Entries = new Map<string, boolean | number>([
      [entryKey(today, "fuel", "eaten:lunch"), true],
      [entryKey(today, "train", "workout"), true],
      [entryKey(today, "habits", habit.id), 6],
    ]);
    const rows = view(doc, a, entries).rows;
    expect(rows.map((r) => r.title)).toEqual(["Viaje", "Lavar", "Estirar", "Revisar", "Total"]);
    expect(rows.at(-1)?.value).toBe(6);
    expect(JSON.stringify([...bindFeeds(doc).get(a)!.links!.inputs.values()])).not.toContain(
      "private text",
    );
    entries.set(entryKey(today, "agenda", "trip"), true);
    expect(view(doc, a, entries).rows).toHaveLength(4);
  });
  it("prevents self links, longer cycles and links to other plans even in batches", () => {
    const doc = chain();
    for (const source of [a, b, c, "made-other", "unknown", "../foo"]) {
      const result = applyPlan(doc, [
        { op: a + ".put", item: { title: "Cycle", kind: "note", from: { module: source } } },
      ]);
      expect(result.doc).toBe(doc);
      expect(result.rejected.length).toBeGreaterThan(0);
    }
    const two = add(songs(), "b", [{ kind: "check", title: "X" }]);
    const rejected = applyPlan(two, [
      { op: a + ".put", item: { title: "Here", kind: "check", from: { module: b } } },
      { op: b + ".put", item: { title: "Back", kind: "check", from: { module: a } } },
    ]);
    expect(rejected.doc).toBe(two);
    expect(rejected.changes).toEqual([]);
    expect(
      applyPlan(doc, [op("d", [{ title: "X", kind: "check", from: { module: "made-other" } }])])
        .doc,
    ).toBe(doc);
    expect(
      graph(doc)
        .allowed(a)
        .some((p) => [a, b, c].includes(p.id)),
    ).toBe(false);
  });
  it("fails closed on saved cycles, missing sources and unknown versions", () => {
    const doc = chain();
    const raw = JSON.parse(JSON.stringify(doc));
    raw.modules[a].data.items[0].from = { module: c };
    expect(view(kernel.read(raw)!, c).broken).toBe(true);
    raw.modules[a].v = 99;
    expect(view(kernel.read(raw)!, b).broken).toBe(true);
    delete raw.modules[a];
    const missing = kernel.read(raw)!;
    expect(view(missing, b).rows).toEqual([]);
    expect(view(missing, c).broken).toBe(true);
    expect(
      report(missing, { op: "modules.report", module: c, view: "pending" }, "es", today, new Map()),
    ).toContain("Enlace no disponible");
  });
  it("protects pinned fields and refuses incompatible types", () => {
    const doc = add(songs(), "b", [{ title: "Y", kind: "check", from: { module: a, item: "a2" } }]);
    expect(applyPlan(doc, [{ op: a + ".remove", id: "a2" }]).doc).toBe(doc);
    for (const from of [
      { module: a, item: "bad" },
      { module: a, equals: "Jazz" },
      { module: a, min: 10 },
      { module: a, eval: "x" },
      { module: a, mode: "run" },
    ]) {
      const result = applyPlan(doc, [{ op: b + ".put", item: { kind: "note", title: "Z", from } }]);
      expect(result.doc).toBe(doc);
    }
  });
  it("caps expansion and never presents a partial upstream list as a complete result", () => {
    const doc = add(
      add(
        songs(),
        "b",
        Array(30).fill({ kind: "check", title: "Check", from: { module: a, mode: "each" } }),
      ),
      "c",
      [{ kind: "check", title: "Run", from: { module: b, mode: "each" } }],
    );
    expect(view(doc, b).overflow).toBe(true);
    expect(view(doc, b).rows).toHaveLength(64);
    expect(view(doc, c).broken).toBe(true);
    expect(view(doc, c).rows).toEqual([]);
  });
  it("a weekly signal contributes once to a weekly sum, and is visible on each day", () => {
    const doc = add(
      add(
        add(kernel.empty(), "a", [{ kind: "counter", title: "Cost", unit: "EUR" }], "week"),
        "b",
        [{ kind: "counter", unit: "EUR", title: "Week", from: { module: a, mode: "sum" } }],
        "week",
      ),
      "c",
      [{ kind: "check", title: "Stop", from: { module: b, min: 10 } }],
    );
    const entries: Entries = new Map([[entryKey(today, a, "a2"), 12]]);
    expect(view(doc, b, entries).score).toBe("12");
    expect(view(doc, c, entries, "sun").rows[0]!.title).toBe("Stop");
    expect(definitions(doc).size).toBe(3);
  });
});

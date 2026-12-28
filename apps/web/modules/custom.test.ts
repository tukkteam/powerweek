import {
  DocSchema,
  MAX_LAYOUT,
  panelFor,
  sequentialIds,
  type Doc,
  type Operation,
} from "@tukkteam/modules";
import { checkModule } from "@tukkteam/modules/testing";
import { weekLoads } from "@tukkteam/modules/week";
import { describe, expect, it } from "vitest";
import { readReply } from "@/lib/assistant/compose";
import { writeRecords } from "@/lib/assistant/records";
import { report } from "@/lib/assistant/report";
import { entryKey } from "@/lib/plan-api";
import { buildMessages } from "@/lib/assistant/prompt";
import { locales } from "@/lib/i18n/config";
import { dayTimeline, shownModules } from "./board";
import { Create, MAX_CUSTOM, MAX_ITEMS, StateSchema, type Definition } from "./custom/definition";
import { customModule } from "./custom/module";
import { measure, project, emptyFeed, read, next } from "./custom/program";
import { createAppKernel, kernel } from "./index";
import { applyPlan, kernelFor, sourceFeed } from "./registry";
import { week } from "./test-kit";

const reading: Definition = {
  name: { es: "Lectura", en: "Reading" },
  tone: "teal",
  icon: "book-open",
  period: "day",
  items: [{ kind: "counter", title: "Páginas", unit: "páginas", target: 20 }],
};
const music: Definition = {
  name: { es: "Ensayo", en: "Rehearsal" },
  tone: "violet",
  icon: "music",
  period: "day",
  items: [
    { kind: "check", title: "Afinar", time: "16:00", days: ["mon"] },
    { kind: "counter", title: "Escalas", unit: "min", target: 15, group: "Práctica" },
    { kind: "counter", title: "Ritmo", unit: "min", group: "Práctica" },
    { kind: "counter", title: "Tempo", unit: "BPM" },
    { kind: "choice", title: "Repertorio", options: ["Jazz", "Blues"] },
    { kind: "note", title: "Ideas" },
  ],
  metric: { op: "sum", unit: "min", goal: 30 },
};
const shopping: Definition = {
  name: { es: "Compra", en: "Shopping" },
  tone: "orange",
  icon: "shopping-cart",
  period: "week",
  source: "meals",
  items: [
    { kind: "check", title: "Tomate", amount: 1, unit: "ud", when: "Pasta" },
    { kind: "check", title: "Tomates", amount: 2, unit: "uds", when: "Ensalada" },
    { kind: "check", title: "Tomate", amount: 50, unit: "g", when: "Ensalada" },
    { kind: "check", title: "Leche", when: "Batido" },
  ],
};
const create = (definition: unknown): Operation => ({ op: "modules.create", definition });
const id = "made-id1";
const start = (definition: Definition, doc = kernel.empty()) => {
  const result = applyPlan(doc, [create(definition)], { newId: sequentialIds() });
  expect(result.rejected).toEqual([]);
  expect(result.changes).toMatchObject([{ module: "app", kind: "add", label: id }]);
  return result.doc;
};
const state = (doc: Doc) => StateSchema.parse(doc.modules[id]!.data);

describe("personal modules are real week modules", () => {
  it.each([reading, music, shopping])("conforms and round-trips $name.en", (definition) => {
    const doc = start(definition);
    expect(DocSchema.safeParse(doc).success).toBe(true);
    const saved = kernel.read(JSON.parse(JSON.stringify(doc)))!;
    const personal = kernelFor(saved).get(id)!;
    expect(checkModule(personal, { locales, kernel: createAppKernel })).toEqual([]);
    expect(saved).toEqual(doc);
    expect(kernelFor(saved).look(id, doc, "en")).toMatchObject({
      name: definition.name.en,
      icon: definition.icon,
      tone: definition.tone,
    });
    expect(kernelFor(saved).look(id, doc, "es").name).toBe(definition.name.es);
  });
  it("conforms even when the person used an example title for a prerequisite", () => {
    const doc = start({
      ...music,
      items: [
        { kind: "check", title: "Tune" },
        { kind: "check", title: "Play", after: "Tune" },
        { kind: "note", title: "<id or title>" },
      ],
    });
    expect(checkModule(kernelFor(doc).get(id)!, { locales, kernel: createAppKernel })).toEqual([]);
  });
  it("uses the same checked module for each kind, including empty linked lists", () => {
    for (const item of music.items) {
      const built = customModule(id, { ...reading, items: [{ ...item, id: "one" }] });
      expect(checkModule(built, { locales, kernel: createAppKernel })).toEqual([]);
    }
    expect(
      checkModule(kernelFor(start({ ...shopping, items: [] })).get(id)!, {
        locales,
        kernel: createAppKernel,
      }),
    ).toEqual([]);
  });
  it("shows on custom panels too and hides, renames, restores and resizes without deleting", () => {
    const blank = kernel.apply(week(), [
      { op: "layout.remove", module: "train", days: ["mon"] },
    ]).doc;
    const doc = start(reading, blank);
    expect(shownModules(panelFor(doc, "mon"), "es").at(-1)?.t.name).toBe("Lectura");
    const result = applyPlan(doc, [
      { op: "look.set", module: "Reading", name: "Libros" },
      { op: "layout.remove", module: id },
    ]);
    expect(result.rejected).toEqual([]);
    expect(shownModules(result.doc, "es").some((m) => m.module.id === id)).toBe(false);
    const again = applyPlan(result.doc, [
      { op: "layout.add", module: "Libros" },
      { op: "layout.resize", module: id, columns: 3, rows: 5 },
    ]);
    expect(again.rejected).toEqual([]);
    expect(again.doc.layout.find((p) => p.module === id)).toMatchObject({ w: 3, h: 5 });
    expect(again.doc.modules[id]).toEqual(doc.modules[id]);
    expect(kernelFor(blank).get(id)).toBeUndefined();
  });
  it("appears in pulse, timeline and the next assistant request, isolated by plan", () => {
    const doc = start(music);
    const reg = kernelFor(doc);
    expect(weekLoads(reg, doc).mon.count).toBe(6);
    expect(weekLoads(reg, doc).tue.count).toBe(5);
    expect(
      dayTimeline(shownModules(doc, "es"), "mon", "es", () => undefined).markers[0],
    ).toMatchObject({ title: "Afinar", at: 960, pending: true });
    const [system, user] = buildMessages(
      { doc, lang: "es", todayIso: "2026-12-28", todayKey: "mon" },
      "he afinado",
    );
    expect(system?.content).toContain(id + ".log");
    expect(user?.content).toContain("Escalas");
    expect(kernelFor(start(reading)).look(id).name).toBe("Lectura");
    expect(reg.look(id).name).toBe("Ensayo");
  });
  it("applies edits without changing old facts, rejects incompatible fields and removes a single row", () => {
    const doc = start(reading);
    const updated = applyPlan(doc, [
      { op: id + ".put", id: "id2", item: { ...reading.items[0], target: 25 } },
      { op: id + ".put", item: { kind: "note", title: "Opinión" } },
      { op: id + ".metric", metric: { op: "remaining", goal: 25 } },
    ]);
    expect(updated.rejected).toEqual([]);
    expect(state(updated.doc).items[0]).toMatchObject({ id: "id2", target: 25 });
    expect(state(updated.doc).items).toHaveLength(2);
    expect(
      state(applyPlan(updated.doc, [{ op: id + ".remove", id: "id2" }]).doc).items,
    ).toHaveLength(1);
    expect(
      applyPlan(doc, [{ op: id + ".put", item: { kind: "counter", title: "Mal", when: "Pasta" } }])
        .doc,
    ).toBe(doc);
    expect(
      applyPlan(doc, [
        { op: id + ".put", item: { kind: "check", title: "Mal", options: ["Uno", "Dos"] } },
      ]).doc,
    ).toBe(doc);
  });
});

describe("the same program runs on tap and by voice", () => {
  it("accumulates pages by date, including several increments in a request", () => {
    const doc = start(reading);
    const reg = kernelFor(doc);
    const records = reg.parse(
      [10, 5].map((add) => ({ op: id + ".log", item: "Páginas", day: "lunes", add })),
    ).records;
    const result = reg.resolveRecords(doc, records, { get: () => 5 });
    expect(result.writes.map((w) => w.value)).toEqual([15, 20]);
    const a = state(doc);
    expect(measure(a, "mon", emptyFeed, () => 20)).toMatchObject({
      score: "20/20",
      progress: 1,
      done: 1,
    });
    expect(next(a.items[0]!, 19, { add: 1 })).toBe(20);
    expect(next(a.items[0]!, 19, { value: null })).toBeNull();
    expect(next(a.items[0]!, 19, { add: -20 })).toBeUndefined();
    expect(read(a.items[0]!, { amount: 2 })).toBeNull();
  });
  it("tracks repertoire, notes and minutes without adding BPM", () => {
    const doc = start(music);
    const reg = kernelFor(doc);
    const records = music.items.map((row, i) => ({
      op: id + ".log",
      item: row.title,
      day: "mon",
      value: [true, 15, 8, 90, "jazz", "Ir más lento"][i],
    }));
    const { writes, rejected } = reg.resolveRecords(doc, records, { get: () => undefined });
    expect(rejected).toEqual([]);
    const get = (_: string, key: string) => writes.find((w) => w.key === key)?.value;
    const data = state(doc);
    expect(measure(data, "mon", emptyFeed, get)).toMatchObject({ score: "23/30", done: 6 });
    expect(
      measure({ ...data, metric: { op: "average", group: "Práctica" } }, "mon", emptyFeed, get)
        .score,
    ).toBe("11.5");
    expect(
      measure(
        { ...data, metric: { op: "remaining", unit: "min", goal: 30 } },
        "mon",
        emptyFeed,
        get,
      ).score,
    ).toBe("7");
    expect(
      measure({ ...data, metric: { op: "done", group: "Práctica" } }, "mon", emptyFeed, get).score,
    ).toBe("2");
    expect(writes[4]?.value).toBe("Jazz");
    expect(
      reg.resolveRecords(
        doc,
        [
          { ...records[4]!, value: "Rock" },
          { ...records[0]!, day: "tue" },
        ],
        { get: () => undefined },
      ).rejected,
    ).toMatchObject([{ reason: "invalid" }, { reason: "not_found" }]);
  });
  it("binds fixed meals and chosen options, merges only matching units and shares one weekly tick", () => {
    const doc = start(
      shopping,
      week((w) => {
        w.fuel.days.mon.meals.push({ id: "p", slot: "lunch", title: "Pasta" });
        w.fuel.days.tue.menu = {
          dinner: [
            { id: "s", title: "Ensalada" },
            { id: "b", title: "Batido" },
          ],
        };
        w.fuel.days.wed.meals.push({ id: "z", slot: "dinner", title: "Sopa" });
      }),
    );
    const data = state(doc);
    const unpicked = sourceFeed(doc, "meals");
    expect(project(data, "sat", unpicked).pending).toBe(1);
    const daily = { ...data, period: "day" as const };
    expect(project(daily, "mon", unpicked).pending).toBe(0);
    expect(project(daily, "tue", unpicked).pending).toBe(1);
    expect(project(data, "sat", unpicked).rows).toHaveLength(1);
    const salad = sourceFeed(doc, "meals", () => "s");
    const list = project(data, "sat", salad);
    expect(list.rows.map((r) => r.amount)).toEqual([3, 50]);
    expect(list.missing).toEqual(["Sopa"]);
    expect(list.rows[0]!.key).not.toBe(project(data, "wed", unpicked).rows[0]!.key);
    const reg = kernelFor(doc, () => "s");
    const request = reg.parse([{ op: id + ".log", item: data.items[1]!.id, value: true }]);
    expect(request.dropped).toBe(0);
    const { writes } = reg.resolveRecords(doc, request.records, { get: () => undefined });
    expect(writes).toMatchObject([{ module: id, day: "mon", key: list.rows[0]!.key, value: true }]);
    const smoothie = project(
      data,
      "sun",
      sourceFeed(doc, "meals", () => "b"),
    );
    expect(smoothie.rows.map((r) => r.title)).toEqual(["Tomate", "Leche"]);
    expect(
      measure(data, "fri", salad, (day, key) => day === "mon" && key === list.rows[0]!.key).done,
    ).toBe(1);
  });
  it("can buy the ingredients of a just-chosen meal only after the choice is stored", async () => {
    const doc = start(
      shopping,
      week((w) => {
        w.fuel.days.mon.meals.push({ id: "a", title: "Pasta", slot: "lunch" });
        w.fuel.days.tue.menu = {
          dinner: [
            { id: "b", title: "Batido" },
            { id: "s", title: "Ensalada" },
          ],
        };
      }),
    );
    const records = kernelFor(doc).parse([
      { op: "fuel.pick", day: "tue", slot: "dinner", option: "Ensalada" },
      { op: id + ".log", item: "id3", value: true },
    ]).records;
    expect(records).toHaveLength(2);
    const entries = new Map<string, string | boolean>();
    const result = await writeRecords(doc, records, "2026-12-30", "es", entries, async () => true);
    expect(result.rejected).toEqual([]);
    expect(entries.get(entryKey("2026-12-29", "fuel", "pick:dinner"))).toBe("s");
    expect(entries.get(entryKey("2026-12-28", id, "id2-3"))).toBe(true);
    expect(entries.has(entryKey("2026-12-28", id, "id2-1"))).toBe(false);
    const failed = await writeRecords(
      doc,
      records,
      "2026-12-30",
      "es",
      new Map(),
      async ({ module }) => module !== "fuel",
    );
    expect(failed.changes).toEqual([]);
    expect(failed.rejected).toMatchObject([
      { index: 0, reason: "unavailable" },
      { index: 1, reason: "not_found" },
    ]);
  });
  it("can branch on an answer, require a goal, and chain logs in one sentence", () => {
    const definition: Definition = {
      ...music,
      items: [
        { kind: "choice", title: "Estilo", options: ["Jazz", "Rock"] },
        {
          kind: "counter",
          title: "Improvisar",
          after: "Estilo",
          equals: "Jazz",
          unit: "min",
          target: 15,
        },
        { kind: "check", title: "Grabar", after: "Improvisar" },
      ],
    };
    const doc = start(definition);
    const data = state(doc);
    const reg = kernelFor(doc);
    const log = (item: string, value: string | boolean | number) => ({
      op: id + ".log",
      item,
      day: "mon",
      value,
    });
    const { writes, rejected } = reg.resolveRecords(
      doc,
      [
        log("Grabar", true),
        log("Estilo", "Jazz"),
        log("Improvisar", 14),
        log("Grabar", true),
        log("Improvisar", 15),
        log("Grabar", true),
      ],
      { get: () => undefined },
    );
    expect(rejected.map((r) => r.index)).toEqual([0, 3]);
    expect(writes.map((r) => r.value)).toEqual(["Jazz", 14, 15, true]);
    expect(
      measure(data, "mon", emptyFeed, (_, key) => (key === "id2" ? "Rock" : 15)).rows,
    ).toHaveLength(1);
    expect(
      measure(data, "mon", emptyFeed, (_, key) => (key === "id2" ? "Jazz" : 15)).rows,
    ).toHaveLength(3);
    const renamed = applyPlan(doc, [
      { op: id + ".put", id: "id2", item: { ...definition.items[0], title: "Género" } },
    ]);
    expect(state(renamed.doc).items[1]!.after).toBe("Género");
    expect(applyPlan(doc, [{ op: id + ".remove", id: "id2" }]).doc).toBe(doc);
    expect(
      applyPlan(doc, [
        { op: id + ".put", id: "id2", item: { ...definition.items[0], after: "Grabar" } },
      ]).doc,
    ).toBe(doc);
  });
  it("answers questions using only this week's active rows and ignores any model estimate", () => {
    const doc = start(
      shopping,
      week((w) => {
        w.fuel.days.mon.meals.push({ id: "a", title: "Pasta", slot: "lunch" });
        w.fuel.days.tue.menu = {
          dinner: [
            { id: "b", title: "Batido" },
            { id: "s", title: "Ensalada" },
          ],
        };
      }),
    );
    const query = { op: "modules.report", module: id, view: "pending" };
    const parsed = readReply(
      doc,
      JSON.stringify({ operations: [query], reply: "You have 80 left" }),
      "es",
    )!;
    expect(parsed.operations).toEqual([]);
    expect(parsed.records).toEqual([]);
    const key = project(state(doc), "mon", sourceFeed(doc, "meals")).rows[0]!.key;
    const entries = new Map<string, true | string>([
      [entryKey("2026-12-28", id, key), true],
      [entryKey("2026-12-29", "fuel", "pick:dinner"), "b"],
    ]);
    const text = report(doc, parsed.report!, "es", "2026-12-30", entries);
    expect(text).toContain("1/2");
    expect(text).toContain("Leche");
    expect(text).not.toContain("Tomate");
    expect(text).not.toContain("80");
    expect(
      readReply(doc, JSON.stringify({ operations: [query, create(reading)] }), "en"),
    ).toBeNull();
    expect(
      readReply(doc, JSON.stringify({ operations: [{ ...query, module: "agenda" }] }), "en"),
    ).toBeNull();
  });
  it("preserves weekly notes when a second matching event is planned", () => {
    const data = state(
      start({
        ...shopping,
        source: "agenda",
        items: [{ kind: "note", title: "Observaciones", when: "Sesión" }],
      }),
    );
    const event = { day: "mon" as const, title: "Sesión" };
    const row = (n: number) =>
      project(data, "tue", { events: Array(n).fill(event), pending: [] }).rows[0];
    expect(row(1)?.key).toBe("id2");
    expect(row(2)?.key).toBe(row(1)?.key);
  });
  it("works for purposes other than meals or practice", () => {
    const doc = week((w) => {
      w.agenda.days.mon.push({ id: "m", title: "Viaje" }, { id: "x", title: "Viaje" });
      w.train.days.sat = { title: "Rodaje", exercises: [] };
    });
    const data = state(
      start(
        {
          ...shopping,
          source: "agenda",
          items: [{ kind: "check", title: "Baterías", amount: 2, when: "Viaje" }],
        },
        doc,
      ),
    );
    expect(project(data, "wed", sourceFeed(doc, "agenda")).rows[0]?.amount).toBe(4);
    expect(sourceFeed(doc, "training").events).toEqual([{ day: "sat", title: "Rodaje" }]);
  });
});

describe("bad recipes fail closed", () => {
  const bad = [
    { ...reading, script: "alert(1)" },
    { ...shopping, items: [{ kind: "check", title: "x", time: "07:00" }] },
    { ...shopping, items: [{ kind: "check", title: "x", days: ["mon"] }] },
    { ...reading, source: "https://example.org" },
    { ...reading, items: [] },
    { ...reading, items: [{ kind: "check", title: "x", action: "fetch" }] },
    { ...reading, items: [{ kind: "counter", title: "x", target: -2 }] },
    { ...reading, items: [{ kind: "choice", title: "x", options: ["sí", "si"] }] },
    { ...reading, metric: { op: "eval" } },
    { ...reading, name: { es: "Solo español" } },
    { ...reading, tone: "red" },
    { ...reading, icon: "http" },
    { ...reading, items: Array(MAX_ITEMS + 1).fill(reading.items[0]) },
    {
      ...reading,
      items: Array(MAX_ITEMS).fill({
        kind: "check",
        title: "雪".repeat(90),
        detail: "雪".repeat(140),
      }),
    },
  ];
  it.each(bad.map((definition, i) => [i, definition] as const))(
    "refuses invalid definition %s",
    (_, definition) => {
      expect(Create.safeParse(create(definition)).success).toBe(false);
      const blank = week();
      const result = applyPlan(blank, [create(definition)]);
      expect(result.doc).toBe(blank);
      expect(result.rejected[0]?.reason).toBe("invalid");
    },
  );
  it("understands a zero target from the assistant as an unbounded counter", () => {
    const op = create({
      ...reading,
      items: [{ kind: "counter", title: "Ocio", target: 0, unit: "€" }],
      metric: { op: "remaining", goal: 250, unit: "€" },
    });
    const parsed = readReply(week(), JSON.stringify({ operations: [op] }), "es")!;
    expect(parsed.dropped).toBe(0);
    const doc = applyPlan(kernel.empty(), parsed.operations, { newId: sequentialIds() }).doc;
    expect(measure(state(doc), "mon", emptyFeed, () => 12.15).score).toBe("237.85");
  });
  it("does not partially create or run unrelated operations alongside creation", () => {
    const mixed = [create(reading), { op: "notes.set", day: "mon", note: "Surprise" }];
    const doc = week();
    const reply = readReply(doc, JSON.stringify({ operations: mixed, reply: "Done!" }), "en");
    expect(reply?.operations).toEqual([]);
    expect(reply?.reply).not.toContain("Done!");
    expect(applyPlan(doc, mixed).doc).toBe(doc);
    expect(
      readReply(doc, JSON.stringify({ operations: [create(reading)] }), "en")?.operations,
    ).toEqual([create(reading)]);
  });
  it("rejects collisions and exhaustion without evicting any card", () => {
    const blank = week();
    expect(
      applyPlan(blank, [create({ ...reading, name: { es: "Agenda", en: "New" } })]).rejected[0]
        ?.reason,
    ).toBe("conflict");
    const full = kernel.empty(Array.from({ length: MAX_LAYOUT }, (_, i) => "card" + i));
    expect(applyPlan(full, [create(reading)]).rejected[0]?.reason).toBe("limit");
    let doc = blank;
    for (let i = 0; i < MAX_CUSTOM; i++)
      doc = applyPlan(doc, [create({ ...reading, name: { es: "M" + i, en: "M" + i } })]).doc;
    expect(applyPlan(doc, [create(reading)]).rejected[0]?.reason).toBe("limit");
  });
  it("preserves unreadable or newer definitions without running them", () => {
    const doc = start(reading);
    for (const invalid of [
      { v: 2, data: doc.modules[id]!.data },
      { v: 1, data: { source: "unknown" } },
    ]) {
      const broken = kernel.read({ ...doc, modules: { [id]: invalid } })!;
      expect(kernelFor(broken).get(id)).toBeUndefined();
      expect(
        applyPlan(broken, [{ op: "notes.set", day: "mon", note: "OK" }]).doc.modules[id],
      ).toEqual(invalid);
    }
  });
});

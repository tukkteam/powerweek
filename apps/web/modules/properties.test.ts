import { sequentialIds, type Doc, type Operation } from "@tukkteam/modules";
import { checkModule } from "@tukkteam/modules/testing";
import { weekDates, type DayKey } from "@tukkteam/modules/week";
import { describe, expect, it } from "vitest";
import { readReply } from "@/lib/assistant/compose";
import { writeRecords } from "@/lib/assistant/records";
import { report } from "@/lib/assistant/report";
import { entryKey, factsFor, type Entries } from "@/lib/plan-api";
import { locales } from "@/lib/i18n/config";
import { bindFeeds, catalog, practiceSources } from "./connections";
import { StateSchema, type Definition } from "./custom/definition";
import { measure, series } from "./custom/program";
import { kernel, createAppKernel } from "./index";
import { applyPlan, kernelFor } from "./registry";

const base = {
  name: { es: "Guitarra", en: "Guitar" },
  tone: "violet",
  icon: "music",
  period: "day",
} as const;
const a = "made-a1";
const date = "2026-12-29";
const check = { kind: "check", title: "Escalas" } as const;
const tempo = {
  kind: "counter",
  title: "Tempo",
  propertyOf: "Escalas",
  unit: "BPM",
  capture: "max",
} as const;
const items: Definition["items"] = [
  check,
  tempo,
  { kind: "check", title: "Improvisar" },
  { ...tempo, propertyOf: "Improvisar" },
  { kind: "check", title: "Cover" },
];
const start = (definition: unknown, op = "modules.create") =>
  applyPlan(kernel.empty(), [{ op, definition }], { newId: sequentialIds("a") });
const guitar = () => start({ ...base, items }).doc;
const state = (doc: Doc, id = a) => StateSchema.parse(doc.modules[id]!.data);
const read = (doc: Doc, entries: Entries = new Map(), id = a, day: DayKey = "tue") => {
  const get = factsFor(entries, weekDates(date));
  const feed = bindFeeds(doc, get).get(id)!;
  return measure(state(doc, id), day, feed, (d, k) => get(id, d, k));
};
const put = (id: string, item: unknown): Operation => ({ op: a + ".put", id, item });
const log = (value: unknown, more: Record<string, unknown> = {}): Operation => ({
  op: a + ".log",
  item: "Escalas",
  property: "Tempo",
  day: "tue",
  value,
  ...more,
});
const save = async () => true;
const assistant = (doc: Doc, operations: Operation[]) =>
  readReply(doc, JSON.stringify({ operations, reply: "ok" }), "es")!;

describe("a card can start empty and evolve one field at a time", () => {
  it("keeps explicit empty manual creation separate from invalid model output", () => {
    const def = { ...base, items: [] };
    const result = start(def, "modules.start");
    expect(result.rejected).toEqual([]);
    expect(state(result.doc).items).toEqual([]);
    expect(result.doc.layout.map((x) => x.module)).toContain(a);
    expect(result.doc.layout.find((p) => p.module === a)?.w).toBe(4);
    expect(start({ ...base, items }, "modules.start").rejected[0]?.reason).toBe("invalid");
    expect(start(def).rejected[0]?.reason).toBe("invalid");
    const doc = applyPlan(result.doc, [
      { op: a + ".put", item: check },
      { op: a + ".put", item: tempo },
    ]).doc;
    expect(read(doc).rows[0]!.properties).toHaveLength(1);
  });
  it("keeps properties out of task counts, honours round-trips and validates the module contract", () => {
    const doc = kernel.read(JSON.parse(JSON.stringify(guitar())))!;
    expect(checkModule(kernelFor(doc).get(a)!, { locales, kernel: createAppKernel })).toEqual([]);
    expect(read(doc)).toMatchObject({
      score: "0/3",
      rows: [
        { title: "Escalas", properties: [{ value: null }] },
        { title: "Improvisar", properties: [{ value: null }] },
        { title: "Cover", properties: [] },
      ],
    });
    expect(practiceSources(doc)).toEqual([a]);
  });
  it("scopes identical field names, keeps the high value, allows corrections, clears and resets", async () => {
    const doc = guitar(),
      saved: Entries = new Map();
    const result = await writeRecords(
      doc,
      [log(112), log(94, { item: "Improvisar" }), log(106), log(120, { day: "mon" })],
      date,
      "es",
      saved,
      save,
    );
    expect(result.rejected).toMatchObject([{ index: 2, reason: "noop" }]);
    expect(result.keptPeak).toBe(true);
    expect(read(doc, saved)).toMatchObject({
      score: "0/3",
      rows: [{ properties: [{ value: 112 }] }, { properties: [{ value: 94 }] }, { properties: [] }],
    });
    expect(read(doc, saved, a, "wed").rows[0]!.properties[0]!.value).toBeNull();
    expect(
      report(
        doc,
        { module: a, op: "modules.report", view: "history", item: "a2" },
        "es",
        date,
        saved,
      ),
    ).toContain("120 → 112 BPM");
    expect(
      report(doc, { module: a, op: "modules.report", view: "all" }, "es", date, saved),
    ).toContain("Tempo 94 BPM");
    await writeRecords(
      doc,
      [log(99, { correct: true }), log(null, { item: "a4" })],
      date,
      "es",
      saved,
      save,
    );
    expect(saved.get(entryKey(date, a, "a3"))).toBe(99);
    expect(saved.has(entryKey(date, a, "a5"))).toBe(false);
    expect(saved.has(entryKey(date, a, "a2"))).toBe(false);
    expect(
      (await writeRecords(doc, [log(null), log(83)], date, "es", saved, save)).changes,
    ).toHaveLength(2);
    expect(saved.get(entryKey(date, a, "a3"))).toBe(83);
  });
  it("retains a weekly peak across weekdays and shows gaps and zeros across weeks", async () => {
    const doc = start({ ...base, period: "week", items }).doc;
    const saved: Entries = new Map([
      [entryKey("2026-12-07", a, "a3"), 0],
      [entryKey("2026-12-21", a, "a3"), 96],
    ]);
    await writeRecords(doc, [log(109), log(98, { day: "sat" })], date, "es", saved, save);
    expect(saved.get(entryKey("2026-12-28", a, "a3"))).toBe(109);
    expect(read(doc, saved, a, "sun").rows[0]!.properties[0]?.value).toBe(109);
    const feed = bindFeeds(doc, factsFor(saved, weekDates(date))).get(a)!;
    expect(series(state(doc).items[1]!, "week", "fri", feed)).toEqual([0, null, 96, 109]);
    expect(
      report(
        doc,
        { op: "modules.report", module: a, view: "history", property: "Tempo", item: "Escalas" },
        "en",
        date,
        saved,
      ),
    ).toContain("0 → 96 → 109 BPM");
  });
  it("accepts other field types, rejects out-of-domain values and doesn't accumulate observations", async () => {
    const doc = start({
      ...base,
      items: [
        check,
        { ...tempo, capture: undefined },
        { kind: "choice", title: "Nivel", options: ["A", "B"], propertyOf: "Escalas" },
        { kind: "note", title: "Apuntes", propertyOf: "Escalas" },
        { kind: "check", title: "Sin errores", propertyOf: "Escalas" },
      ],
    }).doc;
    const saved: Entries = new Map();
    const res = await writeRecords(
      doc,
      [
        log(55),
        log(41),
        log("B", { property: "Nivel" }),
        log("Texto", { property: "Apuntes" }),
        log(true, { property: "Sin errores" }),
        log("Z", { property: "Nivel" }),
        log(2, { item: "Otra" }),
        { op: a + ".log", day: "tue", item: "a3", add: 1 },
      ],
      date,
      "es",
      saved,
      save,
    );
    expect(res.rejected.map((r) => r.reason)).toEqual(["invalid", "not_found", "invalid"]);
    expect(read(doc, saved).rows[0]!.properties.map((i) => i.value)).toEqual([
      41,
      "B",
      "Texto",
      true,
    ]);
  });
  it("turns legacy counters into attached measurements without interpreting minutes as tempo", async () => {
    const doc = start({
      ...base,
      items: [
        { kind: "counter", title: "Escalas", unit: "min", target: 10 },
        { kind: "counter", title: "BPM máximos en escalas", unit: "BPM" },
      ],
      metric: { op: "sum", unit: "min", goal: 150 },
    }).doc;
    const saved: Entries = new Map([
      [entryKey(date, a, "a2"), 2],
      [entryKey(date, a, "a3"), 112],
    ]);
    const parsed = assistant(doc, [
      put("a2", check),
      put("a3", { kind: "counter", propertyOf: "Escalas", title: "BPM máximos", unit: "BPM" }),
      { op: a + ".metric", metric: null },
    ]);
    expect(parsed.dropped).toBe(0);
    const updated = applyPlan(doc, parsed.operations);
    expect(updated.rejected).toEqual([]);
    const current = state(updated.doc);
    expect(current.metric).toBeUndefined();
    expect(current.items[0]?.id).not.toBe("a2");
    expect(read(updated.doc, saved)).toMatchObject({
      score: "0/1",
      rows: [{ done: false, properties: [{ id: "a3", capture: "max", value: 112 }] }],
    });
    const renamed = applyPlan(updated.doc, [
      put(current.items[0]!.id, { ...check, title: "Modos" }),
    ]).doc;
    expect(read(renamed, saved).rows[0]!.properties[0]).toMatchObject({
      value: 112,
      propertyOf: "Modos",
    });
    expect(
      applyPlan(renamed, [{ op: a + ".remove", id: current.items[0]!.id }]).rejected[0]?.reason,
    ).toBe("conflict");
    const changed = applyPlan(renamed, [
      put("a3", { ...tempo, propertyOf: "Modos", unit: "Hz" }),
    ]).doc;
    expect(read(changed, saved).rows[0]!.properties[0]?.value).toBeNull();
  });
  it("logs matching short labels across activities and dates by their individual field ids", async () => {
    const doc = guitar();
    const saved: Entries = new Map();
    const observations = [
      { item: "a3", day: "mon", value: 100 },
      { item: "a5", day: "mon", value: 90 },
      { item: "a3", day: "tue", value: 112 },
      { item: "a5", day: "tue", value: 94 },
    ];
    const { records } = assistant(
      doc,
      observations.map((r) => ({ op: a + ".log", ...r })),
    );
    const result = await writeRecords(doc, records, date, "es", saved, save);
    expect(result.rejected).toEqual([]);
    const pair = (day: DayKey) =>
      read(doc, saved, a, day)
        .rows.slice(0, 2)
        .map((r) => r.properties[0]?.value);
    expect(pair("mon")).toEqual([100, 90]);
    expect(pair("tue")).toEqual([112, 94]);
  });

  it("retains explicit names and recognises the abbreviated maximum on a numeric field", () => {
    const title = "Escalas mayores y menores en grupos de dos, tres y cuatro";
    const definition = {
      ...base,
      items: [
        { ...check, title },
        { kind: "counter", title: "BPM máx.", propertyOf: title, unit: "BPM" },
        { kind: "counter", title: "Último", propertyOf: title, unit: "BPM" },
      ],
    };
    const result = assistant(kernel.empty(), [{ op: "modules.create", definition }]);
    expect(result.dropped).toBe(0);
    const doc = applyPlan(kernel.empty(), result.operations, { newId: sequentialIds("a") }).doc;
    const [owner, high, last] = state(doc).items;
    expect(owner?.title).toBe(title);
    expect(high).toMatchObject({ title: "BPM máx.", propertyOf: title, capture: "max" });
    expect(last?.capture).toBeUndefined();
  });

  it("accepts a duplicated id only when both references agree, with no partial edits", () => {
    const doc = guitar();
    const update = assistant(doc, [put("a3", { ...tempo, title: "Velocidad", id: "a3" })]);
    expect(update.dropped).toBe(0);
    expect(state(applyPlan(doc, update.operations).doc).items[1]).toMatchObject({
      title: "Velocidad",
      id: "a3",
    });
    for (const invalid of [
      put("a3", { ...tempo, id: "a5" }),
      { op: a + ".put", item: { ...tempo, id: "a3" } },
    ]) {
      const result = assistant(doc, [{ op: a + ".remove", id: "a6" }, invalid]);
      expect(result.dropped).toBe(2);
      expect(result.operations).toEqual([]);
    }
  });
  it("exposes a property explicitly without adding exercise duplicates to existing links", () => {
    const doc = guitar();
    expect(catalog(doc).find((p) => p.id === a)?.fields[1]).toMatchObject({
      id: "a3",
      title: "Escalas · Tempo",
    });
    const linked = applyPlan(
      doc,
      [
        {
          op: "modules.create",
          definition: {
            ...base,
            name: { es: "Estudio", en: "Studio" },
            items: [
              { kind: "check", title: "Ensayar", from: { module: a, mode: "each" } },
              { kind: "check", title: "Grabar", from: { module: a, item: "a3", min: 110 } },
            ],
          },
        },
      ],
      { newId: sequentialIds("b") },
    ).doc;
    expect(read(linked, new Map(), "made-b1").rows).toHaveLength(3);
    expect(
      read(linked, new Map([[entryKey(date, a, "a3"), 112]]), "made-b1").rows.map((r) => r.title),
    ).toEqual(["Escalas", "Improvisar", "Cover", "Grabar"]);
    expect(applyPlan(linked, [{ op: a + ".remove", id: "a3" }]).doc).toBe(linked);
  });
  it("rejects orphaned, ambiguous, nested or scheduled fields and rolls back malformed follow-ups", () => {
    for (const bad of [
      [tempo],
      [check, check, tempo],
      [check, tempo, { ...tempo, title: "tempo" }],
      [check, tempo, { ...tempo, propertyOf: "Tempo", title: "Otra" }],
      [check, { ...tempo, days: ["mon"] }],
      [check, { ...tempo, from: { module: "notes" } }],
      [check, { ...tempo, kind: "note", unit: undefined }],
      [check, { ...tempo, capture: "eval" }],
    ]) {
      expect(start({ ...base, items: bad }).rejected[0]?.reason).toBe("invalid");
    }
    const doc = guitar();
    const ops = [{ op: a + ".remove", id: "a6" }, put("a3", { ...tempo, propertyOf: "Missing" })];
    expect(applyPlan(doc, ops).doc).toBe(doc);
    expect(assistant(doc, [ops[0]!, put("a3", { ...tempo, script: "run" })]).operations).toEqual(
      [],
    );
  });
});

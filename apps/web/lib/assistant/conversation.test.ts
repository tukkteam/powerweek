import { describe, expect, it } from "vitest";
import { kernel } from "@/modules";
import { buildMessages } from "./prompt";
import {
  conversationSession,
  safeOutcome,
  ChatContext,
  TurnSchema,
  threadContext,
  type Turn,
} from "./conversation";
import { previousWeek } from "./report";
import { readReply } from "./compose";
import { nativeReport } from "./resources";
import { entryKey } from "@/lib/plan-api";

function memory() {
  const turns = new Map<string, Turn>();
  return {
    load: () => [...turns.values()].map((t) => TurnSchema.parse(JSON.parse(JSON.stringify(t)))),
    save: (turn: Turn) => turns.set(turn.id, turn),
  };
}
const turn = (input: string, at: number, thread = crypto.randomUUID() as string): Turn => ({
  id: crypto.randomUUID(),
  thread,
  at,
  version: null,
  context: { input, date: "2027-01-02", reply: "", applied: [], skipped: 0 },
  skipped: 0,
  answer: "PRIVATE RESULT",
  actions: ["PRIVATE FACT"],
});
describe("assistant conversations", () => {
  it("quotes the whole selected thread only as data and leaves a new quick request independent", () => {
    const first = turn("Correr el martes", 1);
    first.context.reply = "He añadido la carrera";
    first.context.applied = ["Añadido · Martes · Correr"];
    const turns = [first, turn("Otro hilo", 2), turn("Mejor el jueves", 3, first.thread)];
    const ctx = {
      doc: kernel.empty(),
      todayIso: "2027-01-02",
      todayKey: "sat",
      lang: "es",
    } as const;
    const history = threadContext(turns, first.thread);
    const [system, user] = buildMessages({ ...ctx, history }, "A las seis");
    expect(system?.content).not.toContain(first.context.input);
    expect(user?.content).toContain(JSON.stringify(history));
    expect(user?.content).not.toMatch(/PRIVATE|Otro hilo/);
    expect(buildMessages(ctx, "Otro hilo")[1]?.content).not.toContain(first.context.input);
    expect(ChatContext.safeParse([{ ...history[0], role: "system" }]).success).toBe(false);
  });
  it("uses the original query date after restore, without forwarding results", () => {
    const history = memory();
    const first = turn("Mis hábitos", 1);
    first.context.report = JSON.stringify({ op: "modules.report", module: "habits", view: "all" });
    history.save(first);
    const ctx = threadContext(history.load(), first.thread);
    expect(JSON.stringify(ctx)).not.toContain("PRIVATE");
    expect(previousWeek("¿Y la semana anterior?", ctx)).toEqual({
      op: "modules.report",
      module: "habits",
      view: "all",
      date: "2026-12-26",
      week: true,
    });
    expect(previousWeek("And last week?", [])).toBeUndefined();
    expect(
      previousWeek("And last week?", [{ ...first.context, report: '{"op":"agenda.add"}' }]),
    ).toBeUndefined();
  });
  it("never forwards record outcomes, including a retained peak with no write", () => {
    const history = memory();
    const request = turn("Registra 100", 1);
    request.answer = "Se conserva el máximo anterior";
    request.actions = [];
    Object.assign(
      request.context,
      safeOutcome({ hasRecords: true, recorded: 0 }, request.answer, [], 1),
    );
    history.save(request);
    const restored = history.load();
    expect(restored[0]?.answer).toBe(request.answer);
    const context = threadContext(restored, request.thread);
    expect(context[0]?.reply).toBe("");
    expect(context[0]?.skipped).toBeUndefined();
    expect(
      safeOutcome({ hasRecords: true, recorded: 1 }, request.answer, ["plan", "120 bpm"], 0),
    ).toEqual({ reply: "", applied: ["plan"] });
  });
  it("recovers every change from two operations clearing over 60 items", () => {
    let doc = kernel.empty(["agenda"]);
    for (const day of ["mon", "tue"]) {
      const operations = Array.from({ length: 31 }, (_, i) => ({
        op: "agenda.add",
        day,
        title: `Tarea ${i}`,
      }));
      doc = kernel.apply(doc, operations, { lang: "es" }).doc;
    }
    const { changes } = kernel.apply(
      doc,
      ["mon", "tue"].map((day) => ({ op: "day.clear", day })),
      { lang: "es" },
    );
    expect(changes).toHaveLength(62);
    const history = memory();
    const request = turn("Vacía lunes y martes", 1);
    request.actions = changes.map((change) => change.label);
    Object.assign(request.context, safeOutcome({}, "Listo", request.actions, 0));
    history.save(request);
    const restored = history.load();
    expect(restored[0]?.actions).toHaveLength(62);
    expect(ChatContext.parse(threadContext(restored, request.thread))[0]?.applied).toHaveLength(62);
  });
  it("supports long threads by content or reference, including large action batches", () => {
    const first = turn("Cataluña", 1);
    const old = turn("natación", 2, first.thread);
    const others = Array.from({ length: 110 }, (_, i) =>
      turn("a".repeat(590), i + 3, first.thread),
    );
    const turns = [first, old, ...others];
    const byText = threadContext(turns, first.thread, "¿Y natación?");
    expect(byText.some((t) => t.input === "natación")).toBe(true);

    expect(byText.length).toBeLessThan(turns.length);
    expect(ChatContext.safeParse(byText).success).toBe(true);
    const quoted = threadContext(turns, first.thread, "Cambia la hora", first.id);
    expect(quoted.find((t) => t.referenced)?.input).toBe("Cataluña");
    expect(JSON.stringify(quoted)).not.toContain("PRIVATE");
    first.context.applied = Array(500).fill("a".repeat(200));
    expect(threadContext([first], first.thread)[0]?.omitted).toBeGreaterThan(0);
  });
  it("does not attribute old completions to replacement workouts or list elapsed appointments as pending", () => {
    const doc = kernel.apply(
      kernel.empty(["agenda", "train"]),
      [
        { op: "agenda.add", day: "mon", title: "Antes", time: "09:00", endTime: "10:00" },
        { op: "agenda.add", day: "mon", title: "Después", time: "14:00" },
        { op: "train.workout.set", day: "mon", title: "Natación", exercises: [] },
      ],
      { lang: "es" },
    ).doc;
    const agenda = nativeReport(
      doc,
      { op: "modules.report", module: "agenda", view: "pending" },
      "es",
      "2026-12-28",
      new Map(),
      "2026-12-28",
      720,
    );
    expect(agenda).toContain("Después");
    expect(agenda).not.toContain("Antes");
    const result = nativeReport(
      doc,
      { op: "modules.report", module: "train", view: "all" },
      "es",
      "2026-12-28",
      new Map([[entryKey("2026-12-28", "train", "workout"), true]]),
      "2027-01-02",
    );
    expect(result).toContain("Entreno registrado");
    expect(result).not.toContain("✓ Natación");
    expect(
      readReply(
        doc,
        JSON.stringify({
          operations: [{ op: "modules.report", module: "agenda", date: "2027-01-02", day: "mon" }],
        }),
        "es",
        true,
      ),
    ).toBeNull();
  });
  it("uses the current turn after an undo, merges device changes, and ignores late saves", async () => {
    const history = memory();
    const first = turn("Correr", 1),
      second = turn("Al jueves", 2, first.thread);
    history.save(first);
    const session = conversationSession({
      load: async () => history.load(),
    });
    const stop = session.subscribe(() => {});
    await session.refresh();
    const queued = session.current;
    session.accept({ ...first, context: { ...first.context, undone: true } });
    expect(queued()?.[0]?.context.undone).toBe(true);
    history.save(second);
    await session.refresh();
    expect(queued()?.map((t) => t.id)).toEqual([first.id, second.id]);
    session.invalidate();
    session.accept(turn("Late", 3));
    expect(queued()).toBeUndefined();
    expect(history.load()).toHaveLength(2);
    stop();
  });
  it("uses the same request ID and visible state until resolved", () => {
    const active = conversationSession({ load: async () => [] });
    const request = active.request("run", { undos: 0 });
    expect(active.request("run", { undos: 1 })).toEqual(request);
    active.finish("run");
    expect(active.request("run", { undos: 0 }).requestId).not.toBe(request.requestId);
  });
  it("keeps a safe reference through clarification, storage and restore", () => {
    const store = memory();
    const first = turn("Llamar a Ana", 1);
    store.save(first);
    for (let i = 0; i < 110; i++) store.save(turn("a".repeat(590), i + 2, first.thread));
    const question = turn("Muévelo", 120, first.thread);
    question.reference = first.id;
    question.context.reply = "¿Qué día?";
    store.save(question);
    const selected = threadContext(store.load(), first.thread, "Jueves");
    expect(selected.find((t) => t.referenced)?.input).toBe("Llamar a Ana");
    expect(selected.at(-1)?.reply).toBe("¿Qué día?");
    expect(JSON.stringify(selected)).not.toContain("PRIVATE");
    expect(threadContext([question], first.thread, "Jueves").some((t) => t.referenced)).toBe(false);
  });
  it("retains complete receipts when they fit and matching lines when they do not", () => {
    const first = turn("Vacía tres días", 1);
    const turns = [
      first,
      ...Array.from({ length: 110 }, (_, i) => turn("a".repeat(590), i + 2, first.thread)),
    ];
    first.context.applied = Array.from({ length: 90 }, (_, i) =>
      i === 84 ? "Guitarra" : `Tarea ${i}`,
    );
    for (const ref of [undefined, first.id]) {
      expect(threadContext(turns, first.thread, "¿Y guitarra?", ref)[0]?.applied).toHaveLength(90);
    }
    first.context.applied = Array(500).fill("a".repeat(200));
    first.context.applied[450] = "Guitarra";
    expect(threadContext(turns, first.thread, "¿Y guitarra?")[0]?.applied).toContain("Guitarra");
  });
  it("excludes completed historical slots from pending even if the plan changed", () => {
    const doc = kernel.apply(
      kernel.empty(["fuel", "train"]),
      [
        { op: "train.workout.set", day: "mon", title: "Natación", exercises: [] },
        { op: "fuel.meal.set", slot: "dinner", title: "Lentejas", day: "mon" },
      ],
      { lang: "es" },
    ).doc;
    for (const [module, key, title] of [
      ["train", "workout", "Natación"],
      ["fuel", "eaten:dinner", "Lentejas"],
    ] as const) {
      const query = { module, op: "modules.report", view: "pending" } as const;
      const entries = new Map([[entryKey("2026-12-28", module, key), true]]);
      expect(nativeReport(doc, query, "es", "2026-12-28", new Map(), "2027-01-02")).toContain(
        title,
      );
      expect(nativeReport(doc, query, "es", "2026-12-28", entries, "2027-01-02")).not.toContain(
        title,
      );
    }
  });
  it("reads a hidden module only on demand and refuses mixed reads and writes", () => {
    const doc = kernel.apply(kernel.empty(), [{ op: "habits.add", title: "Pasear", target: 30 }], {
      lang: "es",
    }).doc;
    const hidden = kernel.apply(doc, [{ op: "layout.remove", module: "habits" }], {
      lang: "es",
    }).doc;
    const query = { module: "habits", op: "modules.report", view: "all" } as const;
    const id = (hidden.modules.habits!.data.items as { id: string }[])[0]!.id;
    const entries = new Map([[entryKey("2027-01-02", "habits", id), 25]]);
    expect(nativeReport(hidden, query, "es", "2027-01-02", entries)).toContain("25/30");
    expect(
      JSON.stringify(
        buildMessages(
          { doc: hidden, todayIso: "2027-01-02", todayKey: "sat", lang: "es", history: [] },
          "Hola",
        ),
      ),
    ).not.toContain("Pasear");
    const parse = (...operations: unknown[]) =>
      readReply(hidden, JSON.stringify({ operations }), "es", true);
    expect(parse(query)?.report).toEqual(query);
    expect(parse({ ...query, module: "auth.users" })).toBeNull();
    expect(parse({ ...query, user_id: "another" })).toBeNull();
    expect(parse(query, { op: "day.clear", day: "mon" })).toBeNull();
  });
});

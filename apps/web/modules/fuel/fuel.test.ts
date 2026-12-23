import type { Json } from "@tukkteam/modules";
import { describe, expect, it } from "vitest";
import { fuel, kernel } from "../index";
import { read, run, week } from "../test-kit";
import { guessTimes, mealCount, mealSlots, nextSlot, slotAt, type MealSlot } from "./module";
import { linesOf, planDay, type SlotFacts } from "./plan";
import { sharedTime, timeOperations } from "./times-dialog";

describe("meals", () => {
  it("upserts breakfast, lunch and dinner by slot but appends snacks", () => {
    const start = week((w) => {
      w.fuel.days.sat.meals.push({ id: "m1", slot: "dinner", title: "Pizza" });
    });
    const { doc, changes } = run(
      start,
      [
        { op: "fuel.meal.set", day: "sat", slot: "dinner", title: "Salmón con verduras" },
        { op: "fuel.meal.set", day: "sat", slot: "snack", title: "Fruta" },
        { op: "fuel.meal.set", day: "sat", slot: "breakfast", title: "Tortitas de avena" },
      ],
      "m",
    );
    const meals = read(doc).fuel.days.sat.meals;
    expect(meals.map((m) => [m.slot, m.title])).toEqual([
      ["breakfast", "Tortitas de avena"],
      ["snack", "Fruta"],
      ["dinner", "Salmón con verduras"],
    ]);
    expect(meals.find((m) => m.slot === "dinner")?.id).toBe("m1");
    expect(changes.map((c) => c.kind)).toEqual(["update", "add", "add"]);
    expect(kernel.describe(changes[0]!, "es")).toBe("Cena: Salmón con verduras");
  });

  it("rejects slots that do not exist", () => {
    expect(
      kernel.parse([{ op: "fuel.meal.set", day: "mon", slot: "brunch", title: "a" }]).dropped,
    ).toBe(1);
  });
});

describe("meal options", () => {
  it("sets week options for some days and keeps ids when titles repeat", () => {
    const first = run(
      week(),
      [
        {
          op: "fuel.menu.set",
          slot: "lunch",
          options: ["Lentejas", { title: "Wok de pollo", note: "con arroz" }],
          days: ["fri", "mon", "tue"],
        },
      ],
      "o",
    );
    expect(read(first.doc).fuel.menu).toEqual({
      lunch: {
        options: [
          { id: "o1", title: "Lentejas" },
          { id: "o2", title: "Wok de pollo", note: "con arroz" },
        ],
        days: ["mon", "tue", "fri"],
      },
    });
    expect(first.changes[0]).toMatchObject({
      kind: "add",
      scope: "week",
      label: "Lentejas / Wok de pollo",
    });

    const again = run(
      first.doc,
      [{ op: "fuel.menu.set", slot: "lunch", options: ["wok de pollo", "Pasta"] }],
      "n",
    );
    const lunch = read(again.doc).fuel.menu?.lunch;
    expect(lunch?.options.map((o) => o.id)).toEqual(["o2", "n1"]);
    expect(lunch?.days).toBeUndefined();
  });

  it("resolves slots: fixed meals, then the day's options, then the week's", () => {
    const { doc } = run(week(), [
      {
        op: "fuel.menu.set",
        slot: "dinner",
        options: ["Salmón", "Tortilla"],
        days: ["mon", "tue"],
      },
      { op: "fuel.options.set", day: "tue", slot: "dinner", options: ["Pizza", "Sushi"] },
      { op: "fuel.meal.set", day: "mon", slot: "dinner", title: "Cena fuera" },
    ]);
    const state = read(doc).fuel;
    expect(mealSlots(state, "mon").dinner.kind).toBe("fixed");
    expect(mealSlots(state, "tue").dinner).toMatchObject({ kind: "options", scope: "day" });
    expect(mealSlots(state, "wed").dinner.kind).toBe("empty");
    expect(mealCount(state, "tue")).toBe(1);
  });

  it("clears options per day and per week, and when a day is cleared", () => {
    const { doc } = run(week(), [
      { op: "fuel.menu.set", slot: "snack", options: ["Fruta", "Yogur"] },
      { op: "fuel.options.set", day: "wed", slot: "lunch", options: ["Arroz", "Garbanzos"] },
    ]);
    const cleared = run(doc, [
      { op: "fuel.options.set", day: "wed", slot: "lunch", options: [] },
      { op: "fuel.menu.clear", slot: "snack" },
      { op: "fuel.menu.clear", slot: "snack" },
    ]);
    expect(read(cleared.doc).fuel.days.wed.menu).toBeUndefined();
    expect(read(cleared.doc).fuel.menu).toBeUndefined();
    expect(cleared.rejected).toEqual([{ index: 2, op: "fuel.menu.clear", reason: "noop" }]);

    const wiped = run(doc, [{ op: "day.clear", day: "wed", modules: ["fuel"] }]);
    expect(read(wiped.doc).fuel.days.wed.menu).toBeUndefined();
  });
});

describe("picking an option for a date", () => {
  const { doc } = run(
    week(),
    [{ op: "fuel.options.set", day: "sat", slot: "dinner", options: ["Pizza", "Sushi"] }],
    "o",
  );

  it("is a dated fact, kept apart from the plan", () => {
    const parsed = kernel.parse([
      {
        op: "fuel.menu.set",
        slot: "lunch",
        options: ["Lentejas", "Wok"],
        days: ["lunes", "martes"],
      },
      { op: "meal.pick", day: "sábado", slot: "dinner", option: " Sushi " },
    ]);
    expect(parsed.operations).toHaveLength(1);
    expect(parsed.operations[0]).toMatchObject({ op: "fuel.menu.set", days: ["mon", "tue"] });
    expect(parsed.records).toEqual([
      { op: "fuel.pick", day: "sat", slot: "dinner", option: "Sushi" },
    ]);
    expect(parsed.dropped).toBe(0);
  });

  it("matches the option by title or id and stores its id", () => {
    const stored = new Map<string, Json>();
    const options = {
      lang: "es",
      get: (_: string, day: string, key: string) => stored.get(`${day}|${key}`),
    };
    const picked = kernel.resolveRecords(
      doc,
      [
        { op: "fuel.pick", day: "sat", slot: "dinner", option: "sushi" },
        { op: "fuel.pick", day: "sat", slot: "dinner", option: "Paella" },
        { op: "fuel.pick", day: "sat", slot: "lunch", option: "Sushi" },
      ],
      options,
    );
    // A pick looks ahead: the host stores it for the next time that day comes.
    expect(picked.writes).toEqual([
      { module: "fuel", day: "sat", key: "pick:dinner", value: "o2", upcoming: true, index: 0 },
    ]);
    expect(picked.rejected.map((r) => r.reason)).toEqual(["not_found", "not_found"]);
    expect(kernel.describe(picked.changes[0]!, "es")).toBe("Cena: Elegido: Sushi");

    stored.set("sat|pick:dinner", "o2");
    const cleared = kernel.resolveRecords(
      doc,
      [
        { op: "fuel.pick", day: "sat", slot: "dinner", option: null },
        { op: "fuel.pick", day: "fri", slot: "dinner", option: null },
      ],
      options,
    );
    expect(cleared.writes).toEqual([
      { module: "fuel", day: "sat", key: "pick:dinner", value: null, upcoming: true, index: 0 },
    ]);
    expect(cleared.rejected.map((r) => r.reason)).toEqual(["noop"]);
  });

  it("shows a pending marker on the day's timeline until one is chosen, once it has a time", () => {
    const t = kernel.messages(fuel, "es");
    const marks = (state: ReturnType<typeof read>["fuel"], picked?: string) =>
      fuel.week!.timeline!(state, "sat", { lang: "es", t, record: () => picked }).markers;
    // A meal nobody gave a time to is not on the line of the day.
    expect(marks(read(doc).fuel)).toEqual([]);
    const timed = run(doc, [{ op: "fuel.times.set", slot: "dinner", time: "21:15" }]).doc;
    expect(marks(read(timed).fuel)).toEqual([
      { id: "options-dinner", at: 21 * 60 + 15, title: "Cena: 2 opciones", pending: true },
    ]);
    expect(marks(read(timed).fuel, "o2")).toEqual([
      { id: "options-dinner", at: 21 * 60 + 15, title: "Cena: Sushi", pending: false },
    ]);
  });
});

describe("meal times", () => {
  it("are set for every day or for some, and said so in the receipt", () => {
    const { doc, changes, rejected } = run(week(), [
      { op: "fuel.times.set", slot: "lunch", time: "14" },
      { op: "fuel.times.set", slot: "lunch", time: "13:00", days: ["lunes", "miércoles"] },
      { op: "fuel.times.set", slot: "dinner", time: "21:30", days: ["vie"] },
      { op: "fuel.times.set", slot: "lunch", time: "14:00", days: ["tue"] },
    ]);
    const { days } = read(doc).fuel;
    expect(days.mon.times).toEqual({ lunch: "13:00" });
    expect(days.tue.times).toEqual({ lunch: "14:00" });
    expect(days.fri.times).toEqual({ lunch: "14:00", dinner: "21:30" });
    expect(rejected.map((one) => one.reason)).toEqual(["noop"]);
    expect(changes.map((change) => kernel.describe(change, "es"))).toEqual([
      "Comida: a las 14:00",
      "Comida: a las 13:00 · lun, mié",
      "Cena: a las 21:30",
    ]);
    expect(changes.map((change) => change.kind)).toEqual(["add", "update", "add"]);
    expect(changes[2]).toMatchObject({ day: "fri" });
    expect(changes[0]!.scope).toBe("week");
  });

  it("name three days in a row or more as a range in the receipt", () => {
    const said = (days: string[]) => {
      const { changes } = run(week(), [
        { op: "fuel.times.set", slot: "dinner", time: "21:00", days },
      ]);
      return kernel.describe(changes[0]!, "es");
    };
    expect(said(["fri", "mon", "tue", "wed", "thu"])).toBe("Cena: a las 21:00 · lun–vie");
    expect(said(["sat", "sun"])).toBe("Cena: a las 21:00 · sáb, dom");
    expect(said(["mon", "wed", "thu", "fri", "sun"])).toBe("Cena: a las 21:00 · lun, mié–vie, dom");
  });

  it("are removed with null and leave nothing behind", () => {
    const { doc } = run(week(), [{ op: "fuel.times.set", slot: "lunch", time: "14:00" }]);
    const none = run(doc, [{ op: "fuel.times.set", slot: "lunch", time: null }]);
    expect(read(none.doc).fuel).toEqual(read(week()).fuel);
    expect(kernel.describe(none.changes[0]!, "es")).toBe("Comida: sin hora");
    expect(kernel.parse([{ op: "fuel.times.set", slot: "lunch", time: "25:00" }]).dropped).toBe(1);
  });

  it("stay when a day is cleared and are not copied with it", () => {
    const { doc } = run(week(), [
      { op: "fuel.times.set", slot: "lunch", time: "13:00", days: ["mon"] },
      { op: "fuel.meal.set", day: "mon", slot: "lunch", title: "Arroz" },
      { op: "day.copy", from: "mon", to: ["tue"] },
      { op: "day.clear", day: "mon", modules: ["fuel"] },
    ]);
    const { days } = read(doc).fuel;
    expect(days.mon).toEqual({ meals: [], times: { lunch: "13:00" } });
    expect(days.tue.times).toBeUndefined();
    expect(days.tue.meals.map((meal) => meal.title)).toEqual(["Arroz"]);
  });

  it("are changed by the settings form only where it says something new", () => {
    const { doc } = run(week(), [
      { op: "fuel.times.set", slot: "lunch", time: "14:00" },
      { op: "fuel.times.set", slot: "lunch", time: "13:00", days: ["mon"] },
      { op: "fuel.times.set", slot: "dinner", time: "21:00" },
    ]);
    const data = read(doc).fuel;
    const all = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    const form = (fields: Record<string, string>, days = all, clear: string[] = []) => ({
      text: (name: string) => fields[name] ?? "",
      all: (name: string) => (name === "days" ? days : clear),
    });
    expect(sharedTime(data, "lunch", ["mon", "tue"])).toBeNull();
    // Lunch depends on the day and was left alone; dinner is as it was.
    expect(timeOperations(data, form({ dinner: "21:00" }))).toEqual([]);
    expect(timeOperations(data, form({ dinner: "21:00" }, all, ["lunch"]))).toEqual([
      { op: "fuel.times.set", slot: "lunch", time: null },
    ]);
    expect(timeOperations(data, form({ lunch: "13:30" }, ["sat", "sun"]))).toEqual([
      { op: "fuel.times.set", slot: "lunch", time: "13:30", days: ["sat", "sun"] },
      { op: "fuel.times.set", slot: "dinner", time: null, days: ["sat", "sun"] },
    ]);
  });
});

describe("the meal that is next", () => {
  const { doc } = run(week(), [
    { op: "fuel.menu.set", slot: "breakfast", options: ["Avena", "Tostada"] },
    { op: "fuel.menu.set", slot: "lunch", options: ["Lentejas", "Wok"] },
    { op: "fuel.menu.set", slot: "dinner", options: ["Salmón", "Tortilla"] },
  ]);
  const state = read(doc).fuel;
  const next = (hour: number, eaten: MealSlot[] = [], from = state) =>
    nextSlot(mealSlots(from, "mon"), {
      now: hour * 60,
      times: guessTimes(from, "mon", "es"),
      eaten: (slot) => eaten.includes(slot),
    });

  it("goes by the clock, passing over what has nothing planned", () => {
    expect(slotAt(17 * 60, guessTimes(state, "mon", "es"))).toBe("snack");
    expect([7, 13, 17, 23].map((hour) => next(hour))).toEqual([
      "breakfast",
      "lunch",
      "dinner",
      "dinner",
    ]);
    // Nothing planned at all: the slot of the hour, to plan it.
    expect(next(13, [], read(week()).fuel)).toBe("lunch");
  });

  it("follows what is ticked off, whatever the hour", () => {
    expect(next(8, ["breakfast"])).toBe("lunch");
    // Lunch at five: still lunch, until dinner is due.
    expect(next(17, ["breakfast"])).toBe("lunch");
    expect(next(21.5, ["breakfast"])).toBe("dinner");
    expect(next(15, ["breakfast", "lunch"])).toBe("dinner");
    expect(next(22, ["dinner"])).toBeNull();
  });

  it("uses the times someone gave, and keeps the guesses around them in order", () => {
    const late = read(run(doc, [{ op: "fuel.times.set", slot: "lunch", time: "17:00" }]).doc).fuel;
    expect(next(16, [], late)).toBe("lunch");
    expect(guessTimes(late, "mon", "es")).toEqual({
      breakfast: 8 * 60 + 30,
      lunch: 17 * 60,
      snack: 18 * 60,
      dinner: 21 * 60,
    });
    const early = read(run(doc, [{ op: "fuel.times.set", slot: "lunch", time: "09:00" }]).doc).fuel;
    expect(guessTimes(early, "mon", "es").breakfast).toBe(8 * 60);
  });
});

describe("having eaten", () => {
  const { doc } = run(
    week(),
    [
      { op: "fuel.options.set", day: "sat", slot: "dinner", options: ["Pizza", "Sushi"] },
      { op: "fuel.meal.set", day: "sat", slot: "lunch", title: "Paella" },
    ],
    "o",
  );
  it("is a dated fact, by voice too", () => {
    const stored = new Map<string, Json>([
      ["sat|pick:dinner", "o2"],
      ["sat|eaten:lunch", true],
    ]);
    const { writes, changes, rejected } = kernel.resolveRecords(
      doc,
      [
        { op: "fuel.eat", day: "sat", slot: "dinner" },
        { op: "fuel.eat", day: "sat", slot: "lunch", eaten: false },
        { op: "fuel.eat", day: "sat", slot: "breakfast" },
        { op: "fuel.eat", day: "sat", slot: "dinner", eaten: true },
      ],
      { lang: "es", get: (_: string, day: string, key: string) => stored.get(`${day}|${key}`) },
    );
    expect(writes.map(({ key, value }) => [key, value])).toEqual([
      ["eaten:dinner", true],
      ["eaten:lunch", null],
    ]);
    expect(changes.map((change) => kernel.describe(change, "es"))).toEqual([
      "Cena: Hecho: Sushi",
      "Comida: Sin marcar: Paella",
    ]);
    expect(rejected.map((one) => one.reason)).toEqual(["not_found", "noop"]);
  });
});

describe("the card's plan", () => {
  const facts = (over: Partial<Record<MealSlot, Partial<SlotFacts>>> = {}): SlotFacts[] =>
    (["breakfast", "lunch", "snack", "dinner"] as const).map((slot) => ({
      slot,
      state: "set",
      titles: ["Lentejas con verduras"],
      asks: "¿Qué te apetece?",
      options: [],
      chosen: false,
      ...over[slot],
    }));
  const choosing = facts({
    lunch: { state: "choose", titles: [], options: ["Bowl de ternera", "Lentejas", "Pasta"] },
  });

  it("counts lines by whole words", () => {
    expect(linesOf("Lentejas con verduras", 10, 300, 3)).toBe(1);
    expect(linesOf("Lentejas con verduras", 10, 120, 3)).toBe(2);
    expect(linesOf("Supercalifragilístico", 10, 100, 3)).toBe(3);
  });

  it("puts the four side by side when wide, and one under the other when not", () => {
    const at = (width: number) =>
      planDay(facts(), { width, height: 330 }, { hero: "lunch", open: null });
    expect(at(1190).layout).toBe("board");
    expect(at(340)).toMatchObject({ layout: "list", more: 0 });
    expect(at(340).shown.map((one) => one.form)).toEqual(["row", "hero", "row", "row"]);
  });

  it("never plans more than its room, and always keeps the meal that is next", () => {
    for (const slots of [facts(), choosing])
      for (const width of [150, 184, 340, 568, 876, 1190])
        for (let height = 100; height <= 780; height += 20)
          for (const open of [null, "lunch"] as const) {
            if (open && slots !== choosing) continue;
            const plan = planDay(slots, { width, height }, { hero: "lunch", open });
            expect(plan.used).toBeLessThanOrEqual(height);
            if (height >= 100) expect(plan.shown.map((one) => one.slot)).toContain("lunch");
          }
  });

  it("gives every capsule of a board the same height, so their ticks line up", () => {
    const long = facts({ dinner: { titles: ["Tofu salteado con arroz, brócoli y anacardos"] } });
    const plan = planDay(long, { width: 860, height: 330 }, { hero: "lunch", open: null });
    expect(plan).toMatchObject({ layout: "board", used: plan.tile });
    expect(plan.tile).toBeGreaterThan(
      planDay(facts(), { width: 860, height: 330 }, { hero: "lunch", open: null }).tile!,
    );
  });

  it("opens the options in place where they fit, and only there", () => {
    const at = (height: number) =>
      planDay(choosing, { width: 340, height }, { hero: "lunch", open: "lunch" });
    expect(at(Infinity)).toMatchObject({ inPlace: true, bubbles: "stack", more: 0 });
    expect(at(330)).toMatchObject({ inPlace: true });
    expect(at(150)).toMatchObject({ inPlace: false });
  });

  it("leaves out what is behind before what is ahead", () => {
    const plan = planDay(facts(), { width: 340, height: 130 }, { hero: "lunch", open: null });
    expect(plan.more).toBeGreaterThan(0);
    expect(plan.shown.map((one) => one.slot)).not.toContain("breakfast");
  });
});

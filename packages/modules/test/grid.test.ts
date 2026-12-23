import { describe, expect, it } from "vitest";
import { createKernel, layoutIds, userPrompt, type Doc, type Place } from "../src";
import {
  allowedSizes,
  fit,
  flow,
  nearestSize,
  overlaps,
  putAt,
  rise,
  settle,
  stack,
  stepSize,
  tidy,
} from "../src/grid";
import { checkModule } from "../src/testing";
import { note, tasks } from "./toy";

const box = (module: string, x: number, y: number, w = 4, h = 2): Place => ({
  module,
  x,
  y,
  w,
  h,
});
const at = (places: readonly Place[], id: string) => {
  const place = places.find((other) => other.module === id);
  return place ? [place.x, place.y, place.w, place.h] : null;
};
const noOverlaps = (places: readonly Place[]) =>
  places.every((a, i) => places.every((b, j) => i === j || !overlaps(a, b)));

describe("the grid", () => {
  it("keeps every box inside four columns", () => {
    expect(fit(box("a", 3, 0, 2, 1))).toEqual(box("a", 2, 0, 2, 1));
    expect(fit(box("a", -1, -3, 9, 0))).toEqual(box("a", 0, 0, 4, 1));
    expect(fit(box("a", 1.6, 2.2, 2, 20))).toEqual(box("a", 2, 2, 2, 8));
  });

  it("pushes what is in the way down just enough", () => {
    const start = [box("a", 0, 0, 2, 2), box("b", 2, 0, 2, 2), box("c", 0, 5, 4, 1)];
    // "c" dropped on the top left lands on "a", which moves down under it.
    const next = putAt(start, box("c", 0, 0, 4, 1));
    expect(at(next, "c")).toEqual([0, 0, 4, 1]);
    expect(at(next, "a")).toEqual([0, 1, 2, 2]);
    expect(at(next, "b")).toEqual([2, 1, 2, 2]);
    expect(noOverlaps(next)).toBe(true);
  });

  it("lets every module rise until it touches another, never sideways", () => {
    // A gap a module above could fill closes.
    const gap = settle([box("a", 0, 0, 4, 1), box("b", 0, 4, 4, 1)]);
    expect(at(gap, "b")).toEqual([0, 1, 4, 1]);
    // A narrow module rises into the free columns beside another, in its own columns.
    const beside = settle([box("agenda", 0, 0, 2, 3), box("fuel", 2, 3, 2, 4)]);
    expect(at(beside, "fuel")).toEqual([2, 0, 2, 4]);
    // A full-width module cannot rise past a half-width one: the gap beside it stays.
    const stays = settle([box("agenda", 0, 0, 2, 4), box("train", 0, 4, 4, 5)]);
    expect(at(stays, "train")).toEqual([0, 4, 4, 5]);
    expect(rise(stays)).toEqual(stays);
  });

  it("moves the ones a pushed module lands on in turn", () => {
    const start = [box("a", 0, 0, 4, 2), box("b", 0, 2, 2, 2), box("c", 0, 4, 2, 2)];
    const next = putAt(start, box("x", 0, 0, 2, 3));
    expect(at(next, "a")).toEqual([0, 3, 4, 2]);
    expect(at(next, "b")).toEqual([0, 5, 2, 2]);
    expect(at(next, "c")).toEqual([0, 7, 2, 2]);
    expect(noOverlaps(next)).toBe(true);
  });

  it("stacks an old list into one column, in the same order", () => {
    expect(stack(["a", "b"], (id) => (id === "a" ? 4 : undefined))).toEqual([
      box("a", 0, 0, 4, 4),
      box("b", 0, 4, 4, 3),
    ]);
  });

  it("flows modules in order, side by side when they fit, without needless gaps", () => {
    const placed = flow([
      { module: "a", w: 4, h: 2 },
      { module: "b", w: 2, h: 2 },
      { module: "c", w: 2, h: 1 },
      { module: "d", w: 3, h: 1 },
    ]);
    expect(placed).toEqual([
      box("a", 0, 0, 4, 2),
      box("b", 0, 2, 2, 2),
      box("c", 2, 2, 2, 1),
      box("d", 0, 4, 3, 1),
    ]);
    expect(layoutIds({ layout: placed })).toEqual(["a", "b", "c", "d"]);
  });

  it("puts a damaged layout right without losing a module", () => {
    const messy = [box("a", 0, 0), box("b", 1, 1), box("a", 0, 6), box("c", 3, 0, 4, 1)];
    const clean = tidy(messy);
    expect(clean.map((place) => place.module).sort()).toEqual(["a", "b", "c"]);
    expect(noOverlaps(clean)).toBe(true);
    // A layout that is already right is left as it is.
    const fine = [box("a", 0, 0, 2, 2), box("b", 2, 0, 2, 2)];
    expect(tidy(fine)).toEqual(fine);
  });
});

describe("the screen on the grid", () => {
  const kernel = createKernel({
    modules: [
      { ...tasks, size: { w: 2, h: 2 }, minSize: { w: 2, h: 2 }, maxSize: { w: 4, h: 4 } },
      { ...note, minSize: { w: 2, h: 2 }, maxSize: { w: 4, h: 3 } },
    ],
    locales: ["es", "en"],
  });
  const read = (raw: unknown): Doc => {
    const doc = kernel.read(raw);
    if (!doc) throw new Error("Not a document");
    return doc;
  };

  it("reads a plan from before the grid as one column, in its order", () => {
    const doc = read({
      schemaVersion: 2,
      layout: ["note", "tasks", "gone"],
      modules: { gone: { v: 3, data: { kept: true } } },
    });
    expect(doc.schemaVersion).toBe(3);
    expect(doc.layout).toEqual([
      box("note", 0, 0, 4, 3),
      box("tasks", 0, 3, 4, 2),
      box("gone", 0, 5, 4, 3),
    ]);
    expect(doc.modules.gone).toEqual({ v: 3, data: { kept: true } });
  });

  it("puts right overlapping boxes it reads, and refuses what is not a layout", () => {
    const doc = read({
      schemaVersion: 3,
      layout: [box("note", 0, 0), box("tasks", 0, 1)],
      modules: {},
    });
    expect(doc.layout).toEqual([box("note", 0, 0), box("tasks", 0, 2)]);
    for (const layout of [
      [box("note", 4, 0)],
      [{ ...box("note", 0, 0), w: 5 }],
      ["note"],
      [{ module: "note" }],
    ])
      expect(kernel.read({ schemaVersion: 3, layout, modules: {} })).toBeNull();
  });

  it("gives each module its size when it comes on screen", () => {
    const empty = kernel.empty(["note", "tasks"]);
    expect(empty.layout).toEqual([box("note", 0, 0, 4, 3), box("tasks", 0, 3, 2, 2)]);
    const used = kernel.apply(kernel.empty(["note"]), [
      { op: "tasks.add", day: "mon", title: "Leer" },
    ]).doc;
    expect(at(used.layout, "tasks")).toEqual([0, 3, 2, 2]);
  });

  it("places a module in a cell by voice, and what is there moves down", () => {
    const start = kernel.empty(["note", "tasks"]);
    const result = kernel.apply(start, [
      { op: "layout.place", module: "Tareas", column: 3, row: 1 },
    ]);
    expect(at(result.doc.layout, "tasks")).toEqual([2, 0, 2, 2]);
    expect(at(result.doc.layout, "note")).toEqual([0, 2, 4, 3]);
    expect(result.changes).toEqual([
      { kind: "move", module: "app", scope: "app", label: "tasks", data: { column: 3, row: 1 } },
    ]);
    // A column too far right for its width is the last one it fits in, and a row far below
    // everything is the first free one.
    const edge = kernel.apply(start, [{ op: "layout.place", module: "tasks", column: 4, row: 9 }]);
    expect(at(edge.doc.layout, "tasks")).toEqual([2, 3, 2, 2]);
    // Where it already is: nothing to do.
    const same = kernel.apply(result.doc, [
      { op: "layout.place", module: "tasks", column: 3, row: 1 },
    ]);
    expect(same.rejected[0]?.reason).toBe("noop");
  });

  it("moves a module to the n-th place: it takes that module's cell", () => {
    const start = kernel.empty(["note", "tasks"]);
    const result = kernel.apply(start, [{ op: "layout.move", module: "tasks", position: 1 }]);
    expect(layoutIds(result.doc)).toEqual(["tasks", "note"]);
    expect(at(result.doc.layout, "tasks")).toEqual([0, 0, 2, 2]);
    expect(result.changes[0]?.data).toEqual({ position: 1 });
  });

  it("moves a module to the last place, under everything, and to a place further down", () => {
    const start = kernel.empty(["tasks", "note"]);
    const three = kernel.apply(start, [{ op: "layout.add", module: "nothing" }]);
    expect(three.rejected[0]?.reason).toBe("not_found");
    const last = kernel.apply(start, [{ op: "layout.move", module: "tasks", position: 2 }]);
    expect(layoutIds(last.doc)).toEqual(["note", "tasks"]);
    // Note rises into the room tasks left.
    expect(at(last.doc.layout, "note")).toEqual([0, 0, 4, 3]);
    expect(at(last.doc.layout, "tasks")).toEqual([0, 3, 2, 2]);
    expect(last.changes[0]?.data).toEqual({ position: 2 });
  });

  it("closes the room a module took when it goes", () => {
    const start = kernel.empty(["note", "tasks"]);
    const result = kernel.apply(start, [{ op: "layout.remove", module: "note" }]);
    expect(result.doc.layout).toEqual([box("tasks", 0, 0, 2, 2)]);
  });

  it("takes the whole screen from the editor in one operation", () => {
    const start = kernel.empty(["note", "tasks"]);
    const result = kernel.apply(start, [
      {
        op: "layout.arrange",
        places: [box("tasks", 2, 0, 2, 2), box("note", 0, 2, 4, 3), box("nothing", 0, 0)],
      },
    ]);
    expect(result.doc.layout).toEqual([box("tasks", 2, 0, 2, 2), box("note", 0, 2, 4, 3)]);
    expect(result.changes).toEqual([
      { kind: "move", module: "app", scope: "app", label: "", data: { order: ["tasks", "note"] } },
    ]);
    // Moving a box without changing the order still counts.
    const lower = kernel.apply(result.doc, [
      { op: "layout.arrange", places: [box("tasks", 0, 0, 2, 2), box("note", 0, 2, 4, 3)] },
    ]);
    expect(lower.changes.map((change) => change.kind)).toEqual(["move"]);
    // The same screen again is not a change.
    const again = kernel.apply(lower.doc, [{ op: "layout.arrange", places: lower.doc.layout }]);
    expect(again.rejected[0]?.reason).toBe("noop");
  });

  it("keeps the boxes of modules this build does not know when the editor saves", () => {
    const stored = read({
      schemaVersion: 3,
      layout: [box("note", 0, 0, 4, 3), box("habits", 0, 3, 2, 2)],
      modules: {},
    });
    const result = kernel.apply(stored, [
      { op: "layout.arrange", places: [box("tasks", 0, 3, 4, 2), box("note", 0, 0, 4, 3)] },
    ]);
    expect(at(result.doc.layout, "habits")).toEqual([0, 5, 2, 2]);
    expect(at(result.doc.layout, "tasks")).toEqual([0, 3, 4, 2]);
  });

  it("checks the size a module declares", () => {
    expect(checkModule({ ...note, size: { w: 5, h: 0 } }, { locales: ["es", "en"] })).toEqual(
      expect.arrayContaining([
        expect.stringContaining("size.w"),
        expect.stringContaining("size.h"),
      ]),
    );
  });

  it("keeps the order a position asks for, even for a wide module beside narrow ones", () => {
    const wide = kernel.empty(["note"]);
    const start = kernel.apply(wide, [
      { op: "layout.arrange", places: [box("note", 0, 0, 4, 3), box("tasks", 0, 3, 2, 2)] },
    ]).doc;
    const moved = kernel.apply(start, [{ op: "layout.move", module: "note", position: 2 }]);
    expect(layoutIds(moved.doc)).toEqual(["tasks", "note"]);
    expect(moved.changes[0]?.data).toEqual({ position: 2 });
    // Under everything; tasks rises into the rows it left.
    expect(at(moved.doc.layout, "tasks")).toEqual([0, 0, 2, 2]);
    expect(at(moved.doc.layout, "note")).toEqual([0, 2, 4, 3]);
  });

  it("never pushes a module past the last row", () => {
    const start = kernel.empty(["tasks", "note"]);
    // Far down an empty page means the first free row.
    const far = kernel.apply(start, [{ op: "layout.place", module: "note", column: 1, row: 150 }]);
    expect(at(far.doc.layout, "note")).toEqual([0, 2, 4, 3]);
    const crowded = kernel.apply(start, [
      { op: "layout.arrange", places: [box("tasks", 0, 191, 2, 2), box("note", 0, 191, 4, 3)] },
    ]);
    // Boxes that would end past the last row are laid out again, in reading order.
    expect(crowded.doc.layout.every((place) => place.y <= 191)).toBe(true);
    // A stored layout that making room would push past the last row is laid out again.
    const stored = kernel.read({
      schemaVersion: 3,
      layout: [box("tasks", 0, 191, 2, 2), box("note", 0, 191, 4, 3)],
      modules: {},
    });
    expect(stored?.layout.every((place) => place.y <= 191)).toBe(true);
    expect(stored?.layout.map((place) => place.module).sort()).toEqual(["note", "tasks"]);
  });

  it("resizes by voice to the next size, or the closest to a number of cells", () => {
    const start = kernel.empty(["tasks", "note"]);
    expect(at(start.layout, "tasks")).toEqual([0, 0, 2, 2]);
    const bigger = kernel.apply(start, [{ op: "layout.resize", module: "Tareas", size: "bigger" }]);
    // 2×2 → 4×2, the next step of the ladder: what it now covers moves down.
    expect(at(bigger.doc.layout, "tasks")).toEqual([0, 0, 4, 2]);
    expect(at(bigger.doc.layout, "note")).toEqual([0, 2, 4, 3]);
    expect(bigger.changes).toEqual([
      {
        kind: "update",
        module: "app",
        scope: "app",
        label: "tasks",
        data: { columns: 4, rows: 2 },
      },
    ]);
    const wide = kernel.apply(start, [{ op: "layout.resize", module: "tasks", columns: 4 }]);
    expect(at(wide.doc.layout, "tasks")).toEqual([0, 0, 4, 2]);
    const huge = kernel.apply(start, [
      { op: "layout.resize", module: "tasks", columns: 4, rows: 8 },
    ]);
    expect(at(huge.doc.layout, "tasks")).toEqual([0, 0, 4, 4]);
    // Already the smallest, or the same size: nothing to do.
    const smaller = kernel.apply(start, [
      { op: "layout.resize", module: "tasks", size: "smaller" },
    ]);
    expect(smaller.rejected[0]?.reason).toBe("limit");
    const same = kernel.apply(start, [
      { op: "layout.resize", module: "tasks", columns: 2, rows: 2 },
    ]);
    expect(same.rejected[0]?.reason).toBe("noop");
  });

  it("snaps what the editor sends to allowed sizes, and keeps sizes from another build", () => {
    const start = kernel.empty(["tasks", "note"]);
    const arranged = kernel.apply(start, [
      { op: "layout.arrange", places: [box("tasks", 0, 0, 1, 3), box("note", 0, 3, 4, 3)] },
    ]);
    expect(at(arranged.doc.layout, "tasks")).toEqual([0, 0, 2, 3]);
    expect(arranged.changes).toEqual([
      {
        kind: "update",
        module: "app",
        scope: "app",
        label: "tasks",
        data: { columns: 2, rows: 3 },
      },
    ]);
    // A size and a new order: a line for each.
    const both = kernel.apply(start, [
      { op: "layout.arrange", places: [box("tasks", 0, 3, 4, 2), box("note", 0, 0, 4, 3)] },
    ]);
    expect(both.changes.map((change) => change.kind)).toEqual(["update", "move"]);
    // Another module sent further down than the size pushed it rises back: only the size.
    const moved = kernel.apply(start, [
      { op: "layout.arrange", places: [box("tasks", 0, 0, 2, 3), box("note", 0, 6, 4, 3)] },
    ]);
    expect(moved.changes.map((change) => change.kind)).toEqual(["update"]);
    // Only pushed by the size: no move line.
    const pushed = kernel.apply(start, [
      { op: "layout.arrange", places: [box("tasks", 0, 0, 2, 3), box("note", 0, 3, 4, 3)] },
    ]);
    expect(pushed.changes.map((change) => change.kind)).toEqual(["update"]);
    const stored = kernel.read({
      schemaVersion: 3,
      layout: [box("tasks", 1, 0, 1, 1), box("note", 0, 4, 1, 8)],
      modules: {},
    });
    // A size this build does not offer is kept as read: a newer build may offer it. A stored
    // gap closes on reading (note rises), the size stays.
    expect(at(stored!.layout, "tasks")).toEqual([1, 0, 1, 1]);
    expect(at(stored!.layout, "note")).toEqual([0, 0, 1, 8]);
    // An unrelated change leaves the size alone too.
    const ticked = kernel.apply(stored!, [
      { op: "layout.place", module: "tasks", column: 3, row: 1 },
    ]);
    expect(at(ticked.doc.layout, "note")).toEqual([0, 0, 1, 8]);
  });

  it("tells the model the sizes a module on screen allows", () => {
    const prompt = userPrompt(kernel, { doc: kernel.empty(["tasks"]), input: "hola" });
    expect(prompt).toContain("tasks (column 1, row 1, 2×2; any size from 2×2 to 4×4)");
  });
});

describe("sizes", () => {
  const sizes = allowedSizes({
    size: { w: 2, h: 2 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 4, h: 3 },
  });

  it("are every box from the smallest to the largest a module allows, smallest first", () => {
    expect(sizes).toEqual([
      { w: 2, h: 2 },
      { w: 2, h: 3 },
      { w: 3, h: 2 },
      { w: 4, h: 2 },
      { w: 3, h: 3 },
      { w: 4, h: 3 },
    ]);
    // By default, all of them: one cell to the whole width eight rows down.
    const all = allowedSizes({});
    expect(all).toHaveLength(32);
    expect(all[0]).toEqual({ w: 1, h: 1 });
    expect(all.at(-1)).toEqual({ w: 4, h: 8 });
  });

  it("step one cell at a time, keeping the other side, so the opposite key undoes it", () => {
    expect(stepSize(sizes, { w: 2, h: 2 }, "wider")).toEqual({ w: 3, h: 2 });
    expect(stepSize(sizes, { w: 3, h: 2 }, "narrower")).toEqual({ w: 2, h: 2 });
    expect(stepSize(sizes, { w: 2, h: 2 }, "taller")).toEqual({ w: 2, h: 3 });
    expect(stepSize(sizes, { w: 2, h: 3 }, "shorter")).toEqual({ w: 2, h: 2 });
    expect(stepSize(sizes, { w: 2, h: 2 }, "shorter")).toBeNull();
    expect(stepSize(sizes, { w: 4, h: 3 }, "wider")).toBeNull();
  });

  it("go bigger and smaller along the ladder a person names, then by cells", () => {
    const all = allowedSizes({});
    expect(stepSize(all, { w: 1, h: 1 }, "bigger")).toEqual({ w: 2, h: 2 });
    expect(stepSize(all, { w: 2, h: 2 }, "bigger")).toEqual({ w: 4, h: 2 });
    expect(stepSize(all, { w: 3, h: 3 }, "bigger")).toEqual({ w: 4, h: 4 });
    expect(stepSize(all, { w: 4, h: 4 }, "smaller")).toEqual({ w: 4, h: 2 });
    expect(stepSize(all, { w: 4, h: 8 }, "bigger")).toBeNull();
    // Neither side goes the other way while a step that keeps it is there.
    expect(stepSize(all, { w: 3, h: 3 }, "smaller")).toEqual({ w: 2, h: 2 });
    expect(stepSize(all, { w: 2, h: 8 }, "bigger")).toEqual({ w: 4, h: 8 });
    expect(stepSize(all, { w: 1, h: 8 }, "smaller")).toEqual({ w: 1, h: 1 });
    // Past the last step this module's ladder has, the next size by cells that holds this one.
    expect(stepSize(sizes, { w: 4, h: 2 }, "bigger")).toEqual({ w: 4, h: 3 });
    expect(stepSize(sizes, { w: 3, h: 3 }, "smaller")).toEqual({ w: 2, h: 2 });
  });

  it("snap to the closest allowed size", () => {
    expect(nearestSize(sizes, { w: 1, h: 1 })).toEqual({ w: 2, h: 2 });
    expect(nearestSize(sizes, { w: 4, h: 8 })).toEqual({ w: 4, h: 3 });
    expect(nearestSize(sizes, { w: 4 }, { w: 2, h: 2 })).toEqual({ w: 4, h: 2 });
  });

  it("are checked: inside the grid, the smallest not larger than the largest, the default between", () => {
    const problems = checkModule(
      { ...note, size: { w: 2, h: 2 }, minSize: { w: 3, h: 3 }, maxSize: { w: 5, h: 9 } },
      { locales: ["es", "en"] },
    );
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining("maxSize.w"),
        expect.stringContaining("maxSize.h"),
        expect.stringContaining("within minSize and maxSize"),
      ]),
    );
    const backwards = checkModule(
      { ...note, minSize: { w: 4, h: 4 }, maxSize: { w: 2, h: 2 } },
      { locales: ["es", "en"] },
    );
    expect(backwards).toEqual(expect.arrayContaining([expect.stringContaining("not be larger")]));
  });
});

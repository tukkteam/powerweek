import { describe, expect, it } from "vitest";
import { panelFor, sharingPanel, layoutIds, parseOutput, userPrompt } from "../src";
import { createWeekKernel, weekLoads } from "../src/week";
import { tasks, note } from "./toy";

const k = createWeekKernel({ modules: [tasks, note], locales: ["es", "en"] });
const start = k.apply(k.empty(["tasks", "note"]), [
  { op: "tasks.add", day: "sun", title: "Read" },
]).doc;
const weekend = k.apply(start, [
  { op: "layout.remove", module: "tasks", days: ["sat", "sun"] },
]).doc;

describe("recurring panels", () => {
  it("hides without deleting, protects hidden days and keeps custom layouts when the default changes", () => {
    expect(weekend.modules).toEqual(start.modules);
    expect(sharingPanel(weekend, "sat")).toEqual(["sat", "sun"]);
    expect(weekLoads(k, weekend).sun.count).toBe(0);
    expect(k.apply(weekend, [{ op: "day.clear", day: "sun" }]).doc.modules).toEqual(start.modules);
    const changed = k.apply(weekend, [{ op: "layout.remove", module: "note" }]).doc;
    expect(layoutIds(panelFor(changed, "fri"))).toEqual(["tasks"]);
    expect(layoutIds(panelFor(changed, "sat"))).toEqual(["note"]);
    expect(k.read(changed)).toEqual(changed);
    const reset = k.apply(changed, [{ op: "layout.reset", days: ["sun"] }]);
    expect(reset.changes).toHaveLength(1);
    expect(reset.doc.layouts?.sun).toBeUndefined();
    expect(weekLoads(k, reset.doc).sun.count).toBe(1);
    expect(reset.doc.layouts?.sat).toEqual(weekend.layouts?.sat);
  });
  it("shares, separates, empties and restores a panel", () => {
    const shared = k.apply(weekend, [{ op: "layout.share", from: "sat", days: ["fri"] }]).doc;
    expect(sharingPanel(shared, "fri")).toEqual(["fri", "sat", "sun"]);
    const empty = k.apply(shared, [{ op: "layout.remove", module: "note", days: ["sat"] }]).doc;
    expect(panelFor(empty, "sat").layout).toEqual([]);
    expect(sharingPanel(empty, "fri")).toEqual(["fri", "sun"]);
    expect(k.apply(empty, [{ op: "layout.reset", days: ["sat", "fri", "sun"] }]).doc).toEqual(
      start,
    );
  });
  it("rejects malformed or unavailable targets atomically", () => {
    for (const operation of [
      { op: "layout.remove", module: "tasks", days: ["today"] },
      { op: "layout.remove", module: "tasks", day: "sat" },
      { op: "layout.reset", days: [] },
      { op: "layout.add", module: "alien", days: ["sat"] },
      { op: "layout.move", module: "tasks", position: 2, days: ["mon", "sat"] },
    ]) {
      const result = k.apply(weekend, [operation]);
      expect(result.rejected).toHaveLength(1);
      expect(result.doc).toBe(weekend);
    }
    expect(k.read({ ...start, layouts: { bad: [] } })).toBeNull();
  });
  it("reads weekdays in both languages and describes custom panels", () => {
    const parsed = parseOutput(
      k,
      JSON.stringify({
        operations: [
          { op: "layout.place", module: "note", column: 1, row: 1, days: ["sábado", "Sunday"] },
        ],
      }),
    );
    const doc = k.apply(start, parsed!.operations).doc;
    expect(layoutIds(panelFor(doc, "sun"))).toEqual(["note", "tasks"]);
    expect(userPrompt(k, { doc, input: "?" })).toContain("sat: note");
  });
});

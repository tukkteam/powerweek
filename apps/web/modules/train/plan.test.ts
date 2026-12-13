import { describe, expect, it } from "vitest";
import { planExercises } from "./plan";

// The body of the card, measured: a phone is about 344 px wide at 4 columns, 152 at 2; a desktop
// about 1185 and 570.
describe("planExercises", () => {
  it("shows every tile and the muscle map when there is room for both", () => {
    // A desktop at 4 columns by 4 rows: one row of six tiles, the map above them.
    expect(planExercises(6, { width: 1185, height: 380 })).toMatchObject({
      kind: "tiles",
      columns: 6,
      map: "top",
      shown: 6,
    });
    // A desktop at 2 columns by 6 rows: tiles in three columns, the map above them.
    expect(planExercises(6, { width: 570, height: 600 })).toMatchObject({
      kind: "tiles",
      columns: 3,
      map: "top",
      shown: 6,
    });
    // Wide and tall with few exercises: the map beside them.
    expect(planExercises(3, { width: 900, height: 260 })).toMatchObject({
      kind: "tiles",
      map: "side",
    });
  });

  it("drops the map before it drops a tile, and puts it above when there is height for it", () => {
    expect(planExercises(6, { width: 960, height: 210 })).toMatchObject({
      kind: "tiles",
      map: null,
      columns: 6,
    });
    expect(planExercises(3, { width: 520, height: 360 })).toMatchObject({
      kind: "tiles",
      map: "top",
      columns: 3,
    });
  });

  it("makes tiles larger only once every one of them shows, and never past 240 px", () => {
    // Too little room for all six as tiles: a list, not six large tiles to scroll.
    expect(planExercises(6, { width: 1185, height: 150 }).kind).toBe("list");
    const roomy = planExercises(4, { width: 1185, height: 600 });
    expect(roomy).toMatchObject({ kind: "tiles", shown: 4 });
    expect(roomy.tile).toBeGreaterThan(168);
    expect(roomy.tile).toBeLessThanOrEqual(240);
  });

  it("never gives the muscle map room the tiles need", () => {
    // A phone at 4 columns, tall: two columns of tiles, and no map squeezing them.
    expect(planExercises(6, { width: 344, height: 700 })).toMatchObject({
      kind: "tiles",
      columns: 2,
      map: null,
    });
  });

  it("wraps tiles onto more rows when the box grows taller, before it changes form", () => {
    // Two columns on a tall, narrow box: three rows of tiles.
    const tall = planExercises(6, { width: 300, height: 700 });
    expect(tall).toMatchObject({ kind: "tiles", columns: 2, shown: 6 });
  });

  it("turns into a list when tiles would not all fit, so nothing scrolls", () => {
    // A phone at 4 columns by 4 rows.
    expect(planExercises(6, { width: 344, height: 330 })).toMatchObject({
      kind: "list",
      columns: 1,
      shown: 6,
      more: 0,
    });
    // A desktop at 2 columns: two columns of rows.
    expect(planExercises(6, { width: 570, height: 180 })).toMatchObject({
      kind: "list",
      columns: 2,
      shown: 6,
    });
  });

  it("shows as many as fit and counts the rest when even a list is too long", () => {
    expect(planExercises(6, { width: 152, height: 190 })).toEqual({
      kind: "list",
      columns: 1,
      tile: 0,
      row: 46,
      map: null,
      shown: 3,
      more: 3,
    });
    // One row of room: it counts them all. None: the header says enough.
    expect(planExercises(6, { width: 152, height: 60 })).toMatchObject({ shown: 0, more: 6 });
    expect(planExercises(6, { width: 152, height: 20 })).toMatchObject({ shown: 0, more: 0 });
  });

  it("gets more out of every step it grows", () => {
    // From small to large, a phone card at 4 columns: a list with more, a full list, then tiles.
    const heights = [150, 330, 700];
    const plans = heights.map((height) => planExercises(6, { width: 344, height }));
    expect(plans.map((plan) => plan.shown)).toEqual([2, 6, 6]);
    expect(plans.map((plan) => plan.kind)).toEqual(["list", "list", "tiles"]);
  });
});

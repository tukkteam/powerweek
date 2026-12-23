import { describe, expect, it } from "vitest";
import { MAP, planTiles, TILE } from "./plan";

// The body of the card, measured: a phone is about 344 px wide at 4 columns, 152 at 2; a desktop
// about 1185 and 570.
describe("planTiles", () => {
  it("shows every tile and the muscle map when there is room for both", () => {
    // A desktop at 4 columns by 4 rows: one row of six tiles, the map beside them.
    expect(planTiles(6, { width: 1185, height: 380 })).toMatchObject({ columns: 6, map: "side" });
    // A desktop at 2 columns by 6 rows: tiles in three columns, the map above them.
    expect(planTiles(6, { width: 570, height: 600 })).toMatchObject({ columns: 3, map: "top" });
    // Wide and tall with few exercises: the map beside them.
    expect(planTiles(3, { width: 900, height: 260 })).toMatchObject({ map: "side" });
  });

  it("drops the map before it drops a tile, and puts it above when there is height for it", () => {
    expect(planTiles(6, { width: 960, height: 210 })).toMatchObject({ map: null, columns: 6 });
    expect(planTiles(3, { width: 520, height: 360 })).toMatchObject({ map: "top", columns: 3 });
  });

  it("makes tiles larger only once every one of them shows, and never taller than the map", () => {
    // Too little room for all six as tiles: a list, not six large tiles to scroll.
    expect(planTiles(6, { width: 1185, height: 150 })).toBeNull();
    const roomy = planTiles(4, { width: 1185, height: 600 })!;
    expect(roomy.tile).toBe(TILE.max);
    // A tile as tall as the muscle map: its figure (4:3) and its text.
    expect(Math.round(TILE.max * 0.75 + TILE.text)).toBeLessThanOrEqual(MAP.tall);
    expect(Math.round(TILE.max * 0.75 + TILE.text)).toBeGreaterThan(MAP.tall - 2);
    // Tiles as large as they get either way: in one row, which leaves room for the map.
    expect(roomy.columns).toBe(4);
  });

  it("never gives the muscle map room the tiles need", () => {
    // A phone at 4 columns, tall: two columns of tiles, and no map squeezing them.
    expect(planTiles(6, { width: 344, height: 700 })).toMatchObject({ columns: 2, map: null });
  });

  it("wraps tiles onto more rows when the box grows taller, before it changes form", () => {
    expect(planTiles(6, { width: 300, height: 700 })).toMatchObject({ columns: 2 });
  });

  it("is a list when tiles would not all fit, so nothing scrolls", () => {
    // A phone at 4 columns by 4 rows; at 2 columns by 8.
    expect(planTiles(6, { width: 344, height: 330 })).toBeNull();
    expect(planTiles(6, { width: 152, height: 700 })).toBeNull();
  });

  it("in the sheet, takes as many comfortable columns as there are, the map above", () => {
    expect(planTiles(7, { width: 347, height: Infinity })).toMatchObject({
      columns: 2,
      map: "top",
    });
    expect(planTiles(7, { width: 512, height: Infinity })).toMatchObject({
      columns: 3,
      tile: TILE.max,
      map: "top",
    });
  });

  it("keeps a list in a narrow box rather than tiles one under the other", () => {
    // A desktop at 1 column by 6 and by 8 rows, two exercises: the list, with the map and the
    // days ahead, shows more than two large tiles stacked.
    expect(planTiles(2, { width: 256, height: 640 })).toBeNull();
    expect(planTiles(2, { width: 256, height: 800 })).toBeNull();
    // One exercise may still be one tile.
    expect(planTiles(1, { width: 256, height: 640 })).toMatchObject({ columns: 1 });
  });
});

import { describe, expect, it } from "vitest";
import { fitRows, linesIn, roomOf, type Density } from "./room";

// Real boxes on the panel's grid. A phone (Pixel 7): columns of 86, 184, 282 and 380 px; rows
// of 88, 188, 288, 388 px and on. A desktop: columns of 296, 608, 920 and 1232 px; rows of 88,
// 192, 296, 400 px and on.
describe("roomOf", () => {
  it("is a glance in one column of a phone or one row anywhere, shaped by the box", () => {
    expect(roomOf(86, 88)).toMatchObject({ form: "glance", glance: "cell" });
    expect(roomOf(380, 88)).toMatchObject({ form: "glance", glance: "strip" });
    expect(roomOf(1232, 88)).toMatchObject({ form: "glance", glance: "strip" });
    expect(roomOf(86, 388)).toMatchObject({ form: "glance", glance: "tower" });
  });

  it("is compact in two columns of a phone or two rows, full otherwise", () => {
    expect(roomOf(184, 188).form).toBe("compact");
    expect(roomOf(184, 588).form).toBe("compact");
    expect(roomOf(608, 192).form).toBe("compact");
    expect(roomOf(282, 288).form).toBe("full");
    expect(roomOf(296, 400).form).toBe("full");
    expect(roomOf(380, 488)).toMatchObject({ form: "full", tall: true, wide: false });
    expect(roomOf(1232, 400)).toMatchObject({ form: "full", wide: true, tall: false });
  });

  it("is full when nothing bounds it: the whole module, in a sheet", () => {
    expect(roomOf(86, 88, false)).toMatchObject({ form: "full", height: Infinity, tall: true });
  });
});

describe("fitRows", () => {
  const densities: Density<"rich" | "regular" | "dense">[] = [
    { name: "rich", row: 72, column: 280 },
    { name: "regular", row: 52, column: 220 },
    { name: "dense", row: 40, column: 160 },
  ];

  it("takes the richest density at which every item fits", () => {
    expect(fitRows(4, { width: 380, height: 300 }, densities)).toMatchObject({
      density: "rich",
      columns: 1,
      shown: 4,
      more: 0,
    });
    expect(fitRows(5, { width: 380, height: 300 }, densities)).toMatchObject({
      density: "regular",
      shown: 5,
    });
    expect(fitRows(7, { width: 380, height: 300 }, densities)).toMatchObject({
      density: "dense",
      shown: 7,
    });
  });

  it("spreads into columns when the card is wide, before it gives up a density", () => {
    // A desktop at four columns: two columns of rich rows, not rows a screen wide.
    expect(fitRows(8, { width: 1232, height: 300 }, densities)).toMatchObject({
      density: "rich",
      columns: 2,
      shown: 8,
      split: [4, 4],
    });
    // And no more columns than it needs: one, where one fits.
    expect(fitRows(4, { width: 600, height: 300 }, densities)).toMatchObject({
      density: "rich",
      columns: 1,
    });
  });

  it("keeps a single reading order for rows with their own columns, even when some overflow", () => {
    const box = { width: 1232, height: 300 };
    expect(fitRows(5, box, densities, { singleColumn: true })).toMatchObject({
      density: "regular",
      split: [5],
      more: 0,
    });
    expect(fitRows(9, box, densities, { singleColumn: true })).toMatchObject({
      density: "dense",
      split: [6],
      more: 3,
    });
  });

  it("skips a density too wide for the card, so a narrow card is dense, not cramped", () => {
    expect(fitRows(3, { width: 184, height: 600 }, densities)).toMatchObject({
      density: "dense",
      columns: 1,
      shown: 3,
    });
  });

  it("shows as many as fit and counts the rest when even the densest does not fit", () => {
    // One column (300 px is too narrow for two of 160): seven rows of 40 fit in 300 px, and the
    // seventh place says how many more.
    expect(fitRows(12, { width: 300, height: 300 }, densities)).toEqual({
      density: "dense",
      columns: 1,
      row: 40,
      shown: 6,
      more: 6,
      split: [6],
      used: 280,
    });
    // One row of room: it only counts them.
    expect(fitRows(12, { width: 300, height: 45 }, densities)).toMatchObject({
      shown: 0,
      more: 12,
    });
    // Not even that: nothing, the header says what there is.
    expect(fitRows(12, { width: 300, height: 20 }, densities)).toMatchObject({ shown: 0, more: 0 });
    // Two columns of dense rows fit where one does not.
    expect(fitRows(12, { width: 380, height: 300 }, densities)).toMatchObject({
      density: "dense",
      columns: 2,
      shown: 12,
    });
  });

  it("lets rows breathe a little when there is height to spare, never more", () => {
    const fit = fitRows(2, { width: 380, height: 600 }, densities);
    expect(fit.density).toBe("rich");
    expect(fit.row).toBe(90);
    expect(fit.used).toBe(180);
    // Unless something follows the list and wants that height.
    expect(fitRows(2, { width: 380, height: 600 }, densities, { stretch: false })).toMatchObject({
      row: 72,
      used: 144,
    });
  });

  it("shows everything when nothing bounds the card, at the rows' own height", () => {
    expect(fitRows(30, { width: 380, height: Infinity }, densities)).toMatchObject({
      density: "rich",
      shown: 30,
      more: 0,
      row: 72,
    });
  });

  it("shares the columns it takes, leaving none empty", () => {
    // Agenda's densities across a desktop's full width read in three columns: four items go two,
    // one and one.
    const agenda: Density[] = [
      { name: "rich", row: 84, column: 240 },
      { name: "regular", row: 58, column: 230 },
      { name: "dense", row: 40, column: 160 },
    ];
    expect(fitRows(4, { width: 1232, height: 600 }, agenda)).toMatchObject({
      columns: 3,
      split: [2, 1, 1],
    });
    // Rows of their own height too, when each column still fits.
    const heightOf = (index: number, density: Density) =>
      index === 0 ? density.row * 2 : density.row;
    expect(fitRows(4, { width: 1232, height: 600 }, agenda, { heightOf })).toMatchObject({
      columns: 3,
      split: [2, 1, 1],
      used: 252,
    });
  });

  it("packs rows of their own height in order, one column after another", () => {
    // The second item is three rows tall (a slot with options to choose).
    const heightOf = (index: number, density: Density) =>
      index === 1 ? density.row * 3 : density.row;
    expect(fitRows(3, { width: 380, height: 300 }, densities, { heightOf })).toMatchObject({
      density: "regular",
      shown: 3,
    });
    expect(fitRows(4, { width: 300, height: 200 }, densities, { heightOf })).toMatchObject({
      density: "dense",
      shown: 2,
      more: 2,
    });
  });
});

describe("linesIn", () => {
  it("counts whole lines, and has no end when nothing bounds the card", () => {
    expect(linesIn(100, 24)).toBe(4);
    expect(linesIn(10, 24)).toBe(0);
    expect(linesIn(Infinity, 24)).toBe(Infinity);
  });
});

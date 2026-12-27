import type { Place } from "@tukkteam/modules";
import { describe, expect, it } from "vitest";
import {
  type Arrangement,
  boxOf,
  cellAt,
  closestTo,
  edgeScroll,
  lowestRow,
  moveInList,
  moveOnGrid,
  pixelsOf,
  placeForKey,
  pressKey,
  pushedBy,
  resizeStep,
  rubberBand,
  sizeForPull,
  sizeStepOf,
} from "./arrange";

const box = (module: string, x: number, y: number, w: number, h: number): Place => ({
  module,
  x,
  y,
  w,
  h,
});
// Agenda across the top, habits and notes side by side under it, training below.
const places = [
  box("agenda", 0, 0, 4, 3),
  box("habits", 0, 3, 2, 2),
  box("notes", 2, 3, 2, 2),
  box("train", 0, 5, 4, 5),
];
const idle: Arrangement = { places, held: null };
const cell = (state: Arrangement, id: string) => {
  const found = boxOf(state.places, id)!;
  return [found.x, found.y];
};

/** Presses keys on one module's handle, one after another, and keeps every announcement. */
function press(start: Arrangement, id: string, keys: string[]) {
  let state = start;
  const events = [];
  for (const key of keys) {
    const result = pressKey(state, id, key);
    if (!result) {
      events.push(null);
      continue;
    }
    state = result.state;
    events.push(result.event);
  }
  return { state, events };
}

describe("moveOnGrid", () => {
  it("puts a card in a cell and moves down what is in the way", () => {
    const next = moveOnGrid(places, "notes", 0, 0);
    expect(boxOf(next, "notes")).toEqual(box("notes", 0, 0, 2, 2));
    expect(boxOf(next, "agenda")).toEqual(box("agenda", 0, 2, 4, 3));
    expect(pushedBy(places, next, "notes")).toEqual(["agenda", "habits", "train"]);
  });

  it("starts from the screen it is given, so passing over cards leaves them alone", () => {
    const over = moveOnGrid(places, "notes", 0, 0);
    const back = moveOnGrid(places, "notes", 2, 3);
    expect(over).not.toEqual(places);
    expect(back).toEqual(places);
  });

  it("leaves a screen without that module as it is", () => {
    expect(moveOnGrid(places, "fuel", 0, 0)).toEqual(places);
  });
});

describe("pressKey", () => {
  it("picks up with Space or Enter and says which cell the module is in", () => {
    const { state, events } = press(idle, "notes", [" "]);
    expect(state.held).toEqual({ id: "notes", origin: places });
    expect(events[0]).toEqual({ kind: "picked", id: "notes", column: 3, row: 4, pushed: [] });
    expect(press(idle, "notes", ["Enter"]).state.held?.id).toBe("notes");
  });

  it("leaves every other key to the browser until a module is held", () => {
    for (const key of ["ArrowUp", "ArrowDown", "Escape", "Tab", "a"])
      expect(pressKey(idle, "notes", key)).toBeNull();
    expect(pressKey(idle, "fuel", " ")).toBeNull();
  });

  it("moves the held module one cell per arrow, then drops it", () => {
    const { state, events } = press(idle, "notes", [" ", "ArrowLeft", "ArrowUp", "Enter"]);
    // Up into the agenda, it goes above it, and rises to the top: nothing is over it there.
    expect(cell(state, "notes")).toEqual([1, 0]);
    expect(events[1]).toMatchObject({
      kind: "moved",
      column: 2,
      row: 4,
      pushed: ["habits", "train"],
    });
    expect(events[2]).toMatchObject({ kind: "moved", column: 2, row: 1 });
    expect(events[3]).toMatchObject({ kind: "dropped", column: 2, row: 1 });
    expect(state.held).toBeNull();
  });

  it("moves a held module down past the next one, not into a hole it rises out of", () => {
    // Notes sits beside habits; one row down it would rise straight back, so it goes under
    // the next module down in its columns: training.
    const { state, events } = press(idle, "notes", [" ", "ArrowDown"]);
    expect(cell(state, "notes")[1]).toBeGreaterThan(3);
    expect(events[1]).toMatchObject({ kind: "moved" });
    expect(boxOf(state.places, "train")!.y).toBeLessThan(boxOf(state.places, "notes")!.y);
    // At the bottom, the arrow does nothing more.
    const bottom = press(state, "notes", [" ", "ArrowDown", "ArrowDown"]);
    expect(bottom.events.at(-1)).toBeNull();
  });

  it("makes room from the screen as it was picked up, so moving on gives back what it took", () => {
    const { state } = press(idle, "notes", [
      " ",
      "ArrowLeft",
      "ArrowLeft",
      "ArrowRight",
      "ArrowRight",
    ]);
    expect(state.places).toEqual(places);
  });

  it("goes to the top left with Home and below everything with End", () => {
    expect(cell(press(idle, "notes", [" ", "Home"]).state, "notes")).toEqual([0, 0]);
    expect(cell(press(idle, "notes", [" ", "End"]).state, "notes")).toEqual([0, 10]);
  });

  it("keeps an arrow at an edge, so the page does not scroll, and announces nothing", () => {
    const held = press(idle, "agenda", [" "]).state;
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp"])
      expect(pressKey(held, "agenda", key)).toEqual({ state: held, event: null });
  });

  it("puts the whole screen back on Escape", () => {
    const { state, events } = press(idle, "notes", [" ", "ArrowLeft", "ArrowUp", "Escape"]);
    expect(state.places).toEqual(places);
    expect(events[3]).toMatchObject({ kind: "cancelled", column: 3, row: 4 });
  });

  it("leaves keys it does not use to the browser while a module is held", () => {
    const held = press(idle, "notes", [" "]).state;
    expect(pressKey(held, "notes", "Tab")).toBeNull();
    expect(pressKey(held, "notes", "x")).toBeNull();
  });

  it("a key on another module's handle picks that one up instead", () => {
    const held = press(idle, "notes", [" "]).state;
    expect(pressKey(held, "habits", " ")?.state.held?.id).toBe("habits");
  });
});

describe("cellAt", () => {
  // A phone: four columns of 85 px, rows of 88 px, gaps of 12 px.
  const grid = { left: 16, top: 600, cell: 85, row: 88, gap: 12 };

  it("snaps a card's corner to the nearest cell", () => {
    expect(cellAt(16, 600, { w: 2 }, grid)).toEqual({ x: 0, y: 0 });
    expect(cellAt(16 + 97 * 2 - 30, 600 + 100 * 3 + 40, { w: 2 }, grid)).toEqual({ x: 2, y: 3 });
  });

  it("keeps the card inside the grid for its width, and never above the top", () => {
    expect(cellAt(400, 500, { w: 2 }, grid)).toEqual({ x: 2, y: 0 });
    expect(cellAt(-200, 900, { w: 4 }, grid)).toEqual({ x: 0, y: 3 });
  });
});

describe("edgeScroll", () => {
  // A phone: the toolbar sticks with its bottom at 129, the dock starts at 735.
  const free = { top: 129, bottom: 735 };
  const at = (y: number, startY = 400) => edgeScroll(y, startY, free, 839);

  it("leaves the middle of the window alone", () => {
    for (const y of [220, 400, 520, 640]) expect(at(y)).toBe(0);
  });

  it("scrolls up near the top and down near the bottom, faster the closer, up to a limit", () => {
    expect(at(200)).toBeLessThan(0);
    expect(at(150)).toBeLessThan(at(200));
    expect(at(0)).toBe(at(-500));
    expect(at(680)).toBeGreaterThan(0);
    expect(at(720)).toBeGreaterThan(at(680));
    expect(at(839)).toBe(at(2000));
  });

  it("does not scroll for a card picked up inside a zone until it moves towards that edge", () => {
    expect(at(728, 718)).toBe(0);
    expect(at(690, 718)).toBe(0);
    expect(at(760, 718)).toBeGreaterThan(0);
    expect(at(150, 160)).toBe(0);
    expect(at(110, 160)).toBeLessThan(0);
  });

  it("can still reach both edges when picked up right at one of them", () => {
    expect(at(838, 836)).toBeGreaterThan(0);
    expect(at(2, 4)).toBeLessThan(0);
  });

  it("never lets the two zones overlap in a short window", () => {
    const short = { top: 129, bottom: 256 };
    const middle = (129 + 256) / 2;
    expect(edgeScroll(middle, middle, short, 360)).toBe(0);
    expect(edgeScroll(middle + 60, middle, short, 360)).toBeGreaterThan(0);
    expect(edgeScroll(middle - 60, middle, short, 360)).toBeLessThan(0);
  });
});

describe("lowestRow", () => {
  it("is the first row under every other card, so a drag down cannot grow the page for ever", () => {
    expect(lowestRow(places, "train")).toBe(5);
    expect(lowestRow(places, "notes")).toBe(10);
    const grid = { left: 0, top: 0, cell: 85, row: 88, gap: 12 };
    expect(cellAt(0, 5000, { w: 4 }, grid, lowestRow(places, "train"))).toEqual({ x: 0, y: 5 });
  });
});

describe("a list laid out in rows", () => {
  // Five tiles, three to a row, 100 px apart.
  const middles = [0, 1, 2, 3, 4].map((i) => ({ x: 50 + (i % 3) * 100, y: i < 3 ? 40 : 140 }));

  it("finds the place something is over: the closest one, even from outside", () => {
    expect(closestTo({ x: 52, y: 38 }, middles)).toBe(0);
    // Halfway to the next one it changes, and not before.
    expect(closestTo({ x: 98, y: 40 }, middles)).toBe(0);
    expect(closestTo({ x: 102, y: 40 }, middles)).toBe(1);
    expect(closestTo({ x: 150, y: 95 }, middles)).toBe(4);
    // In the empty room after the last one, right under another; and far off the desk.
    expect(closestTo({ x: 250, y: 140 }, middles)).toBe(4);
    expect(closestTo({ x: 270, y: 100 }, middles)).toBe(4);
    expect(closestTo({ x: 270, y: 80 }, middles)).toBe(2);
    expect(closestTo({ x: -500, y: -500 }, middles)).toBe(0);
  });

  it("takes one to another place and leaves the rest in their order", () => {
    const list = ["a", "b", "c", "d"];
    expect(moveInList(list, "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveInList(list, "d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveInList(list, "b", 1)).toEqual(list);
    expect(moveInList(list, "b", 99)).toEqual(["a", "c", "d", "b"]);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });

  it("follows the arrow keys through the rows", () => {
    const go = (key: string, index: number) => placeForKey(key, index, 5, 3);
    expect(go("ArrowRight", 0)).toBe(1);
    expect(go("ArrowRight", 2)).toBe(3);
    expect(go("ArrowLeft", 3)).toBe(2);
    expect(go("ArrowDown", 1)).toBe(4);
    // Nothing under the third one: the last place there is, in the row below.
    expect(go("ArrowDown", 2)).toBe(4);
    expect(go("ArrowUp", 4)).toBe(1);
    expect(go("Home", 4)).toBe(0);
    expect(go("End", 1)).toBe(4);
  });

  it("stays put at the edges, and leaves every other key to the browser", () => {
    const go = (key: string, index: number) => placeForKey(key, index, 5, 3);
    expect(go("ArrowLeft", 0)).toBe(0);
    expect(go("ArrowRight", 4)).toBe(4);
    expect(go("ArrowUp", 2)).toBe(2);
    expect(go("ArrowDown", 3)).toBe(3);
    expect(go("Tab", 1)).toBeNull();
    expect(go("a", 1)).toBeNull();
  });
});

describe("resizing", () => {
  const allowed = [
    { w: 2, h: 2 },
    { w: 2, h: 3 },
    { w: 4, h: 2 },
    { w: 4, h: 3 },
  ];

  it("maps the arrow keys to width and height", () => {
    expect(["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "a"].map(sizeStepOf)).toEqual([
      "wider",
      "narrower",
      "taller",
      "shorter",
      null,
    ]);
  });

  it("grows a card one size and makes room for it, or says there is no size that way", () => {
    const wider = resizeStep(places, "habits", allowed, "wider")!;
    expect(wider.size).toEqual({ w: 4, h: 2 });
    expect(boxOf(wider.places, "habits")).toEqual(box("habits", 0, 3, 4, 2));
    // Notes was beside it: it moves down under it.
    expect(boxOf(wider.places, "notes")).toEqual(box("notes", 2, 5, 2, 2));
    expect(resizeStep(places, "habits", allowed, "shorter")).toBeNull();
  });

  // A phone: four columns of 85 px, rows of 88 px, gaps of 12 px.
  const grid = { left: 0, top: 0, cell: 85, row: 88, gap: 12 };
  const room = 376;

  it("measures a size in pixels", () => {
    expect(pixelsOf({ w: 2, h: 2 }, grid)).toEqual({ w: 182, h: 188 });
    expect(pixelsOf({ w: 4, h: 3 }, grid)).toEqual({ w: 376, h: 288 });
  });

  it("snaps halfway between two sizes, holding the current one a little longer", () => {
    const from = { w: 2, h: 2 };
    // 2 columns are 182 px and 4 are 376: halfway is 279, and the current size holds 5 px past it.
    expect(sizeForPull({ w: 283, h: 188 }, from, allowed, grid, room)).toEqual(from);
    expect(sizeForPull({ w: 286, h: 188 }, from, allowed, grid, room)).toEqual({ w: 4, h: 2 });
    // And back: from 4 columns it holds until a little past halfway the other way.
    expect(sizeForPull({ w: 276, h: 188 }, { w: 4, h: 2 }, allowed, grid, room)).toEqual({
      w: 4,
      h: 2,
    });
    expect(sizeForPull({ w: 260, h: 188 }, { w: 4, h: 2 }, allowed, grid, room)).toEqual(from);
    expect(sizeForPull({ w: 182, h: 260 }, from, allowed, grid, room)).toEqual({ w: 2, h: 3 });
  });

  it("lets a card in the right half reach the full width at the grid's edge", () => {
    // From column 3 there are only 182 px of room to the right.
    expect(sizeForPull({ w: 183, h: 188 }, { w: 2, h: 2 }, allowed, grid, 182)).toEqual({
      w: 2,
      h: 2,
    });
    expect(sizeForPull({ w: 185, h: 188 }, { w: 2, h: 2 }, allowed, grid, 182)).toEqual({
      w: 4,
      h: 2,
    });
  });

  it("changes only the height when pulled down, and only the width when pulled sideways", () => {
    const every = [1, 2, 3, 4].flatMap((w) => [1, 2, 3, 4, 5, 6].map((h) => ({ w, h })));
    const start = pixelsOf({ w: 2, h: 2 }, grid);
    // Down by two rows with the finger drifting 40 px right: still two columns.
    expect(sizeForPull({ w: 222, h: 388 }, { w: 2, h: 2 }, every, grid, room, start)).toEqual({
      w: 2,
      h: 4,
    });
    // Sideways by a column with the finger drifting 40 px down: still two rows.
    expect(sizeForPull({ w: 279, h: 228 }, { w: 2, h: 2 }, every, grid, room, start)).toEqual({
      w: 3,
      h: 2,
    });
  });

  it("does not widen a card in the right half that is pulled down past the grid's edge", () => {
    const every = [1, 2, 3, 4].flatMap((w) => [1, 2, 3, 4, 5, 6].map((h) => ({ w, h })));
    const start = pixelsOf({ w: 2, h: 2 }, grid);
    // From column 3 there are only 182 px of room to the right; the finger ends 10 px past it.
    expect(sizeForPull({ w: 192, h: 388 }, { w: 2, h: 2 }, every, grid, 182, start)).toEqual({
      w: 2,
      h: 4,
    });
    // Pulled mostly sideways, it takes the full width.
    expect(sizeForPull({ w: 192, h: 190 }, { w: 2, h: 2 }, every, grid, 182, start)).toEqual({
      w: 4,
      h: 2,
    });
    // The card gives way at the edge (the frame stops near 182 px) but the pointer goes on: the
    // direction is the pointer's.
    const reached = { w: 382, h: 203 };
    expect(
      sizeForPull({ w: 200, h: 203 }, { w: 2, h: 2 }, every, grid, 182, start, reached),
    ).toEqual({ w: 4, h: 2 });
  });

  it("gives way past a limit, less and less, and never stops following", () => {
    expect(rubberBand(200, 100, 300)).toBe(200);
    const a = rubberBand(320, 100, 300);
    const b = rubberBand(400, 100, 300);
    const c = rubberBand(2000, 100, 300);
    expect(a).toBeGreaterThan(300);
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBeLessThan(80);
    expect(c).toBeLessThan(300 + 48);
    expect(rubberBand(0, 100, 300)).toBeLessThan(100);
    expect(rubberBand(0, 100, 300)).toBeGreaterThan(100 - 48);
  });
});

import { describe, expect, it } from "vitest";
import { CARD_GAP, DAY, DAY_GAP, planAhead, wrapCards } from "@/lib/ahead";

const height = (plan: { rows: number[][] }[]) =>
  plan.reduce((sum, day) => sum + DAY + (day.rows.length - 1) * 34, 0) - DAY_GAP;

describe("wrapCards", () => {
  it("keeps one row when every card fits across", () => {
    expect(wrapCards([80, 80, 80], 240 + 2 * CARD_GAP, 2)).toEqual({ rows: [[0, 1, 2]], more: 0 });
  });

  it("wraps to a second row, and counts what still does not fit", () => {
    expect(wrapCards([120, 120, 120], 260, 2)).toEqual({ rows: [[0, 1], [2]], more: 0 });
    expect(wrapCards([120, 120, 120], 260, 1)).toEqual({ rows: [[0]], more: 2 });
    expect(wrapCards([120, 120, 120, 120, 120], 260, 2)).toEqual({ rows: [[0, 1], [2]], more: 2 });
  });

  it("shortens the card before the count rather than leave it out", () => {
    expect(wrapCards([110, 180, 110, 110], 300, 1)).toEqual({ rows: [[0, 1]], more: 2 });
    expect(wrapCards([110, 110, 260, 90], 302, 2)).toEqual({ rows: [[0, 1], [2]], more: 1 });
  });

  it("always shows the first card, however long or narrow", () => {
    expect(wrapCards([900], 120, 1)).toEqual({ rows: [[0]], more: 0 });
    expect(wrapCards([900, 900], 120, 1)).toEqual({ rows: [[0]], more: 1 });
    expect(wrapCards([], 120, 1)).toEqual({ rows: [[]], more: 0 });
  });
});

describe("planAhead", () => {
  const week = Array.from({ length: 4 }, () => [120, 120, 120]);

  it("shows more days before showing any whole", () => {
    const plan = planAhead(week, { width: 260, height: 4 * DAY - DAY_GAP });
    expect(plan.map((day) => day.rows.length)).toEqual([1, 1, 1, 1]);
  });

  it("gives the room left to the nearest days", () => {
    const plan = planAhead(week, { width: 260, height: 4 * DAY - DAY_GAP + 70 });
    expect(plan.map((day) => day.rows.length)).toEqual([2, 2, 1, 1]);
  });

  it("needs fewer rows in a wider card", () => {
    const rows = (width: number) =>
      planAhead(week, { width, height: Infinity }).reduce((sum, day) => sum + day.rows.length, 0);
    expect(rows(400)).toBeLessThan(rows(260));
  });

  it("never takes more than the height it has", () => {
    for (let width = 90; width <= 900; width += 45)
      for (let room = 0; room <= 600; room += 7) {
        const plan = planAhead([...week, [], [300, 40, 90, 60, 200, 80]], { width, height: room });
        if (plan.length > 0) expect(height(plan)).toBeLessThanOrEqual(room);
      }
  });
});

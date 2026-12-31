import { createClient } from "@supabase/supabase-js";
import { weekDates } from "@tukkteam/modules/week";
import type { Database } from "@/lib/supabase/database.types";
import { layoutIds } from "@tukkteam/modules";
import { describe, expect, it } from "vitest";
import { week } from "@/modules/test-kit";
import { PlanError, readPlan, fetchBests, factsFor } from "./plan-api";

describe("reading a stored plan", () => {
  it("returns the plan when this build recognises it", () => {
    expect(layoutIds(readPlan(week()))).toEqual(["agenda", "train", "fuel", "notes"]);
  });

  it("refuses what it does not recognise, instead of showing an empty plan", () => {
    for (const raw of [undefined, null, {}, { schemaVersion: 4, layout: [], modules: {} }]) {
      let thrown: unknown;
      try {
        readPlan(raw);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(PlanError);
      expect((thrown as PlanError).isOutdated).toBe(true);
    }
  });
});

describe("bounded personal record lookups", () => {
  it("only requests outstanding keys, skips unrelated data and distinguishes missing from unavailable", async () => {
    const queries: URLSearchParams[] = [];
    const responses = [
      [
        { key: "a", value: 100 },
        { key: "a", value: 80 },
        { key: "a", value: 60 },
      ],
      [{ key: "b", value: 0 }],
      [{ key: "d", value: 36.2 }],
    ];
    const db = createClient<Database>("http://localhost:54321", "local-test", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (url) => {
          queries.push(new URL(String(url)).searchParams);
          const data = responses.shift();
          return data
            ? Response.json(data)
            : Response.json({ message: "unavailable" }, { status: 403 });
        },
      },
    });
    const dates = weekDates("2026-12-29");
    await fetchBests(db, dates.mon, []);
    expect(queries).toHaveLength(0);
    const bests = await fetchBests(db, dates.mon, [
      { module: "made-x", keys: ["a", "b", "c"], lower: false },
      { module: "made-x", keys: ["d"], lower: true },
      { module: "made-y", keys: ["e"], lower: false },
    ]);
    expect(queries.map((q) => [q.get("key"), q.get("order"), q.get("limit")])).toEqual([
      ["in.(a,b,c)", "value.desc", "3"],
      ["in.(b,c)", "value.desc", "2"],
      ["in.(d)", "value.asc", "1"],
      ["in.(e)", "value.desc", "1"],
    ]);
    expect(queries[0]?.get("on_date")).toBe("lt.2026-12-28");
    expect(queries[0]?.getAll("value")).toEqual(["gte.0", "lte.1000000"]);
    const facts = factsFor(new Map(), dates, bests);
    expect(facts.beforeWeek("made-x", "a", false)).toBe(100);
    expect(facts.beforeWeek("made-x", "b", false)).toBe(0);
    expect(facts.beforeWeek("made-x", "c", false)).toBeNull();
    expect(facts.beforeWeek("made-x", "d", true)).toBe(36.2);
    expect(facts.beforeWeek("made-y", "e", false)).toBeUndefined();
    expect(facts("made-x", "mon", "a")).toBeUndefined();
  });
});

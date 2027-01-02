import { addDays, type DayKey } from "@tukkteam/modules/week";
import { MAX_VALUE, round } from "@/modules/custom/measurement";
import { LOOKBACK } from "@/modules/custom/links";
import type { Change, Doc, Json, Operation } from "@tukkteam/modules";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json as DbJson } from "@/lib/supabase/database.types";
import { kernel } from "@/modules";

export type Db = SupabaseClient<Database>;

/** Postgres SQLSTATE the RPCs raise when the plan changed since it was read. */
export const VERSION_CONFLICT = "40001";
/** SQLSTATE save_plan raises when this app is older than the stored document. */
export const CLIENT_OUTDATED = "PW001";

export class PlanError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "PlanError";
  }
  get isConflict() {
    return this.code === VERSION_CONFLICT;
  }
  get isOutdated() {
    return this.code === CLIENT_OUTDATED;
  }
}

const toJson = (value: unknown) => value as DbJson;

/**
 * The caller's plan and its version (creates an empty one on first use). Plans from before
 * modules are upgraded on the way in; they are saved in the new shape with the next change.
 */
export async function fetchPlan(db: Db): Promise<{ doc: Doc; version: number }> {
  const { data, error } = await db.rpc("my_plan");
  if (error) throw new PlanError(error.message, error.code);
  const row = data?.[0];
  if (!row) throw new PlanError("Plan not found");
  return { doc: readPlan(row.doc), version: row.version };
}

/**
 * Read a stored plan. Throws when this build does not recognise it, which means a newer build
 * wrote it. An empty plan in its place would look like a lost week, and the next save would
 * make it one.
 */
export function readPlan(raw: unknown): Doc {
  const doc = kernel.read(raw);
  if (!doc) throw new PlanError("This build cannot read the stored plan", CLIENT_OUTDATED);
  return doc;
}

/** Optimistic-concurrency save. Throws PlanError with code 40001 on a stale version. */
export async function savePlan(
  db: Db,
  args: {
    doc: Doc;
    expectedVersion: number;
    source: "assistant" | "manual";
    input?: string;
    operations: readonly Operation[];
    changes: readonly Change[];
  },
): Promise<number> {
  const { data, error } = await db.rpc("save_plan", {
    p_doc: toJson(args.doc),
    p_expected_version: args.expectedVersion,
    p_source: args.source,
    p_input: args.input,
    p_operations: toJson(args.operations),
    p_changes: toJson(args.changes),
  });
  if (error) throw new PlanError(error.message, error.code);
  return data;
}

/** Reverts the change that produced `version`, if nothing changed since. Returns the new version. */
export async function undoPlan(db: Db, version: number, turnId?: string): Promise<number> {
  const { data, error } = turnId
    ? await db.rpc("undo_assistant_turn", { p_id: turnId, p_version: version })
    : await db.rpc("undo_plan", { p_version: version });
  if (error) throw new PlanError(error.message, error.code);
  return data;
}

/**
 * Dated facts: what happened on a calendar date, per module (an item ticked off, a meal option
 * chosen, a count). They live outside the plan, so they have no versions and no undo.
 */
export type Entries = Map<string, Json>;

export const entryKey = (isoDate: string, module: string, key: string) =>
  `${isoDate}|${module}|${key}`;

// Private aggregate inputs, separate from editable facts. A missing result
// means unavailable. A null result means the query found no previous record.
export type Bests = Map<string, number | null>;
type Lookup = { module: string; keys: string[]; lower: boolean };
const bestKey = (module: string, key: string, lower: boolean) => [module, key, lower].join("|");

export async function fetchBests(
  db: Db,
  monday: string,
  sources: Lookup[],
  signal?: AbortSignal,
): Promise<Bests> {
  const bests: Bests = new Map();
  // Only requested fields. Numeric JSONB bounds exclude strings, booleans and objects.
  // The first result for a key wins. Drop resolved keys from subsequent queries
  // so even decades of logs take at most one bounded query per field.
  for (const { module, keys, lower } of sources) {
    const pending = new Set(keys);
    while (pending.size && !signal?.aborted) {
      const query = db
        .from("entries")
        .select("key, value")
        .eq("module", module)
        .in("key", [...pending])
        .lt("on_date", monday)
        .gte("value", 0)
        .lte("value", MAX_VALUE)
        .order("value", { ascending: lower })
        .limit(pending.size);
      const { data, error } = await (signal ? query.abortSignal(signal) : query);
      if (error || !data) break;
      const count = pending.size;
      for (const row of data)
        if (typeof row.value === "number" && pending.delete(row.key))
          bests.set(bestKey(module, row.key, lower), round(row.value));
      if (data.length < count) {
        for (const key of pending) bests.set(bestKey(module, key, lower), null);
        break;
      }
      if (count === pending.size) break;
    }
  }
  return bests;
}

export function factsFor(entries: Entries, dates: Record<DayKey, string>, bests?: Bests) {
  const calendar = new Map<string, string>();
  const read = (moduleId: string, day: DayKey, key: string, daysAgo = 0) => {
    let date = dates[day];
    if (daysAgo) {
      const offset = day + daysAgo;
      if (!calendar.has(offset)) calendar.set(offset, addDays(date, -daysAgo));
      date = calendar.get(offset)!;
    }
    return entries.get(entryKey(date, moduleId, key));
  };
  return Object.assign(read, {
    beforeWeek: (module: string, key: string, lower: boolean) =>
      bests?.get(bestKey(module, key, lower)),
  });
}

export async function fetchEntries(
  db: Db,
  from: string,
  to: string,
  practice: readonly string[] = [],
): Promise<Entries | null> {
  const result: Entries = new Map();
  // A fully populated board can exceed one PostgREST page. Stable ordering
  // also keeps the optional practice window separate from this week's facts.
  const collect = async (start: string, end: string, ids?: readonly string[]) => {
    const size = 500;
    for (let offset = 0; offset < 30000; offset += size) {
      let query = db
        .from("entries")
        .select("on_date, module, key, value")
        .gte("on_date", start)
        .lte("on_date", end);
      if (ids) query = query.in("module", ids);
      const { data, error } = await query
        .order("on_date")
        .order("module")
        .order("key")
        .range(offset, offset + size - 1);
      if (error || !data) return false;
      for (const row of data)
        result.set(entryKey(row.on_date, row.module, row.key), row.value as Json);
      if (data.length < size) return true;
    }
    return false;
  };
  if (!(await collect(from, to))) return null;
  if (practice.length && !(await collect(addDays(from, -LOOKBACK), addDays(from, -1), practice)))
    return null;
  return result;
}

/** Store a fact, or remove it when `value` is null. Resolves false when it could not be saved. */
export async function writeEntry(
  db: Db,
  entry: { userId: string; isoDate: string; module: string; key: string; value: Json | null },
): Promise<boolean> {
  const { error } =
    entry.value === null
      ? await db
          .from("entries")
          .delete()
          .eq("on_date", entry.isoDate)
          .eq("module", entry.module)
          .eq("key", entry.key)
      : await db.from("entries").upsert({
          user_id: entry.userId,
          on_date: entry.isoDate,
          module: entry.module,
          key: entry.key,
          value: entry.value as NonNullable<DbJson>,
        });
  return !error;
}

import {
  DOC_VERSION,
  type Doc,
  type Change,
  type Operation,
  type Rejection,
} from "@tukkteam/modules";
import { dayKeyOf, weekDates } from "@tukkteam/modules/week";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { completeJson, ModelError } from "@/lib/assistant/model";
import { copy } from "@/modules/custom/messages";
import { isCustom } from "@/modules/custom/definition";
import { writeRecords } from "@/lib/assistant/records";
import { previousWeek } from "@/lib/assistant/report";
import { resolveReport } from "@/lib/assistant/resources";
import { toTurn } from "@/lib/assistant/turn";
import { quotedTurn, threadContext, type Context } from "@/lib/assistant/conversation";
import { historyFor } from "@/lib/assistant/turns";
import { buildMessages } from "@/lib/assistant/prompt";
import { locales } from "@/lib/i18n";
import { entryKey, fetchEntries, fetchPlan, PlanError, type Db } from "@/lib/plan-api";
import { recordDate } from "@/lib/record-date";
import { getServerSupabase } from "@/lib/supabase/server";
import { practiceSources } from "@/modules/connections";
import { applyPlan } from "@/modules/registry";
import { readReply, refusal } from "@/lib/assistant/compose";

export const maxDuration = 60;

const BodySchema = z.object({
  input: z.string().trim().min(1).max(600),
  lang: z.enum(locales),
  owner: z.uuid().optional(),
  thread: z.uuid().optional(),
  reference: z.uuid().optional(),
  requestId: z.uuid().optional(),
  last: z.uuid().optional(),
  undos: z.number().int().nonnegative().default(0),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /**
   * The document version the caller reads. A tab left open since before an upgrade does not
   * send it and is turned away: it would not understand the answer, and this way it keeps its
   * plan on screen until it reloads.
   */
  docVersion: z.literal(DOC_VERSION),
});

const LIMITS = { perMinute: 8, perDayAnonymous: 120, perDay: 400 };

type Status = "ok" | "no_changes" | "invalid_output" | "model_error" | "conflict";

export type AssistantErrorCode =
  | "invalid_receipt"
  | "id_conflict"
  | "already_saved"
  | "thread_changed"
  | "bad_request"
  | "unauthorized"
  | "rate_limited"
  | "assistant_unavailable"
  | "assistant_invalid"
  | "conflict"
  | "outdated"
  | "server_error";

const fail = (error: AssistantErrorCode, status: number) =>
  NextResponse.json({ error }, { status });

async function logRequest(
  db: Db,
  userId: string,
  status: Status,
  model: string | null,
  startedAt: number,
) {
  await db
    .from("assistant_requests")
    .insert({ user_id: userId, status, model, latency_ms: Date.now() - startedAt });
}

async function overLimit(db: Db, isAnonymous: boolean): Promise<boolean> {
  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [minute, day] = await Promise.all([
    db
      .from("assistant_requests")
      .select("id", { count: "exact", head: true })
      .gte("created_at", minuteAgo),
    db
      .from("assistant_requests")
      .select("id", { count: "exact", head: true })
      .gte("created_at", dayAgo),
  ]);
  const dayLimit = isAnonymous ? LIMITS.perDayAnonymous : LIMITS.perDay;
  return (minute.count ?? 0) >= LIMITS.perMinute || (day.count ?? 0) >= dayLimit;
}

type Entry = Parameters<Parameters<typeof writeRecords>[5]>[0] & { previous?: Json };
async function prepareRecords(
  db: Db,
  batch: Entry[],
  doc: Doc,
  records: readonly Operation[],
  today: string,
  lang: (typeof locales)[number],
): Promise<{ changes: Change[]; rejected: Rejection[]; failed: number; keptPeak?: boolean }> {
  if (records.length === 0) return { changes: [], rejected: [], failed: 0 };
  // Every date a weekday can mean here: the week on screen, the day before it and the day after.
  const week = weekDates(today);
  const stored = await fetchEntries(
    db,
    recordDate(week.mon, "sun", false),
    recordDate(week.sun, "mon", true),
    practiceSources(doc),
  );
  if (!stored) {
    // What is stored could not be read. Resolving against nothing would count "one more" from
    // zero and write it over the real amount, so nothing is resolved at all.
    return {
      changes: [],
      rejected: records.map((record, index) => ({ index, op: record.op, reason: "unavailable" })),
      failed: records.length,
    };
  }
  return writeRecords(doc, records, today, lang, stored, async (entry) => {
    batch.push({
      ...entry,
      previous: stored.get(entryKey(entry.isoDate, entry.module, entry.key)),
    });
    return true;
  });
}

/**
 * The assistant turns a sentence into typed operations: load the caller's plan → ask the model
 * → validate → apply through the modules → save a new version (with the input, operations and
 * changes in the revision log) → return it.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.nextUrl.host) return fail("bad_request", 403);

  const body = BodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("bad_request", 400);
  const { input, lang, today } = body.data;

  const db = await getServerSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (
    !user ||
    ((body.data.requestId || body.data.thread || body.data.owner) && body.data.owner !== user.id)
  )
    return fail("unauthorized", 401);

  if (await overLimit(db, Boolean(user.is_anonymous))) return fail("rate_limited", 429);

  const startedAt = Date.now();
  let current: Awaited<ReturnType<typeof fetchPlan>>;
  try {
    current = await fetchPlan(db);
  } catch (error) {
    // A plan this build cannot read was written by a newer one: the page has to reload.
    if (!(error instanceof PlanError && error.isOutdated)) return fail("server_error", 500);
    await logRequest(db, user.id, "conflict", null, startedAt);
    return fail("outdated", 409);
  }

  let modelName: string | null = null;
  let parsed: ReturnType<typeof readReply>;
  let history: Context | undefined;
  const { thread, reference, requestId = crypto.randomUUID(), last, undos } = body.data;
  const identity = JSON.stringify([input, lang, today, thread, last, reference, undos]);
  const store = historyFor(db, user.id);
  if (body.data.requestId) {
    const { data, error } = await db
      .from("assistant_turns")
      .select("thread_id,payload")
      .eq("user_id", user.id)
      .eq("id", requestId)
      .limit(1);
    if (error) return fail("server_error", 500);
    const previous = data[0];
    if (previous) {
      const payload = previous.payload as { request?: { identity?: string } };
      return fail(
        previous.thread_id === (thread ?? requestId) && payload.request?.identity === identity
          ? "already_saved"
          : "id_conflict",
        409,
      );
    }
  }
  let quoted: string | undefined;
  if (thread) {
    const turns = await store.load(thread).catch(() => null);
    if (!turns) return fail("server_error", 500);
    if (turns.at(-1)?.id !== last || turns.filter((t) => t.context.undone).length !== undos)
      return fail("thread_changed", 409);
    quoted = quotedTurn(turns, thread, reference);
    history = threadContext(turns, thread, input, quoted);
  }
  const respond = async (
    result: Parameters<typeof toTurn>[0],
    entries: Entry[] = [],
    plan?: { doc: Doc; expected: number; operations: Operation[]; changes: Change[] },
  ) => {
    const turn = toTurn(result, { input, lang, today, thread, reference: quoted, requestId });
    const { id, thread: threadId, answer, actions, skipped, version, context } = turn;
    const { data, error } = await db.rpc("commit_assistant_turn", {
      p_id: id,
      p_thread: threadId,
      p_payload: {
        answer,
        actions,
        skipped,
        version,
        context,
        reference: quoted,
        request: { identity, last, undos, version: current.version },
      },
      p_entries: entries as Json,
      p_plan: plan as Json | undefined,
    });
    if (error?.code === "PW002" || data === "already_saved" || data === "id_conflict") {
      await logRequest(db, user.id, "conflict", modelName, startedAt);
      return fail(
        error ? "thread_changed" : data === "already_saved" ? "already_saved" : "id_conflict",
        409,
      );
    }
    if (error?.code === "PW004") {
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      return fail("invalid_receipt", 500);
    }
    if (error?.code === "PW003") {
      await logRequest(db, user.id, "conflict", modelName, startedAt);
      return fail("conflict", 409);
    }
    if (error?.code === "40001" || error?.code === "PW001")
      throw new PlanError(error.message, error.code);
    if (error || data !== "saved") {
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      return fail("server_error", 500);
    }
    await logRequest(
      db,
      user.id,
      result.changes.length ? "ok" : "no_changes",
      modelName,
      startedAt,
    );
    return NextResponse.json({ ...result, saved: true, turn });
  };
  const follow = previousWeek(input, history);
  if (follow) parsed = { operations: [], records: [], dropped: 0, reply: "", report: follow };
  else
    try {
      const result = await completeJson(
        buildMessages(
          {
            lang,
            todayIso: today,
            todayKey: dayKeyOf(today),
            doc: current.doc,
            history,
          },
          input,
        ),
      );
      modelName = result.model;
      parsed = readReply(current.doc, result.content, lang, history !== undefined);
    } catch (error) {
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      console.error(
        "assistant: model error",
        error instanceof ModelError ? error.status : undefined,
      );
      return fail("assistant_unavailable", 502);
    }

  if (!parsed) {
    await logRequest(db, user.id, "invalid_output", modelName, startedAt);
    return fail("assistant_invalid", 422);
  }
  const { operations, records, reply, dropped } = parsed;

  if (parsed.report) {
    const privateReply = await resolveReport(db, current.doc, parsed.report, lang, today).catch(
      () => null,
    );
    if (privateReply === null) {
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      return fail("server_error", 500);
    }
    return respond({
      status: "no_changes",
      ...current,
      changes: [],
      rejected: [],
      dropped: 0,
      undoable: false,
      heading: parsed.report.view === "pending" ? copy[lang].remainingItems : copy[lang].report,
      reply: privateReply,
      report: JSON.stringify(parsed.report),
    });
  }

  let applied = applyPlan(current.doc, operations, { lang });
  if (applied.changes.length === 0) {
    const aborted =
      applied.rejected.some((r) => r.reason !== "noop") &&
      operations.some((o) => isCustom(o.op.split(".")[0]!));
    const batch: Entry[] = [];
    const noted = await prepareRecords(db, batch, current.doc, aborted ? [] : records, today, lang);
    const kept =
      noted.keptPeak &&
      !noted.changes.length &&
      !applied.rejected.length &&
      !dropped &&
      noted.rejected.every((r) => r.reason === "noop");
    const done = noted.changes.length > 0;
    if (!done && noted.failed > 0) {
      // Nothing was stored at all: that is an error, not an answer with nothing to change.
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      return fail("server_error", 500);
    }
    return respond(
      {
        status: done ? "ok" : "no_changes",
        doc: current.doc,
        version: current.version,
        changes: noted.changes,
        rejected: [...applied.rejected, ...noted.rejected],
        dropped,
        reply: noted.keptPeak ? copy[lang].retained : reply,
        heading: kept
          ? copy[lang].measure
          : parsed.invalidCreation || operations[0]?.op === "modules.create"
            ? copy[lang].invalid
            : undefined,
        explanation: kept
          ? copy[lang].retained
          : parsed.invalidCreation || operations[0]?.op === "modules.create"
            ? refusal(lang, applied.rejected[0]?.reason)
            : undefined,
        hasRecords: records.length > 0,
        recorded: noted.changes.length,
        // Facts are not plan versions: there is nothing to undo.
        undoable: false,
      },
      batch,
    );
  }

  const save = async () => {
    const batch: Entry[] = [];
    const noted = await prepareRecords(db, batch, applied.doc, records, today, lang);
    return respond(
      {
        status: "ok",
        doc: applied.doc,
        version: current.version + 1,
        changes: [...applied.changes, ...noted.changes],
        rejected: [...applied.rejected, ...noted.rejected],
        dropped,
        reply: noted.keptPeak ? copy[lang].retained : reply,
        hasRecords: records.length > 0,
        recorded: noted.changes.length,
      },
      batch,
      { doc: applied.doc, expected: current.version, operations, changes: applied.changes },
    );
  };
  try {
    return await save();
  } catch (error) {
    if (!(error instanceof PlanError && (error.isConflict || error.isOutdated))) {
      await logRequest(db, user.id, "model_error", modelName, startedAt);
      return fail("server_error", 500);
    }
    // A conflicting save rolled back the receipt and records too. Recompute the whole batch once.
    try {
      current = await fetchPlan(db);
      applied = applyPlan(current.doc, operations, { lang });
      if (!applied.changes.length) throw new PlanError("Nothing left to apply");
      return await save();
    } catch (again) {
      await logRequest(db, user.id, "conflict", modelName, startedAt);
      return fail(again instanceof PlanError && again.isOutdated ? "outdated" : "conflict", 409);
    }
  }
}

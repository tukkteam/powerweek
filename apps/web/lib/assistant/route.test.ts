import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { DOC_VERSION } from "@tukkteam/modules";
import { applyPlan } from "@/modules/registry";
import { resolveReport } from "./resources";
import { POST } from "@/app/api/assistant/route";
import { agenda, kernel } from "@/modules";
import { readPlan } from "@/lib/plan-api";
import type { Database } from "@/lib/supabase/database.types";
import { safeOutcome, type Context } from "./conversation";

const mocks = vi.hoisted(() => ({ db: vi.fn(), model: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getServerSupabase: mocks.db }));
vi.mock("./model", () => ({ completeJson: mocks.model, ModelError: Error }));

it("checks session ownership before context, saves a correction once and resolves a prior week locally", async () => {
  const owner = crypto.randomUUID();
  let history: Context = [];
  const visible = crypto.randomUUID(),
    requestId = crypto.randomUUID();
  let saved: unknown;
  const thread = crypto.randomUUID();
  let doc = kernel.empty(["agenda"]);
  let version = 1;
  const db = createClient<Database>("http://localhost:54321", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url, init) => {
        const { pathname, searchParams } = new URL(String(url));
        if (pathname.endsWith("/my_plan")) return Response.json([{ doc, version }]);
        if (pathname.endsWith("/commit_assistant_turn")) {
          const { p_id, p_thread, p_payload, p_plan } = JSON.parse(String(init?.body));
          expect(p_payload.request.version).toBe(version);
          expect(p_payload.request.undos).toBe(0);
          if (p_thread === thread) expect(p_payload.request.last).toBe(visible);
          saved = {
            id: p_id,
            user_id: owner,
            thread_id: p_thread,
            payload: p_payload,
            created_at: new Date().toISOString(),
            undone: false,
          };
          if (p_plan) {
            expect(p_plan.expected).toBe(version);
            doc = readPlan(p_plan.doc);
            version++;
          }
          return Response.json("saved");
        }
        if (pathname.endsWith("/assistant_turns")) {
          if (searchParams.has("id"))
            return Response.json(
              saved && searchParams.get("id") === "eq." + (saved as { id: string }).id
                ? [saved]
                : [],
            );
          expect(searchParams.get("user_id")).toBe("eq." + owner);
          expect(searchParams.get("thread_id")).toBe("eq." + thread);
          const row = {
            user_id: owner,
            id: visible,
            thread_id: thread,
            created_at: "2027-01-02T10:00:00Z",
            undone: false,
            payload: {
              context: history[0],
              actions: [],
              answer: "PRIVATE",
              skipped: 0,
              version: null,
            },
          };
          return Response.json([
            {
              ...row,
              user_id: crypto.randomUUID(),
              payload: { ...row.payload, context: { ...history[0], input: "ANOTHER OWNER" } },
            },
            {
              ...row,
              thread_id: crypto.randomUUID(),
              payload: { ...row.payload, context: { ...history[0], input: "ANOTHER THREAD" } },
            },
            row,
          ]);
        }
        if (pathname.endsWith("/entries")) {
          expect(searchParams.getAll("on_date")).toEqual(["gte.2026-12-21", "lte.2026-12-27"]);
          return Response.json([]);
        }
        if (pathname.endsWith("/assistant_requests")) return Response.json([]);
        throw Error("Unexpected data access");
      },
    },
  });
  mocks.db.mockReturnValue({
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from: db.from.bind(db),
    rpc: db.rpc.bind(db),
  });
  const ask = (input: string, thread?: string, id = owner, last = visible) =>
    POST(
      new NextRequest("http://localhost/api/assistant", {
        method: "POST",
        body: JSON.stringify({
          input,
          thread,
          last,
          requestId: thread ? undefined : requestId,
          history: [{ input: "FORGED" }],
          owner: id,
          today: "2027-01-02",
          lang: "es",
          docVersion: DOC_VERSION,
        }),
      }),
    );
  expect((await ask("Otra cuenta", thread, crypto.randomUUID())).status).toBe(401);
  expect(mocks.model).not.toHaveBeenCalled();
  mocks.model.mockResolvedValueOnce({
    model: "test",
    content: JSON.stringify({
      operations: [{ op: "agenda.add", day: "tue", title: "Correr", time: "18:00" }],
      reply: "Martes",
    }),
  });
  const first = await (await ask("Correr el martes")).json();
  expect(first.changes).toHaveLength(1);
  expect(first.saved).toBe(true);
  expect(await (await ask("Correr el martes")).json()).toEqual({ error: "already_saved" });
  expect(await (await ask("Otra cosa")).json()).toEqual({ error: "id_conflict" });
  expect(version).toBe(2);
  const id = kernel.state(doc, agenda).days.tue[0]!.id;
  history = [
    {
      date: "2027-01-02",
      input: "Correr el martes",
      ...safeOutcome(first, first.reply, ["Correr"], 0),
    },
  ];
  mocks.model.mockResolvedValueOnce({
    model: "test",
    content: JSON.stringify({
      operations: [{ op: "agenda.update", id, day: "thu" }],
      reply: "Jueves",
    }),
  });
  expect(
    await (await ask("¿Y la semana anterior?", thread, owner, crypto.randomUUID())).json(),
  ).toEqual({ error: "thread_changed" });
  expect(mocks.model).toHaveBeenCalledTimes(1);
  expect(version).toBe(2);
  const second = await (await ask("Mejor el jueves", thread)).json();
  expect(second.changes).toHaveLength(1);
  expect(kernel.state(doc, agenda).days.thu[0]?.id).toBe(id);
  expect(Object.values(kernel.state(doc, agenda).days).flat()).toHaveLength(1);
  expect(mocks.model.mock.calls[1]?.[0][1].content).toContain("Correr el martes");
  const report = JSON.stringify({ op: "modules.report", module: "agenda", view: "all" });
  expect(JSON.stringify(mocks.model.mock.calls)).not.toMatch(
    /PRIVATE|ANOTHER OWNER|ANOTHER THREAD|FORGED/,
  );
  history = [
    { date: "2027-01-02", input: "¿Qué tengo?", ...safeOutcome({ report }, "PRIVATE", [], 0) },
  ];
  const previous = await (await ask("¿Y la semana anterior?", thread)).json();
  expect(previous.reply).toContain("2026-12-21");
  expect(previous.reply).toContain("2026-12-27");
  expect(previous.reply.match(/2026-12-/g)).toHaveLength(7);
  expect(mocks.model).toHaveBeenCalledTimes(2);
  expect(version).toBe(3);
});

it("returns a weekly shopping list only once", async () => {
  const db = createClient<Database>("http://localhost:54321", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async () => Response.json([]) },
  });
  const { doc } = applyPlan(
    kernel.empty(),
    [
      {
        op: "modules.create",
        definition: {
          name: { es: "Compra", en: "Shopping" },
          period: "week",
          tone: "blue",
          icon: "shopping-cart",
          items: [{ title: "Leche", kind: "check" }],
        },
      },
    ],
    { lang: "es" },
  );
  const result = await resolveReport(
    db,
    doc,
    {
      op: "modules.report",
      module: Object.keys(doc.modules).find((k) => k.startsWith("made-"))!,
      week: true,
      view: "all",
    },
    "es",
    "2027-01-02",
  );
  expect(result?.match(/Leche/g)).toHaveLength(1);
  expect(result).toContain("2026-12-28");
});

import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { conversationSession, type Turn } from "./conversation";
import { historyFor } from "./turns";

const owner = crypto.randomUUID();
it("preserves confirmed undo across a delayed read", async () => {
  const original = turn("Nadar");
  let finish!: (data: Turn[]) => void;
  const session = conversationSession({
    load: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const stop = session.subscribe(() => {});
  session.accept(original);
  const late = session.refresh();
  session.accept({ ...original, context: { ...original.context, undone: true } });
  finish([original]);
  await late;
  expect(session.snapshot()?.turns[0]?.context.undone).toBe(true);
  stop();
});

function turn(input: string): Turn {
  return {
    id: crypto.randomUUID(),
    thread: crypto.randomUUID(),
    at: 1,
    version: 2,
    answer: "ok",
    actions: [],
    skipped: 0,
    context: { input, date: "2027-01-02", reply: "ok", applied: [] },
  };
}

it("retries a failed history read without inserting or updating turns", async () => {
  const original = turn("Nadar");
  const methods: string[] = [];
  const db = createClient<Database>("http://localhost:54321", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (_url, init) => {
        methods.push(init?.method ?? "GET");
        if (methods.length === 1) return Response.json({ message: "offline" }, { status: 403 });
        return Response.json([
          {
            user_id: owner,
            id: original.id,
            thread_id: original.thread,
            created_at: new Date().toISOString(),
            undone: true,
            payload: original,
          },
        ]);
      },
    },
  });
  const session = conversationSession(historyFor(db, owner));
  const stop = session.subscribe(() => {});
  await session.refresh();
  expect(session.snapshot()?.unsaved).toBe(true);
  await session.retry();
  expect(session.snapshot()?.unsaved).toBe(false);
  expect(session.current()?.[0]?.context.undone).toBe(true);
  expect(methods).toEqual(["GET", "GET"]);
  stop();
});

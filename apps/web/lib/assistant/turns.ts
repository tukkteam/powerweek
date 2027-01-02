import type { Db } from "@/lib/plan-api";
import { TurnSchema, type Turn } from "./conversation";

export function historyFor(db: Db, owner: string) {
  const table = () => db.from("assistant_turns");
  return {
    async load(thread?: string, id?: string) {
      const turns: Turn[] = [];
      const size = 100;
      for (let offset = 0; ; offset += size) {
        let query = table()
          .select("user_id,id,thread_id,created_at,payload,undone")
          .eq("user_id", owner);
        if (thread) query = query.eq("thread_id", thread);
        if (id) query = query.eq("id", id);
        const { data, error } = await query
          .order("created_at")
          .order("id")
          .range(offset, offset + size - 1);
        if (error) throw error;
        for (const row of data) {
          if (
            row.user_id !== owner ||
            (id && row.id !== id) ||
            (thread && row.thread_id !== thread)
          )
            continue;
          if (!row.payload || typeof row.payload !== "object") continue;
          const result = TurnSchema.safeParse({
            ...row.payload,
            id: row.id,
            thread: row.thread_id,
            at: Date.parse(row.created_at),
          });
          if (!result.success) continue;
          const turn = result.data;
          turn.context.undone = row.undone || undefined;
          turns.push(turn);
        }
        if (data.length < size) return turns;
      }
    },
  };
}

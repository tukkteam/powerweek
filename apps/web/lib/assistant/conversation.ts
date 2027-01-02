import { z } from "zod";

const MAX_CONTEXT = 48000;
const Outcome = z.strictObject({
  referenced: z.boolean().optional(),
  omitted: z.number().int().nonnegative().optional(),
  input: z.string().min(1).max(600),
  date: z.iso.date(),
  reply: z.string().max(400),
  applied: z.array(z.string().max(200)),
  skipped: z.number().int().nonnegative().optional(),
  undone: z.boolean().optional(),
  report: z.string().max(600).optional(),
});

export const ChatContext = z
  .array(Outcome)
  .refine((turns) => JSON.stringify(turns).length <= MAX_CONTEXT);
export type Context = z.infer<typeof ChatContext>;

export const TurnSchema = z.object({
  id: z.uuid(),
  thread: z.uuid(),
  at: z.number().int().nonnegative(),
  context: Outcome,
  reference: z.uuid().optional(),
  skipped: z.number().int().nonnegative(),
  answer: z.string(),
  actions: z.array(z.string()),
  version: z.number().nullable(),
});
export type Turn = z.infer<typeof TurnSchema>;

export function safeOutcome(
  result: { report?: string; hasRecords?: boolean; recorded?: number },
  answer: string,
  actions: string[],
  skipped: number,
) {
  // Even a refused record (e.g. keeping an earlier peak) discloses a fact.
  const privateResult = !!(result.report || result.hasRecords || result.recorded);
  return {
    reply: privateResult ? "" : answer.slice(0, 400),
    report: result.report,
    applied: actions
      .slice(0, actions.length - (result.recorded ?? 0))
      .map((line) => line.slice(0, 200)),
    skipped: privateResult ? undefined : skipped,
  };
}
export function quotedTurn(turns: Turn[], thread: string, reference?: string) {
  const scoped = turns.filter((t) => t.thread === thread);
  const last = scoped.at(-1);
  const id = reference ?? (last?.context.reply.trim().endsWith("?") ? last.reference : undefined);
  return scoped.find((t) => t.id === id)?.id;
}
export function threadContext(
  turns: Turn[],
  thread: string,
  input = "",
  reference?: string,
): Context {
  const quoted = quotedTurn(turns, thread, reference);
  const full = turns
    .filter((t) => t.thread === thread)
    .map((t) => (t.id === quoted ? { ...t.context, referenced: true } : t.context));
  if (JSON.stringify(full).length <= MAX_CONTEXT) return full;
  const terms = input.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];
  const score = (text: string) => terms.filter((term) => text.toLowerCase().includes(term)).length;
  const hasQuote = full.some((v) => v.referenced);
  const ranked = full
    .map((t, index) => {
      const matches = score(JSON.stringify(t));
      const rank =
        index === full.length - 1
          ? 4
          : t.referenced
            ? 3
            : index >= full.length - 4
              ? 2
              : matches
                ? 1
                : 0;
      return { t, rank, matches, index };
    })
    .sort((a, b) => b.rank - a.rank || b.matches - a.matches || b.index - a.index);
  let remaining = MAX_CONTEXT - 2;
  const selected = new Map<number, Context[number]>();
  for (const { t, index } of ranked) {
    const budget =
      index === full.length - 1 && hasQuote ? Math.min(remaining, MAX_CONTEXT / 2) : remaining;
    let summary = t;
    if (JSON.stringify(t).length + 1 > budget && t.applied.length) {
      let space =
        budget - JSON.stringify({ ...t, applied: [], omitted: t.applied.length }).length - 1;
      const lines = t.applied
        .map((line, i) => ({ line, i, score: score(line) }))
        .sort((a, b) => b.score - a.score);
      const kept = lines
        .filter(({ line }) => {
          const cost = JSON.stringify(line).length + 1;
          if (cost > space) return false;
          space -= cost;
          return true;
        })
        .sort((a, b) => a.i - b.i)
        .map((l) => l.line);
      summary = { ...t, applied: kept, omitted: t.applied.length - kept.length };
    }
    const length = JSON.stringify(summary).length + 1;
    if (length > remaining) continue;
    remaining -= length;
    selected.set(index, summary);
  }
  return [...selected].sort(([a], [b]) => a - b).map(([, value]) => value);
}

interface State {
  turns: Turn[];
  active?: string;
  open: boolean;
  loading: boolean;
  unsaved: boolean;
}
interface HistoryStore {
  load(): Promise<Turn[]>;
}

export function conversationSession(store?: HistoryStore) {
  let state: State | undefined = store
    ? { turns: [], open: false, loading: false, unsaved: false }
    : undefined;
  const pending = new Map<string, { requestId: string; last?: string; undos: number }>();
  const localUndos = new Set<string>();
  const listeners = new Set<() => void>();
  let channel: BroadcastChannel | undefined;
  let generation = 0;
  function update(next: State | undefined) {
    state = next;
    for (const listener of listeners) listener();
  }
  async function refresh() {
    if (!state || !store) return;
    const request = ++generation;
    update({ ...state, loading: true });
    try {
      const data = await store.load();
      if (!state || request !== generation) return;
      const all = new Map(state.turns.map((t) => [t.id, t]));
      for (const t of data) if (!all.get(t.id)?.context.undone) all.set(t.id, t);
      const turns = [...all.values()].sort((a, b) => a.at - b.at);
      update({
        ...state,
        turns,
        active: state.active ?? turns.at(-1)?.thread,
        loading: false,
        unsaved: false,
      });
    } catch {
      if (state && request === generation) update({ ...state, loading: false, unsaved: true });
    }
  }
  function onFocus() {
    if (state?.open) void refresh();
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (typeof window !== "undefined") {
        if ("BroadcastChannel" in window) {
          channel = new BroadcastChannel("pw-chat");
          channel.onmessage = onFocus;
        }
        window.addEventListener("focus", onFocus);
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          generation++;
          channel?.close();
          channel = undefined;
          if (typeof window !== "undefined") window.removeEventListener("focus", onFocus);
        }
      };
    },
    snapshot: () => state,
    current: () => (listeners.size ? state?.turns : undefined),
    refresh,
    retry: refresh,
    request(key: string, visible: { last?: string; undos: number }) {
      const request = pending.get(key) ?? { requestId: crypto.randomUUID(), ...visible };
      pending.set(key, request);
      return request;
    },
    finish(key: string) {
      pending.delete(key);
    },
    invalidate() {
      generation++;
      pending.clear();
      localUndos.clear();
      update(undefined);
    },
    locallyUndone: (id: string) => localUndos.has(id),
    accept(turn: Turn) {
      if (!state || !listeners.size) return;
      if (turn.context.undone) localUndos.add(turn.id);
      const turns = state.turns.some((t) => t.id === turn.id)
        ? state.turns.map((t) => (t.id === turn.id ? turn : t))
        : [...state.turns, turn];
      update({ ...state, turns, active: turn.thread });
      channel?.postMessage("refresh");
    },
    show(open: boolean, thread?: string) {
      if (state) update({ ...state, open, active: thread ?? state.active });
      if (open) void refresh();
    },
  };
}

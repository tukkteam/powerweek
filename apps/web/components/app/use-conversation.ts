"use client";

import { useMemo, useSyncExternalStore } from "react";
import { historyFor } from "@/lib/assistant/turns";
import type { Db } from "@/lib/plan-api";
import { conversationSession } from "@/lib/assistant/conversation";

export function useConversation(owner: string | undefined, db: Db) {
  const session = useMemo(
    () => conversationSession(owner ? historyFor(db, owner) : undefined),
    [owner, db],
  );
  const state = useSyncExternalStore(session.subscribe, session.snapshot, () => undefined);
  return useMemo(() => ({ ...session, ...state }), [session, state]);
}

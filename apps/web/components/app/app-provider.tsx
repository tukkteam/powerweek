"use client";

import {
  DOC_VERSION,
  sharingPanel,
  type Change,
  type Doc,
  type Operation,
  type Rejection,
  type RejectionReason,
} from "@tukkteam/modules";
import { isValidTimeZone, weekDates, zonedToday, type DayKey } from "@tukkteam/modules/week";
import type { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import type { AssistantErrorCode } from "@/app/api/assistant/route";
import type { Locale } from "@/lib/i18n";
import {
  entryKey,
  fetchEntries,
  fetchBests,
  type Bests,
  factsFor,
  fetchPlan,
  PlanError,
  savePlan,
  undoPlan,
  writeEntry,
  type Entries,
} from "@/lib/plan-api";
import { useConversation } from "./use-conversation";
import { toTurn } from "@/lib/assistant/turn";
import { unmet } from "@/lib/receipt";
import { createRecordSync, type RecordSync } from "@/lib/record-sync";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { kernel } from "@/modules";
import { recordSources, practiceSources, type ReadFact } from "@/modules/connections";
import { applyPlan } from "@/modules/registry";
import type { ModuleRecords } from "@/modules/host";

export interface AppUser {
  id: string;
  email: string | null;
  pendingEmail: string | null;
  isAnonymous: boolean;
}

export interface Profile {
  locale: Locale;
  timeZone: string;
  displayName: string | null;
}

interface PanelEdit {
  before: Doc;
  operation: Operation;
  day: DayKey;
  days: DayKey[];
  only: boolean;
  revised: boolean;
}

// Scope changes replay the original gesture against its starting point. Never replay a
// stale snapshot over a newer version from this device or another one.
const scopedOperation = (panel: PanelEdit) => {
  const { operation, before, day, days, only } = panel;
  if (only) return { ...operation, days: [day] };
  return before.layouts?.[day] ? { ...operation, days } : operation;
};

export interface Receipt {
  turn?: string;
  heading?: string;
  panel?: PanelEdit;
  id: number;
  source: "assistant" | "manual";
  changes: Change[];
  /** Version produced by the change, used for undo. Null when nothing changed. */
  version: number | null;
  reply: string;
  /** How many things the assistant asked for that could not be done. */
  skipped: number;
  /** Why, for the first of them; shown instead of the assistant's sentence when nothing changed. */
  problem: RejectionReason | null;
}

export interface Notice {
  id: number;
  tone: "error" | "info";
  text: string;
}

/** "outdated": the stored plan was written by a newer build than this one; only a reload helps. */
type Phase = "loading" | "ready" | "error" | "outdated";

interface AppValue {
  phase: Phase;
  user: AppUser | null;
  profile: Profile;
  /** The person's plan: which modules are on screen and the data of each one. */
  doc: Doc;
  version: number;
  today: { dayKey: DayKey; isoDate: string };
  dates: Record<DayKey, string>;
  selectedDay: DayKey;
  selectDay: (day: DayKey) => void;
  /** The dated facts of one module for the week on screen. */
  readFact: ReadFact;
  recordsOf: (module: string) => ModuleRecords;
  /**
   * Apply operations made by hand. Resolves true once what could be applied is saved, and also
   * when there was nothing to change; false when nothing could be done or the save failed.
   */
  changeScope: (only: boolean) => Promise<void>;
  edit: (operations: Operation[], panelDay?: DayKey) => Promise<boolean>;
  conversation: ReturnType<typeof useConversation>;
  ask: (input: string, thread?: string, reference?: string) => Promise<boolean>;
  thinking: boolean;
  listening: boolean;
  setListening: (listening: boolean) => void;
  receipt: Receipt | null;
  dismissReceipt: () => void;
  undo: () => Promise<void>;
  notice: Notice | null;
  notify: (text: string, tone?: Notice["tone"]) => void;
  dismissNotice: () => void;
  updateProfile: (patch: Partial<Profile>) => Promise<boolean>;
  linkEmail: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<boolean>;
  reload: () => Promise<void>;
}

const AppContext = createContext<AppValue | null>(null);

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
  } catch {
    return "Europe/Madrid";
  }
}

function toAppUser(user: User): AppUser {
  return {
    id: user.id,
    email: user.email || null,
    pendingEmail: user.new_email || null,
    isAnonymous: Boolean(user.is_anonymous),
  };
}

/** A fixed Monday used until the boot effect knows the real date in the user's time zone. */
const PLACEHOLDER_DAY = { dayKey: "mon" as DayKey, isoDate: "2026-01-05" };

export function AppProvider({ children }: { children: ReactNode }) {
  const { lang, dict } = useLocale();
  const router = useRouter();
  const supabase = useMemo(() => getBrowserSupabase(), []);

  const [phase, setPhase] = useState<Phase>("loading");
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<Profile>(() => ({
    locale: lang,
    timeZone: "Europe/Madrid",
    displayName: null,
  }));
  const [doc, setDoc] = useState<Doc>(() => kernel.empty());
  const [version, setVersion] = useState(0);
  // The clock is read in effects only: the shell is prerendered, so render must not depend on "now".
  const [today, setToday] = useState<{ dayKey: DayKey; isoDate: string }>(PLACEHOLDER_DAY);
  const [selectedDay, setSelectedDay] = useState<DayKey>(PLACEHOLDER_DAY.dayKey);
  const [entries, setEntries] = useState<Entries>(() => new Map());
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const docRef = useRef(doc);
  const versionRef = useRef(version);
  const receiptRef = useRef(receipt);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const records = useRef<RecordSync | null>(null);
  const counter = useRef(0);

  const updateReceipt = useCallback((next: Receipt | null) => {
    receiptRef.current = next;
    setReceipt(next);
  }, []);

  const dates = useMemo(() => weekDates(today.isoDate), [today.isoDate]);

  const commit = useCallback((nextDoc: Doc, nextVersion: number) => {
    docRef.current = nextDoc;
    versionRef.current = nextVersion;
    setDoc(nextDoc);
    setVersion(nextVersion);
  }, []);

  const notify = useCallback((text: string, tone: Notice["tone"] = "error") => {
    counter.current += 1;
    setNotice({ id: counter.current, tone, text });
  }, []);

  /** Mutations run one at a time so versions never race each other on this device. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task, task);
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const reload = useCallback(async () => {
    const fresh = await fetchPlan(supabase);
    commit(fresh.doc, fresh.version);
  }, [supabase, commit]);

  // Boot: who is signed in, their plan and their profile.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!data.user) {
        router.replace(`/${lang}/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      setUser(toAppUser(data.user));
      // The plan and the profile are asked for together, but the profile does not wait on the
      // plan: Settings must show the person's own profile even when the plan cannot be read.
      const plan = fetchPlan(supabase);
      plan.catch(() => undefined);
      const profileRow = await supabase
        .from("profiles")
        .select("display_name, locale, time_zone")
        .maybeSingle();
      if (cancelled) return;
      const row = profileRow.data;
      const timeZone =
        row?.time_zone && isValidTimeZone(row.time_zone) ? row.time_zone : browserTimeZone();
      setProfile({
        locale: row?.locale === "en" ? "en" : "es",
        timeZone,
        displayName: row?.display_name ?? null,
      });
      const now = zonedToday(timeZone);
      setToday(now);
      setSelectedDay(now.dayKey);
      const fresh = await plan;
      if (cancelled) return;
      commit(fresh.doc, fresh.version);
      setPhase("ready");
    })().catch((error) => {
      if (cancelled) return;
      setPhase(error instanceof PlanError && error.isOutdated ? "outdated" : "error");
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, router, lang, commit]);

  const userId = user?.id;
  const conversation = useConversation(userId, supabase);
  const { invalidate } = conversation;
  // Keep the session user fresh and leave the app when signed out elsewhere.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (userId && session?.user && session.user.id !== userId)) {
        invalidate();
        updateReceipt(null);
        setUser(null);
        setPhase("loading");
        if (event === "SIGNED_OUT") router.replace(`/${lang}`);
        else window.location.reload();
      } else if (session?.user && (event === "USER_UPDATED" || event === "TOKEN_REFRESHED"))
        setUser(toAppUser(session.user));
    });
    return () => data.subscription.unsubscribe();
  }, [supabase, router, lang, userId, invalidate, updateReceipt]);

  // "Today" follows the clock and the profile's time zone.
  useEffect(() => {
    const tick = () =>
      setToday((previous) => {
        const now = zonedToday(profile.timeZone);
        return now.isoDate === previous.isoDate ? previous : now;
      });
    tick();
    const id = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [profile.timeZone]);

  // Dated facts (ticks, picks, counts) of every module for the visible week: shown at once when
  // tapped, written behind, and never out of step with what is stored (see `record-sync.ts`).
  const generalError = dict.errors.generic;
  // A record comparison must never block the week's editable logs.
  const lookup = useMemo(() => JSON.stringify(recordSources(doc)), [doc]);
  const [bests, setBests] = useState<{
    monday: string;
    userId: string;
    lookup: string;
    values: Bests;
  }>();
  useEffect(() => {
    if (!userId || lookup === "[]") return;
    const controller = new AbortController();
    const update = () => {
      void fetchBests(supabase, dates.mon, JSON.parse(lookup), controller.signal).then((values) => {
        if (!controller.signal.aborted) setBests({ monday: dates.mon, userId, lookup, values });
      });
    };
    update();
    window.addEventListener("online", update);
    return () => {
      controller.abort();
      window.removeEventListener("online", update);
    };
  }, [supabase, userId, dates.mon, lookup]);
  const practice = useMemo(() => practiceSources(doc).join(","), [doc]);
  useEffect(() => {
    if (!userId) return;
    const sync = createRecordSync({
      read: () => fetchEntries(supabase, dates.mon, dates.sun, practice ? practice.split(",") : []),
      write: (fact) => writeEntry(supabase, { userId, ...fact }),
      show: setEntries,
      failed: () => notify(generalError),
    });
    records.current = sync;
    void sync.load();
    // Back online: whatever could not be checked while away is checked now.
    const online = () => sync.retry();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      sync.dispose();
      if (records.current === sync) records.current = null;
    };
  }, [supabase, userId, dates.mon, dates.sun, practice, notify, generalError]);

  const showReceipt = useCallback(
    (
      source: Receipt["source"],
      changes: Change[],
      nextVersion: number | null,
      reply = "",
      skipped: ReturnType<typeof unmet> = { count: 0, problem: null },
      panel?: PanelEdit,
      heading?: string,
      turn?: string,
    ) => {
      counter.current += 1;
      updateReceipt({
        id: counter.current,
        source,
        changes,
        version: nextVersion,
        reply,
        heading,
        turn,
        skipped: skipped.count,
        problem: skipped.problem,
        panel,
      });
    },
    [updateReceipt],
  );

  /** Say why the plan could not be read or saved. One a newer build wrote needs a new page. */
  const explain = useCallback(
    (error: unknown) => {
      if (error instanceof PlanError && error.isOutdated) notify(dict.errors.outdated);
      else notify(navigator.onLine ? dict.errors.generic : dict.errors.network);
    },
    [notify, dict.errors],
  );

  /** What is stored is not what this page had: catch up with it, and say so if it could. */
  const handleConflict = useCallback(async () => {
    try {
      await reload();
    } catch (error) {
      return explain(error);
    }
    notify(dict.errors.conflict);
  }, [reload, explain, notify, dict.errors.conflict]);

  /** What to do when a save fails: catch up after a conflict, otherwise say what happened. */
  const handleSaveError = useCallback(
    async (error: unknown) => {
      // Is it only this copy of the plan that is old, or the page too? Reading it again tells.
      if (error instanceof PlanError && (error.isConflict || error.isOutdated))
        await handleConflict();
      else explain(error);
    },
    [handleConflict, explain],
  );

  // Realtime: other devices' saves arrive here.
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`plan:${user.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "plans", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const row = payload.new as { doc?: unknown; version?: number };
          if (typeof row.version !== "number" || row.version <= versionRef.current) return;
          const next = kernel.read(row.doc);
          if (next) commit(next, row.version);
          // The message did not carry a plan this build can read (a very large one is left out
          // of it, and a newer build may have written it): fetch it, and say so if that fails.
          else void reload().catch(explain);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, user, commit, reload, explain]);

  const changeScope = useCallback(
    (only: boolean) =>
      enqueue(async () => {
        const current = receiptRef.current;
        if (
          !current?.panel ||
          !current.version ||
          current.version !== versionRef.current ||
          current.panel.only === only
        )
          return;
        const panel = { ...current.panel, only, revised: true };
        const operations = [scopedOperation(panel)];
        const result = applyPlan(panel.before, operations, { lang });
        if (!result.changes.length) return;
        try {
          const saved = await savePlan(supabase, {
            doc: result.doc,
            expectedVersion: current.version,
            source: "manual",
            operations,
            changes: result.changes,
          });
          commit(result.doc, saved);
          if (receiptRef.current === current)
            updateReceipt({ ...current, version: saved, changes: result.changes, panel });
        } catch (error) {
          await handleSaveError(error);
        }
      }),
    [enqueue, lang, supabase, commit, updateReceipt, handleSaveError],
  );

  const edit = useCallback(
    (requested: Operation[], panelDay?: DayKey) =>
      enqueue(async () => {
        const before = docRef.current;
        const expected = versionRef.current;
        const panel =
          panelDay && requested.length === 1
            ? {
                before,
                day: panelDay,
                days: sharingPanel(before, panelDay),
                operation: requested[0]!,
                only: false,
                revised: false,
              }
            : undefined;
        const operations = panel ? [scopedOperation(panel)] : requested;
        const result = applyPlan(before, operations, { lang });
        // Nothing to save. Asking for what is already so is not a failure.
        if (result.changes.length === 0)
          return result.rejected.every((rejection) => rejection.reason === "noop");
        commit(result.doc, expected);
        try {
          const saved = await savePlan(supabase, {
            doc: result.doc,
            expectedVersion: expected,
            source: "manual",
            operations,
            changes: result.changes,
          });
          commit(result.doc, saved);
          showReceipt(
            "manual",
            result.changes,
            saved,
            "",
            unmet({ changes: result.changes.length, rejected: result.rejected, dropped: 0 }),
            panel,
          );
          return true;
        } catch (error) {
          commit(before, expected);
          await handleSaveError(error);
          return false;
        }
      }),
    [enqueue, commit, supabase, showReceipt, handleSaveError, lang],
  );

  const ask = useCallback(
    (input: string, thread?: string, reference?: string) =>
      enqueue(async () => {
        const text = input.trim();
        const current = conversation.current();
        if (!text || !userId || !current) return false;

        setNotice(null);
        // Keep the rendered thread head. Only our own queued undo can advance its visible state.
        const visible = conversation.turns?.filter((t) => t.thread === thread) ?? [];
        const key = JSON.stringify([text, thread, reference, lang, today.isoDate]);
        const request = conversation.request(key, {
          last: visible.at(-1)?.id,
          undos: visible.filter((t) => t.context.undone || conversation.locallyUndone(t.id)).length,
        });
        const { requestId } = request;
        async function reconcile() {
          if (!conversation.current()) return false;
          await Promise.allSettled([conversation.refresh(), reload(), records.current?.load()]);
          if (!conversation.current()) return false;
          const found = conversation.current()?.find((t) => t.id === requestId);
          if (found) conversation.finish(key);
          notify(found ? dict.chat.recovered : dict.chat.uncertain);
          return !!found;
        }
        setThinking(true);
        try {
          const response = await fetch("/api/assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              input: text,
              owner: userId,
              thread,
              reference,
              ...request,
              lang,
              today: today.isoDate,
              docVersion: DOC_VERSION,
            }),
          });
          const body = await response.json();
          if (!conversation.current()) return false;
          if (!response.ok) {
            const code = body.error as AssistantErrorCode | undefined;
            if (code === "already_saved" || code === "server_error" || !code) return reconcile();
            conversation.finish(key);
            if (code === "thread_changed") {
              await conversation.refresh();
              notify(dict.chat.changed);
            } else if (code === "unauthorized") {
              router.replace(`/${lang}/login`);
            } else if (code === "conflict") {
              await Promise.allSettled([
                records.current?.load(),
                conversation.refresh(),
                handleConflict(),
              ]);
            } else if (code === "outdated") {
              notify(dict.errors.outdated);
            } else {
              const messages: Partial<Record<AssistantErrorCode, string>> = {
                rate_limited: dict.errors.rateLimited,
                assistant_unavailable: dict.errors.assistantUnavailable,
                assistant_invalid: dict.errors.assistantInvalid,
              };
              notify((code && messages[code]) || dict.errors.generic);
            }
            return false;
          }
          const changes = (body.changes ?? []) as Change[];
          const next = kernel.read(body.doc);
          if (!next) {
            // The answer came from another version of the app. Never show a plan this build
            // did not read: fetch what was really saved, and ask for a reload.
            await reload().catch(() => undefined);
            notify(dict.errors.outdated);
            return false;
          }
          if (changes.length > 0) commit(next, body.version as number);
          if (body.recorded) void records.current?.load();
          const version =
            changes.length && body.undoable !== false ? (body.version as number) : null;
          const skipped = body.explanation
            ? { count: 0, problem: null }
            : unmet({
                changes: changes.length,
                rejected: (body.rejected ?? []) as Rejection[],
                dropped: Number(body.dropped ?? 0),
              });
          const reply = String(body.explanation ?? body.reply ?? "");
          const id = requestId;
          conversation.finish(key);
          conversation.accept(
            body.turn ??
              toTurn(body, {
                input: text,
                lang,
                today: today.isoDate,
                thread,
                requestId,
                reference,
              }),
          );
          if (!conversation.current()) return false;
          showReceipt("assistant", changes, version, reply, skipped, undefined, body.heading, id);
          return true;
        } catch {
          return await reconcile();
        } finally {
          setThinking(false);
        }
      }),
    [
      enqueue,
      lang,
      today.isoDate,
      conversation,
      userId,
      router,
      handleConflict,
      notify,
      commit,
      reload,
      showReceipt,
      dict,
    ],
  );

  const undo = useCallback(() => {
    const original = receiptRef.current;
    return enqueue(async () => {
      const target = original?.version;
      if (!target) return;
      try {
        const panel = original.panel;
        // Changing the scope saved another revision. One Undo must still undo the gesture.
        if (panel?.revised) {
          await savePlan(supabase, {
            doc: panel.before,
            expectedVersion: target,
            source: "manual",
            operations: [],
            changes: [],
          });
        } else await undoPlan(supabase, target, original.turn);
        const turn = conversation.current()?.find((t) => t.id === original.turn);
        if (turn) conversation.accept({ ...turn, context: { ...turn.context, undone: true } });
        await reload();
        if (receiptRef.current === original) updateReceipt(null);
        notify(dict.receipt.undone, "info");
      } catch (error) {
        if (original.turn) {
          await Promise.allSettled([conversation.refresh(), reload()]);
          const confirmed = conversation
            .current()
            ?.find((t) => t.id === original.turn && t.context.undone);
          if (confirmed) {
            conversation.accept(confirmed);
            if (receiptRef.current === original) updateReceipt(null);
            notify(dict.receipt.undone, "info");
            return;
          }
        }
        await handleSaveError(error);
      }
    });
  }, [enqueue, supabase, reload, notify, handleSaveError, updateReceipt, dict, conversation]);

  const prior =
    bests?.monday === dates.mon && bests.userId === userId && bests.lookup === lookup
      ? bests.values
      : undefined;
  const readFact = useMemo(() => factsFor(entries, dates, prior), [entries, dates, prior]);
  const recordsOf = useCallback(
    (module: string): ModuleRecords => ({
      get: (day, key) => entries.get(entryKey(dates[day], module, key)),
      set: (day, key, value) => records.current?.set(dates[day], module, key, value),
    }),
    [entries, dates],
  );

  const updateProfile = useCallback(
    async (patch: Partial<Profile>) => {
      if (!user) return false;
      const { error } = await supabase
        .from("profiles")
        .update({
          ...(patch.locale ? { locale: patch.locale } : {}),
          ...(patch.timeZone ? { time_zone: patch.timeZone } : {}),
          ...(patch.displayName !== undefined ? { display_name: patch.displayName } : {}),
        })
        .eq("id", user.id);
      if (error) {
        notify(dict.errors.generic);
        return false;
      }
      setProfile((previous) => ({ ...previous, ...patch }));
      return true;
    },
    [user, supabase, notify, dict.errors.generic],
  );

  const linkEmail = useCallback(
    async (email: string) => {
      const { data, error } = await supabase.auth.updateUser(
        { email },
        {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(`/${lang}/app/settings`)}`,
        },
      );
      if (error) {
        notify(dict.login.errorEmail);
        return false;
      }
      if (data.user) setUser(toAppUser(data.user));
      return true;
    },
    [supabase, lang, notify, dict.login.errorEmail],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace(`/${lang}`);
    router.refresh();
  }, [supabase, router, lang]);

  const deleteAccount = useCallback(async () => {
    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      notify(dict.errors.generic);
      return false;
    }
    conversation.invalidate();
    await supabase.auth.signOut({ scope: "local" });
    router.replace(`/${lang}`);
    return true;
  }, [supabase, router, lang, notify, dict.errors.generic, conversation]);

  const value = useMemo<AppValue>(
    () => ({
      phase,
      user,
      profile,
      doc,
      version,
      today,
      dates,
      selectedDay,
      selectDay: setSelectedDay,
      recordsOf,
      readFact,
      edit,
      changeScope,
      ask,
      conversation,
      thinking,
      listening,
      setListening,
      receipt,
      dismissReceipt: () => updateReceipt(null),
      undo,
      notice,
      notify,
      dismissNotice: () => setNotice(null),
      updateProfile,
      linkEmail,
      signOut,
      deleteAccount,
      reload,
    }),
    [
      phase,
      user,
      profile,
      doc,
      version,
      today,
      dates,
      selectedDay,
      recordsOf,
      readFact,
      edit,
      changeScope,
      ask,
      conversation,
      thinking,
      listening,
      receipt,
      updateReceipt,
      undo,
      notice,
      notify,
      updateProfile,
      linkEmail,
      signOut,
      deleteAccount,
      reload,
    ],
  );

  return <AppContext value={value}>{children}</AppContext>;
}

export function useApp(): AppValue {
  const value = use(AppContext);
  if (!value) throw new Error("useApp must be used inside <AppProvider>");
  return value;
}

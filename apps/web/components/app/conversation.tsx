"use client";

import { ArrowLeft, ArrowUp, History, MessageCirclePlus, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import { ChatContext } from "@/lib/assistant/conversation";
import { useApp } from "./app-provider";
import { useDialogMotion } from "./use-dialog-motion";

const icon =
  "flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-raised";
export function Conversation() {
  const { conversation: chat, user, ask, receipt, undo, thinking, notice, version } = useApp();
  const { dict, lang } = useLocale();
  const t = dict.chat;
  const ref = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const { dismiss } = useDialogMotion(ref);
  const [history, setHistory] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const turns = chat.turns ?? [];
  const [firstThread] = useState(() => crypto.randomUUID());
  const active = chat.active;
  const thread = useMemo(
    () => chat.turns?.filter((turn) => turn.thread === active) ?? [],
    [chat.turns, active],
  );
  const draft = drafts[active ?? ""] ?? "";
  const busy = sending || thinking || (!!chat.loading && !chat.active);
  const [quoted, setQuoted] = useState<string>();
  const reference = thread.find((t) => t.id === quoted);
  const long = useMemo(
    () => !ChatContext.safeParse(thread.map((t) => t.context)).success,
    [thread],
  );

  useEffect(() => {
    const dialog = ref.current;
    if (!chat.open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport || !dialog || viewport.scale !== 1) return;
      dialog.style.height = viewport.height + "px";
      dialog.style.top = viewport.offsetTop + "px";
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
    };
  }, [chat.open]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history, active, thread.length, busy, chat.open]);

  function select(id: string) {
    setQuoted(undefined);
    chat.show(true, id);
    setHistory(false);
  }
  async function submit() {
    if (!draft.trim() || busy) return;
    setSending(true);
    try {
      if (await ask(draft, active ?? firstThread, reference?.id)) {
        setQuoted(undefined);
        setDrafts((previous) => ({ ...previous, [active ?? ""]: "" }));
      }
    } finally {
      setSending(false);
    }
  }
  const time = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const latest = !history
    ? []
    : [...new Map(turns.map((turn) => [turn.thread, turn])).values()].sort((a, b) => b.at - a.at);
  return (
    <dialog
      ref={ref}
      aria-label={t.title}
      onClose={() => {
        chat.show(false);
        setHistory(false);
      }}
      className="fixed inset-y-auto top-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-md overflow-hidden border-l border-line bg-bg text-ink shadow-float open:flex open:flex-col"
    >
      <header className="flex items-center gap-1 border-b border-line px-3 py-3 pt-[max(12px,env(safe-area-inset-top))]">
        <h2 className="type-heading min-w-0 flex-1 truncate pl-2">
          {history ? t.history : t.title}
        </h2>
        <button
          className={icon}
          type="button"
          disabled={busy}
          aria-label={history ? t.title : t.history}
          title={history ? t.title : t.history}
          onClick={() => {
            setHistory(!history);
            if (!history) void chat.refresh();
          }}
        >
          {history ? <ArrowLeft size={20} /> : <History size={20} />}
        </button>
        <button
          className={icon}
          type="button"
          disabled={busy}
          aria-label={t.new}
          title={t.new}
          onClick={() => select(crypto.randomUUID())}
        >
          <MessageCirclePlus size={20} />
        </button>
        <button className={icon} type="button" aria-label={t.hide} title={t.hide} onClick={dismiss}>
          <X size={20} />
        </button>
      </header>
      {history ? (
        <div className="flex-1 overflow-y-auto p-4">
          {chat.loading ? (
            <p role="status">{dict.common.loading}</p>
          ) : !latest.length ? (
            <p className="type-body">{t.empty}</p>
          ) : null}
          {latest.map((turn) => (
            <button
              type="button"
              key={turn.id}
              aria-current={turn.thread === active || undefined}
              onClick={() => select(turn.thread)}
              className="flex w-full flex-col gap-1 rounded-2xl p-3 text-left hover:bg-surface-raised aria-current:bg-surface"
            >
              <span className="type-label text-ink-muted">{time.format(turn.at)}</span>
              <span className="type-heading line-clamp-2 wrap-anywhere">
                {turns.find((t) => t.thread === turn.thread)?.context.input}
              </span>
              <span className="type-caption line-clamp-1 wrap-anywhere text-ink-muted">
                {turn.answer}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div
            ref={log}
            role="log"
            aria-label={t.title}
            className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 wrap-anywhere"
          >
            {!thread.length && !busy ? <p className="type-body text-ink-muted">{t.hint}</p> : null}
            {thread.map((turn) => (
              <div key={turn.id} className="space-y-3">
                <p className="type-body ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm bg-surface-raised px-4 py-3 whitespace-pre-wrap">
                  <span className="sr-only">{t.you}: </span>
                  {turn.context.input}
                </p>
                <div>
                  {long ? (
                    <button
                      type="button"
                      className="type-caption float-right min-h-11 px-2 text-ink-muted"
                      onClick={() => setQuoted(turn.id)}
                    >
                      {t.quote}
                    </button>
                  ) : null}
                  <p className="type-label mb-1 text-volt-ink">PowerWeek</p>
                  <p className="type-body whitespace-pre-wrap">{turn.answer}</p>
                  {turn.actions.length ? (
                    <ul className="type-caption mt-2 space-y-2 border-l-2 border-volt-ink pl-3 text-ink-muted">
                      {turn.actions.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {turn.skipped && turn.actions.length ? (
                    <p className="type-caption mt-2 text-danger">
                      {dict.receipt.skipped(turn.skipped)}
                    </p>
                  ) : null}
                  {turn.context.undone ? (
                    <p className="type-caption mt-2">{t.undone}</p>
                  ) : receipt?.turn === turn.id && receipt.version === version ? (
                    <button
                      className="type-caption flex min-h-11 items-center gap-2 font-bold"
                      disabled={busy}
                      onClick={() => void undo()}
                    >
                      <Undo2 size={16} />
                      {dict.common.undo}
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {busy ? (
              <p role="status" className="type-label text-volt-ink">
                {dict.dock.thinking}
              </p>
            ) : null}
          </div>
          {notice?.tone === "error" ? (
            <p className="type-caption px-4 text-danger" role="alert">
              {notice.text}
            </p>
          ) : null}
          {reference ? (
            <button
              className="type-caption mx-4 flex min-h-11 items-center gap-2 text-ink-muted"
              aria-label={dict.common.cancel}
              onClick={() => setQuoted(undefined)}
            >
              <span className="truncate">{reference.context.input}</span>
              <X size={16} />
            </button>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="mx-4 mt-2 flex items-end gap-2 rounded-3xl border border-line-strong bg-surface-raised p-2"
          >
            <textarea
              rows={1}
              maxLength={600}
              disabled={busy}
              aria-label={t.ask}
              placeholder={t.ask}
              value={draft}
              onChange={(e) => setDrafts({ ...drafts, [active ?? ""]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              className="max-h-32 min-h-11 min-w-0 flex-1 field-sizing-content resize-none rounded-2xl px-2 py-2.5 text-base leading-6 placeholder:text-ink-muted"
            />
            <button
              type="submit"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-volt text-on-volt disabled:opacity-50"
              aria-label={dict.dock.send}
              disabled={busy || !draft.trim()}
            >
              <ArrowUp size={22} />
            </button>
          </form>
        </>
      )}
      <p className="type-caption px-5 py-3 pb-[max(16px,env(safe-area-inset-bottom))] text-ink-muted">
        {chat.unsaved ? (
          <>
            {t.unsaved}{" "}
            <button type="button" className="underline" onClick={() => void chat.retry()}>
              {t.retry}
            </button>
          </>
        ) : long && !history ? (
          t.full
        ) : user?.isAnonymous ? (
          t.guest
        ) : (
          t.account
        )}
      </p>
    </dialog>
  );
}

"use client";

import type { Change, Doc } from "@tukkteam/modules";
import { panelName } from "./panel-days";
import { MessageCircle, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/app-provider";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import type { Dictionary, Locale } from "@/lib/i18n";
import { describeChange, OP_CLASS, OP_SYMBOL, whereChanged } from "@/lib/format";
import { kernelFor } from "@/modules/registry";
import { toneStyle } from "@/modules/look";

const VISIBLE = 5;

/** Proof of every edit: what changed, in which day, and one tap to undo it. */
export function ChangeReceipt() {
  const {
    conversation,
    listening,
    thinking,
    doc,
    receipt,
    dismissReceipt,
    undo,
    dates,
    changeScope,
  } = useApp();
  const { lang, dict } = useLocale();
  const [hold, setHold] = useState(false);

  useEffect(() => {
    if (!receipt || hold || conversation.open || (receipt.turn && conversation.unsaved)) return;
    const ms = receipt.source === "assistant" || receipt.panel ? 9000 : 5000;
    const id = window.setTimeout(dismissReceipt, ms);
    return () => window.clearTimeout(id);
  }, [receipt, hold, dismissReceipt, conversation.open, conversation.unsaved]);

  if (!receipt) return null;
  const count = receipt.changes.length;
  // A card moved or resized by hand is its own proof: only the way back is worth saying.
  if (receipt.source === "manual" && count > 0 && receipt.changes.every((c) => c.module === "app"))
    return (
      <div
        key={receipt.id}
        role="status"
        aria-live="polite"
        data-receipt="panel"
        onPointerEnter={() => setHold(true)}
        onPointerLeave={() => setHold(false)}
        onFocusCapture={() => setHold(true)}
        onBlurCapture={() => setHold(false)}
        className="pw-rise flex w-max max-w-full items-center gap-3 self-center rounded-full border border-line bg-surface-raised py-1 pr-1 pl-4 shadow-float"
      >
        <span className={receipt.panel ? "sr-only" : "type-caption truncate"}>
          {panelChange(receipt.changes, dict, lang, doc)}
        </span>
        {receipt.panel ? (
          <div
            role="group"
            aria-label={dict.panels.scope}
            className="-ml-3 flex min-w-0 items-center gap-0.5"
          >
            {(receipt.panel.days.length > 1 ? [false, true] : [false]).map((only) => (
              <button
                key={String(only)}
                type="button"
                aria-pressed={receipt.panel!.only === only}
                className="min-h-11 rounded-full px-2 text-xs leading-tight font-bold text-ink-muted transition-colors aria-pressed:bg-volt aria-pressed:text-on-volt"
                onClick={() => void changeScope(only)}
              >
                {panelName(only ? [receipt.panel!.day] : receipt.panel!.days, dict, lang)}
              </button>
            ))}
          </div>
        ) : null}
        {receipt.version ? (
          <button
            type="button"
            onClick={() => void undo()}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.875rem] font-bold hover:bg-surface"
          >
            <Undo2 size={16} strokeWidth={2} aria-hidden="true" />
            <span className={receipt.panel ? "sr-only sm:not-sr-only" : ""}>
              {dict.common.undo}
            </span>
          </button>
        ) : null}
      </div>
    );
  /** Why nothing changed, when the assistant did ask for something. */
  const unmet = count === 0 ? receipt.problem : null;
  const shown = receipt.changes.slice(0, VISIBLE);

  return (
    <div
      key={receipt.id}
      role="status"
      aria-live="polite"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
      className="pw-rise rounded-3xl border border-line bg-surface-raised p-4 shadow-float"
    >
      <p className="type-heading">
        {receipt.heading ??
          (count
            ? dict.receipt.title(count)
            : unmet
              ? dict.receipt.failed[unmet]
              : receipt.reply.trim().endsWith("?")
                ? dict.receipt.question
                : dict.receipt.nothing)}
      </p>
      {/* When nothing could be done, the assistant's sentence would claim otherwise. */}
      {receipt.reply && receipt.source === "assistant" && !unmet ? (
        <p className="type-caption mt-1 max-h-[20dvh] overflow-y-auto wrap-anywhere whitespace-pre-wrap text-ink-muted">
          {receipt.reply}
        </p>
      ) : null}

      {count ? (
        <ul className="mt-2 space-y-0.5">
          {shown.map((change, index) => (
            <li
              key={index}
              className="grid grid-cols-[16px_84px_minmax(0,1fr)] items-baseline gap-2 py-1"
            >
              <span
                className={`font-mono font-bold ${OP_CLASS[change.kind]}`}
                aria-label={dict.receipt.kind[change.kind]}
              >
                {OP_SYMBOL[change.kind]}
              </span>
              <span className="type-label truncate text-ink-muted">
                {whereChanged(change, dict, lang, dates)}
              </span>
              <span className="type-body flex min-w-0 items-baseline gap-2">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 translate-y-[-1px] rounded-full bg-tone"
                  style={toneStyle(toneOf(change, doc))}
                />
                <span className="truncate">{describeChange(change, dict, lang, doc)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {count > VISIBLE ? (
        <p className="type-caption mt-1 text-ink-muted">{dict.receipt.more(count - VISIBLE)}</p>
      ) : null}
      {count > 0 && receipt.skipped > 0 ? (
        <p className="type-caption mt-1 text-danger">{dict.receipt.skipped(receipt.skipped)}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {receipt.turn && conversation.unsaved && (
          <div role="alert">
            {dict.chat.unsaved}{" "}
            <Button variant="ghost" onClick={() => void conversation.retry()}>
              {dict.chat.retry}
            </Button>
          </div>
        )}
        {receipt.turn ? (
          <button
            type="button"
            disabled={thinking || listening}
            aria-haspopup="dialog"
            className="type-caption mr-auto flex min-h-11 items-center gap-2 rounded-full font-bold text-volt-ink"
            onClick={() =>
              conversation.show(
                true,
                conversation.turns?.find((t) => t.id === receipt.turn)?.thread,
              )
            }
          >
            <MessageCircle size={18} aria-hidden="true" />
            {dict.chat.follow}
          </button>
        ) : null}
        <Button variant="ghost" onClick={dismissReceipt}>
          {dict.common.ok}
        </Button>
        {receipt.version ? (
          <Button variant="secondary" onClick={() => void undo()}>
            <Undo2 size={18} strokeWidth={2} aria-hidden="true" />
            {dict.common.undo}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The colour of what changed: that of the module, also when it is its place or its look. */
const toneOf = (change: Change, doc: Doc): string =>
  kernelFor(doc).look(change.module === "app" ? change.label : change.module, doc).tone;

/**
 * What was done to the panel, in a few words. A card that changes size moves others, and one that
 * moves changes the order of all: what the person did comes first.
 */
function panelChange(changes: readonly Change[], dict: Dictionary, lang: Locale, doc: Doc): string {
  const added = changes.filter((change) => change.kind === "add").length;
  if (added > 1) return dict.modules.receipt.addedMany(added);
  const own = changes.find((change) => change.kind !== "move");
  if (own) return describeChange(own, dict, lang, doc);
  return dict.modules.receipt.rearranged;
}

/** Errors and confirmations that are not a plan change. */
export function NoticeToast() {
  const { notice, dismissNotice, conversation } = useApp();
  const { dict } = useLocale();

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(dismissNotice, notice.tone === "error" ? 6000 : 3500);
    return () => window.clearTimeout(id);
  }, [notice, dismissNotice]);

  if (!notice || conversation.open) return null;
  return (
    <div
      key={notice.id}
      role={notice.tone === "error" ? "alert" : "status"}
      className={`pw-rise flex items-start justify-between gap-3 rounded-2xl border bg-surface-raised px-4 py-3 shadow-float ${
        notice.tone === "error" ? "border-danger text-ink" : "border-line text-ink"
      }`}
    >
      <p className="type-body">{notice.text}</p>
      <button
        type="button"
        onClick={dismissNotice}
        aria-label={dict.common.close}
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted hover:text-ink"
      >
        <X size={18} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

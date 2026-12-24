"use client";

import type { Size } from "@tukkteam/modules";
import type { DayKey, DayRelation } from "@tukkteam/modules/week";
import { useEffect, useRef, type CSSProperties } from "react";
import { useApp } from "@/components/app/app-provider";
import { ModuleCard } from "@/components/app/module-card";
import { ModuleFace } from "@/components/app/module-face";
import { useLocale } from "@/components/i18n/locale-provider";
import type { Shown } from "@/modules/board";
import { toneStyle } from "@/modules/look";
import { viewsOf } from "@/modules/views";

/**
 * The place a module takes on the Today screen. It gives the module its colour and everything
 * its card may use (drawn by `ModuleFace`, at whatever size its box is), and it keeps the rest of
 * the screen safe from it: a module whose stored data cannot be read, or whose card throws,
 * shows a notice in its place and nothing else stops.
 */
export function ModuleSlot({
  entry,
  day,
  relation,
  now,
  focus,
  opening,
  onLook,
  size,
  className = "",
  style,
}: {
  entry: Shown;
  day: DayKey;
  relation: DayRelation;
  now: number | null;
  focus: { id: string; nonce: number } | null;
  /** One more opens the whole module. */
  opening?: number;
  /** Change how the module looks, asked from the whole module. */
  onLook?: () => void;
  /** The size of its box on the panel's grid. */
  size: Size;
  className?: string;
  /** Its box on the panel's grid, when the slot is a cell of it. */
  style?: CSSProperties;
}) {
  const { recordsOf, edit, version, today, selectDay } = useApp();
  const { lang, dict } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const { module, t } = entry;
  const views = viewsOf(module.id);

  // Something of this module was tapped on the day's timeline: bring its card into view. Only
  // for a new tap: a card that comes back on screen does not scroll for the last one again.
  const nonce = focus?.nonce;
  const handled = useRef(nonce);
  useEffect(() => {
    if (!nonce || handled.current === nonce) return;
    handled.current = nonce;
    ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [nonce]);

  if (!views) return null;

  return (
    <div
      ref={ref}
      id={`module-${module.id}`}
      style={{ ...toneStyle(entry.look.tone), ...style }}
      className={`h-full min-h-0 min-w-0 scroll-mt-24 ${className}`}
    >
      {entry.readable ? (
        <ModuleFace
          entry={entry}
          size={size}
          resetKey={version}
          opening={opening}
          onLook={onLook}
          onDay={selectDay}
          fallback={
            <Notice title={dict.modules.failedTitle(t.name)} body={dict.modules.failedBody} />
          }
          props={{
            lang,
            day,
            today: today.dayKey,
            relation,
            now,
            records: recordsOf(module.id),
            dispatch: edit,
            focus,
          }}
        />
      ) : (
        <Notice title={dict.modules.unreadableTitle(t.name)} body={dict.modules.unreadableBody} />
      )}
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <ModuleCard icon="triangle-alert" title={title}>
      <p className="type-body py-2 text-ink-muted">{body}</p>
    </ModuleCard>
  );
}

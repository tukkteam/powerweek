"use client";

import type { DayKey } from "@tukkteam/modules/week";
import { createContext, useContext } from "react";
import { useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import type { Glance } from "@/modules/host";

/** The days after the one a card shows, and what the module holds on each. */
export interface Days {
  /** The days after the one on screen, this week, in order. */
  after: readonly DayKey[];
  /** What the module holds on a day, at a glance (the module's `glance`). */
  glanceOn(day: DayKey): Glance;
  /** Show a day on the panel. Absent where there is no panel (the dev gallery). */
  go?(day: DayKey): void;
}

const DaysContext = createContext<Days | null>(null);

/** Given by the host to every card it draws (`ModuleFace`). */
export const DaysProvider = DaysContext.Provider;

/** What the days ahead take, in pixels: their heading, and each day's line. */
const HEAD = 34;
const ROW = 36;

/**
 * How tall the days ahead are when every one of them shows, in pixels; zero when there are none.
 * A card that could also draw its day larger does so only in the room left beyond this: showing
 * more comes before showing larger.
 */
export function useAheadHeight(): number {
  const days = useContext(DaysContext);
  return days && days.after.length > 0 ? HEAD + days.after.length * ROW : 0;
}

/**
 * The days that follow the one on screen, a line each, in the room a card has left once its day
 * shows whole: as many as fit, none when not even one does. Put it last in a flex column (or
 * pass it as a `FitList`'s `after`): it takes the rest of the column. The lines come from the
 * module's glance, so every module that has one gets this for free; tapping a day shows it.
 *
 * `gap` is room left above it, taken only when it shows: after tiles or a board, whose edges
 * would otherwise touch its rule. (A spacer before it would take that room even when it does not
 * show, and could push the card's content past its box.)
 */
export function Ahead({ gap = 0 }: { gap?: number }) {
  const days = useContext(DaysContext);
  const { dict } = useLocale();
  const [measure, space] = useSpace<HTMLDivElement>();
  const count = days
    ? Math.max(0, Math.min(days.after.length, Math.floor((space.height - gap - HEAD) / ROW)))
    : 0;
  return (
    <div ref={measure} className="flex min-h-0 flex-1 flex-col">
      {days && count > 0 ? (
        <section
          aria-label={dict.modules.ahead}
          className="flex flex-col"
          style={gap ? { marginTop: gap } : undefined}
        >
          <h3
            className="type-label flex shrink-0 items-end border-t border-line pb-2 text-ink-muted"
            style={{ height: HEAD }}
          >
            {dict.modules.ahead}
          </h3>
          <ol className="-mx-2 flex flex-col">
            {days.after.slice(0, count).map((day) => (
              <AheadRow key={day} day={day} glance={days.glanceOn(day)} go={days.go} />
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** One day ahead: its name, what the module holds on it, and how much. */
function AheadRow({
  day,
  glance,
  go,
}: {
  day: DayKey;
  glance: Glance;
  go?: (day: DayKey) => void;
}) {
  const { dict } = useLocale();
  const listed =
    glance.summary === undefined && glance.text === undefined && Boolean(glance.lines?.length);
  const text = glance.summary ?? glance.text ?? (listed ? glance.lines!.join(" · ") : glance.label);
  const inner = (
    <>
      <span className="type-label w-10 shrink-0 text-tone">{dict.days.short[day]}</span>
      <span className="min-w-0 flex-1 truncate text-[0.875rem]">{text}</span>
      {listed ? (
        <span className="type-numeric shrink-0 text-[0.75rem] text-ink-muted">{glance.value}</span>
      ) : null}
    </>
  );
  return (
    <li style={{ height: ROW }}>
      {go ? (
        <button
          type="button"
          onClick={() => go(day)}
          aria-label={`${dict.modules.showDay(dict.days.long[day])}: ${text}`}
          className="flex h-full w-full items-center gap-2 rounded-[10px] px-2 text-left transition-colors hover:bg-surface-raised"
        >
          {inner}
        </button>
      ) : (
        <span className="flex h-full items-center gap-2 px-2">{inner}</span>
      )}
    </li>
  );
}

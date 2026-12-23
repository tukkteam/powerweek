"use client";

import type { DayKey } from "@tukkteam/modules/week";
import { createContext, useContext } from "react";
import { useSpace } from "@/components/app/room";
import { useLocale } from "@/components/i18n/locale-provider";
import { CARD, CARD_GAP, DAY, DAY_GAP, planAhead, WIDEST, type AheadDay } from "@/lib/ahead";
import type { Glance, GlanceItem } from "@/modules/host";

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

/** What the heading takes, and the column of day names, in pixels. */
const HEAD = 38;
const NAME = 44;

/**
 * How tall the days ahead are when every one of them shows, in pixels, a row of cards each; zero
 * when there are none. A card that could also draw its day larger does so only in the room left
 * beyond this: showing more comes before showing larger.
 */
export function useAheadHeight(): number {
  const days = useContext(DaysContext);
  return days && days.after.length > 0 ? HEAD + days.after.length * DAY : 0;
}

/** What a day holds, as cards; none when it holds nothing. */
function itemsOf(glance: Glance): GlanceItem[] {
  if (glance.items) return glance.items;
  if (glance.text !== undefined) return [{ text: glance.text }];
  return (glance.lines ?? []).map((text) => ({ text }));
}

/** Around a card's words: its padding and border, and the space after a time. */
const PAD = 22;
const TIME_GAP = 6;
const TEXT_SIZE = 13;
const TIME_SIZE = 12;

let pen: CanvasRenderingContext2D | null = null;

/** How wide a card is, near enough to choose its row: drawn, it shortens rather than overflow. */
function cardWidth({ time, text }: GlanceItem): number {
  pen ??= document.createElement("canvas").getContext("2d");
  const before = time ? time.length * TIME_SIZE * 0.6 + TIME_GAP : 0;
  if (!pen) return PAD + before + text.length * TEXT_SIZE * 0.55;
  pen.font = `500 ${TEXT_SIZE}px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(PAD + before + pen.measureText(text).width) + 1;
}

/**
 * The days that follow the one on screen, in the room a card has left once its day shows whole:
 * a small card per thing each day holds, wrapping to a second row where they do not fit across
 * (`planAhead`). As many days as fit, none when not even one does. Put it last in a flex column
 * (or pass it as a `FitList`'s `after`): it takes the rest of the column. The cards come from the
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
  const listed =
    days && space.width > 0
      ? days.after.map((day) => {
          const glance = days.glanceOn(day);
          return { day, label: glance.label, items: itemsOf(glance) };
        })
      : [];
  const plan = planAhead(
    listed.map(({ items }) => items.map(cardWidth)),
    { width: space.width - NAME, height: space.height - gap - HEAD },
  );
  return (
    <div ref={measure} className="flex min-h-0 flex-1 flex-col">
      {days && plan.length > 0 ? (
        <section
          aria-label={dict.modules.ahead}
          className="flex flex-col"
          style={gap ? { marginTop: gap } : undefined}
        >
          <h3
            className="type-label flex shrink-0 items-end border-t border-line pb-2.5 text-ink-muted"
            style={{ height: HEAD }}
          >
            {dict.modules.ahead}
          </h3>
          <ol className="flex flex-col" style={{ gap: DAY_GAP }}>
            {plan.map((rows, index) => (
              <AheadRow key={listed[index]!.day} {...listed[index]!} plan={rows} go={days.go} />
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** One day ahead: its name, and a small card per thing it holds. The whole row shows that day. */
function AheadRow({
  day,
  label,
  items,
  plan,
  go,
}: {
  day: DayKey;
  /** What the day says when it holds nothing. */
  label: string;
  items: readonly GlanceItem[];
  plan: AheadDay;
  go?: (day: DayKey) => void;
}) {
  const { dict } = useLocale();
  const inner = (
    <>
      <span
        className="type-label flex shrink-0 items-center text-tone"
        style={{ width: NAME, height: CARD }}
      >
        {dict.days.short[day]}
      </span>
      {items.length === 0 ? (
        <span
          className="flex min-w-0 flex-1 items-center text-[0.8125rem] text-ink-muted"
          style={{ height: CARD }}
        >
          <span className="truncate">{label}</span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col" style={{ gap: CARD_GAP }}>
          {plan.rows.map((row, index) => (
            <span key={index} className="flex min-w-0" style={{ gap: CARD_GAP }}>
              {row.map((place) => (
                <AheadCard
                  key={place}
                  {...items[place]!}
                  alone={items.length === 1}
                  last={place === row.at(-1)}
                />
              ))}
              {plan.more > 0 && index === plan.rows.length - 1 ? (
                <span
                  className="type-numeric flex shrink-0 items-center px-1 text-[0.75rem] text-ink-muted"
                  style={{ height: CARD }}
                >
                  {dict.week.more(plan.more)}
                </span>
              ) : null}
            </span>
          ))}
        </span>
      )}
    </>
  );
  const said = items.map(({ time, text }) => (time ? `${time} ${text}` : text)).join(", ");
  return (
    <li>
      {go ? (
        <button
          type="button"
          onClick={() => go(day)}
          aria-label={`${dict.modules.showDay(dict.days.long[day])}: ${said || label}`}
          className="group/day flex w-full items-start text-left"
        >
          {inner}
        </button>
      ) : (
        <span className="flex items-start">{inner}</span>
      )}
    </li>
  );
}

/**
 * One thing of a day ahead. The only one may take the whole row; the last of a row shortens to
 * leave room for the count after it.
 */
function AheadCard({ time, text, alone, last }: GlanceItem & { alone: boolean; last: boolean }) {
  return (
    <span
      className={`flex min-w-0 items-center gap-1.5 rounded-[10px] border border-line bg-surface-raised px-2.5 text-[0.8125rem] font-medium transition-colors group-hover/day:bg-tone/15 ${last ? "" : "shrink-0"}`}
      style={{ height: CARD, maxWidth: alone ? undefined : WIDEST }}
    >
      {time ? (
        <span className="type-numeric shrink-0 text-[0.75rem] text-ink-muted">{time}</span>
      ) : null}
      <span className="truncate">{text}</span>
    </span>
  );
}

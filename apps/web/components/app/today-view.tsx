"use client";

import { panelFor } from "@tukkteam/modules";
import { PanelDays } from "./panel-days";
import { DAY_KEYS, weekLoads } from "@tukkteam/modules/week";
import { X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app/app-provider";
import { DayBar } from "@/components/app/day-bar";
import { ModuleCount } from "@/components/app/module-count";
import { ModuleDesk } from "@/components/app/module-desk";
import { Panel } from "@/components/app/panel";
import { useDayClock } from "@/components/app/use-day-clock";
import { SwapSlide } from "@/components/app/swap-slide";
import { WeekPulse } from "@/components/app/week-pulse";
import { useLocale } from "@/components/i18n/locale-provider";
import { shortDate } from "@/lib/format";
import { markHintSeen, useHintSeen } from "@/lib/panel-hint";
import { kernelFor } from "@/modules/registry";
import { shownModules, summaries } from "@/modules/board";

/**
 * One day, drawn: the Week Pulse to pick a day, the day as a progress bar, then the person's
 * panel: one card per module on screen, each in its box on a grid of four columns, like a phone's
 * home screen, moved and resized in place (`Panel`).
 */
export function TodayView() {
  const {
    doc,
    today,
    dates,
    selectedDay,
    selectDay,
    listening,
    thinking,
    recordsOf,
    readFact,
    edit,
  } = useApp();
  const { lang, dict } = useLocale();
  const [focus, setFocus] = useState<{ module: string; id: string; nonce: number } | null>(null);
  const pulse = useRef<HTMLElement>(null);
  const hinted = useHintSeen();

  const kernel = useMemo(() => kernelFor(doc, readFact), [doc, readFact]);
  const shown = useMemo(
    () => shownModules(panelFor(doc, selectedDay), lang, kernel),
    [doc, selectedDay, lang, kernel],
  );
  const loads = useMemo(() => weekLoads(kernel, doc), [doc, kernel]);
  const { relation, now } = useDayClock(selectedDay);
  const dayIndex = DAY_KEYS.indexOf(selectedDay);
  const isToday = relation === "today";
  const dateLabel = shortDate(dates[selectedDay], lang);
  const counts = summaries(shown, selectedDay);

  // The welcome desk gives an order.
  const arrange = (order: string[] | null) => {
    if (order) void edit([{ op: "layout.set", modules: order }]);
  };

  // The button leaves with the day it was on, so the focus goes to today's bar.
  const backToToday = () => {
    selectDay(today.dayKey);
    pulse.current?.querySelector<HTMLElement>('[aria-current="date"]')?.focus({
      preventScroll: true,
    });
  };

  // Nothing on screen yet: the person chooses what they want to organise.
  if (shown.length === 0 && !doc.layouts)
    return (
      <ModuleDesk key={JSON.stringify(doc.layout)} doc={doc} busy={thinking} onDone={arrange} />
    );

  return (
    <div className="flex flex-col gap-6">
      <SwapSlide at={dayIndex} className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <p className="type-label text-ink-muted">
            {isToday ? dict.app.todayEyebrow(dateLabel) : dict.app.dayEyebrow(dateLabel)}
          </p>
          {!isToday ? (
            <button
              type="button"
              onClick={backToToday}
              className="type-label h-11 rounded-full px-3 text-volt-ink hover:bg-surface-raised"
            >
              {dict.app.backToToday}
            </button>
          ) : null}
        </div>
        <h1 tabIndex={-1} className="type-display outline-none">
          {dict.days.long[selectedDay]}
        </h1>
        {counts.length === 0 ? (
          <p className="type-caption text-ink-muted">{dict.week.freeDay}</p>
        ) : (
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {counts.map((count) => (
              <ModuleCount key={count.id} module={count.id} tone={count.tone}>
                {count.text}
              </ModuleCount>
            ))}
          </p>
        )}
      </SwapSlide>

      {/*
        Phones and tablets: the Week Pulse stands above the day. Desktop: it lies down in a column
        beside the Day Bar and both share one height, so the region stays balanced however tall
        the day's timeline grows, and the days never move when you switch between them.
      */}
      <div className="grid items-start gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:items-stretch lg:gap-4">
        <section
          ref={pulse}
          className="lg:flex lg:flex-col lg:rounded-[14px] lg:border lg:border-line lg:bg-surface lg:p-3"
        >
          <p
            aria-hidden="true"
            className="type-label hidden px-2.5 pt-1.5 pb-3 text-ink-muted lg:block"
          >
            {dict.app.pulseLabel}
          </p>
          <WeekPulse
            className="lg:flex-1"
            layouts={doc.layouts}
            loads={loads}
            todayKey={today.dayKey}
            selected={selectedDay}
            onSelect={selectDay}
            dates={dates}
            listening={listening}
          />
        </section>
        <DayBar
          shown={shown}
          day={selectedDay}
          relation={relation}
          now={now}
          record={(module, key) => recordsOf(module).get(selectedDay, key)}
          onOpen={(module, id) =>
            setFocus((previous) => ({ module, id, nonce: (previous?.nonce ?? 0) + 1 }))
          }
        />
      </div>

      <section aria-label={dict.modules.title} className="flex flex-col gap-3">
        {doc.layouts ? (
          <PanelDays key={selectedDay} />
        ) : (
          <div className="flex min-h-9 items-center justify-between gap-4">
            <h2 className="type-label shrink-0 text-ink-muted">{dict.modules.title}</h2>
            {hinted ? null : (
              <p className="type-caption pw-fade flex min-w-0 items-center gap-1 text-ink-muted">
                <span className="pointer-coarse:hidden">{dict.modules.hintMouse}</span>
                <span className="hidden pointer-coarse:inline">{dict.modules.hintTouch}</span>
                <button
                  type="button"
                  onClick={markHintSeen}
                  aria-label={dict.common.close}
                  className="-my-2 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-surface-raised hover:text-ink"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </p>
            )}
          </div>
        )}
        <SwapSlide at={dayIndex}>
          <Panel shown={shown} day={selectedDay} relation={relation} now={now} focus={focus} />
        </SwapSlide>
      </section>
    </div>
  );
}

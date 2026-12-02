"use client";

import { bottomOf, type Place } from "@tukkteam/modules";
import { DAY_KEYS, weekLoads } from "@tukkteam/modules/week";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app/app-provider";
import { DayBar } from "@/components/app/day-bar";
import { ModuleCount } from "@/components/app/module-count";
import { ModuleDesk } from "@/components/app/module-desk";
import { ModuleSlot } from "@/components/app/module-slot";
import { PanelArranger } from "@/components/app/panel-arranger";
import { useDayClock } from "@/components/app/use-day-clock";
import { SwapSlide } from "@/components/app/swap-slide";
import { WeekPulse } from "@/components/app/week-pulse";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/format";
import { PANEL_GRID, placeStyle } from "@/lib/panel-grid";
import { kernel } from "@/modules";
import { shownModules, summaries } from "@/modules/board";

/**
 * One day, drawn: the Week Pulse to pick a day, the day as a progress bar, then the person's
 * panel: one card per module on screen, each in its box on a grid of four columns, like a phone's
 * home screen. Below them is always the outline of the next module: tapping it (or "Arrange")
 * puts the cards themselves in edit mode, at their real size, to add, remove and move them.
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
    edit,
    dismissReceipt,
  } = useApp();
  const { lang, dict } = useLocale();
  const [focus, setFocus] = useState<{ module: string; id: string; nonce: number } | null>(null);
  // Arranging the panel, and whether it was opened to add a module.
  const [arranging, setArranging] = useState<"arrange" | "add" | null>(null);
  const pulse = useRef<HTMLElement>(null);
  const arrangeButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);

  const shown = useMemo(() => shownModules(doc, lang), [doc, lang]);
  const loads = useMemo(() => weekLoads(kernel, doc), [doc]);
  const { relation, now } = useDayClock(selectedDay);
  const dayIndex = DAY_KEYS.indexOf(selectedDay);
  const isToday = relation === "today";
  const dateLabel = shortDate(dates[selectedDay], lang);
  const counts = summaries(shown, selectedDay);

  // Arranging works on a copy of the screen. When the screen itself changes while it is open
  // (by voice, or on another device), it starts over from the new one, and while a request is
  // still on its way "Done" waits: it can never put back what that change took away.
  const layoutKey = JSON.stringify(doc.layout);
  const boxes = useMemo(
    () => new Map(doc.layout.map((place) => [place.module, place] as const)),
    [doc.layout],
  );
  const known = doc.layout.filter((place) =>
    shown.some((entry) => entry.module.id === place.module),
  );
  // The outline of the next module, across the two rows under everything.
  const next = { x: 0, y: bottomOf(known), w: 4, h: 2 };

  // The receipt of the last change leaves: on a phone it covers the cards and their handles.
  const startArranging = (mode: "arrange" | "add") => {
    dismissReceipt();
    setArranging(mode);
  };

  // The welcome desk gives an order; the panel editor gives the whole grid.
  const arrange = (order: string[] | null) => {
    if (order) void edit([{ op: "layout.set", modules: order }]);
  };
  const arranged = (places: Place[] | null) => {
    // Only when there is edit mode to come back from.
    returning.current = arranging !== null;
    setArranging(null);
    if (places) void edit([{ op: "layout.arrange", places }]);
  };

  // Leaving edit mode, the focus goes back to where it was entered.
  useEffect(() => {
    if (arranging || !returning.current) return;
    returning.current = false;
    arrangeButton.current?.focus({ preventScroll: true });
  }, [arranging]);

  // The button leaves with the day it was on, so the focus goes to today's bar.
  const backToToday = () => {
    selectDay(today.dayKey);
    pulse.current?.querySelector<HTMLElement>('[aria-current="date"]')?.focus({
      preventScroll: true,
    });
  };

  // Nothing on screen yet: the person chooses what they want to organise.
  if (shown.length === 0)
    return <ModuleDesk key={layoutKey} doc={doc} busy={thinking} onDone={arrange} />;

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

      {arranging ? (
        <PanelArranger
          key={layoutKey}
          doc={doc}
          day={selectedDay}
          relation={relation}
          now={now}
          busy={thinking}
          adding={arranging === "add"}
          onDone={arranged}
        />
      ) : (
        <section aria-label={dict.modules.title} className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="type-label text-ink-muted">{dict.modules.title}</h2>
            <Button ref={arrangeButton} variant="ghost" onClick={() => startArranging("arrange")}>
              {dict.modules.arrange}
            </Button>
          </div>
          <SwapSlide at={dayIndex} className={PANEL_GRID}>
            {shown.map((entry) => {
              const place = boxes.get(entry.module.id);
              return (
                <ModuleSlot
                  key={entry.module.id}
                  entry={entry}
                  day={selectedDay}
                  relation={relation}
                  now={now}
                  focus={focus?.module === entry.module.id ? focus : null}
                  style={place ? placeStyle(place) : undefined}
                  size={place ?? kernel.sizeOf(entry.module.id)}
                />
              );
            })}
            <button
              type="button"
              onClick={() => startArranging("add")}
              style={placeStyle(next)}
              className="group flex flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-line text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              <span className="flex size-10 items-center justify-center rounded-full border border-dashed border-current">
                <Plus size={20} strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="type-heading">{dict.modules.add}</span>
              <span aria-hidden="true" className="type-label tracking-[0.4em]">
                ···
              </span>
            </button>
          </SwapSlide>
        </section>
      )}
    </div>
  );
}

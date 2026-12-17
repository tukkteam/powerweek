"use client";

import type { Size } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import { useState } from "react";
import { DaysProvider, type Days } from "@/components/app/ahead";
import { GlanceFace } from "@/components/app/glance-face";
import { ModuleBoundary } from "@/components/app/module-boundary";
import { FullViewProvider, ModuleSheet } from "@/components/app/module-sheet";
import { RoomProvider } from "@/components/app/room";
import { relationOf } from "@/components/app/use-day-clock";
import { useSize } from "@/components/app/use-size";
import { roomOf } from "@/lib/room";
import type { Shown } from "@/modules/board";
import type { CardProps, Glance } from "@/modules/host";
import { toneStyle } from "@/modules/look";
import { viewsOf } from "@/modules/views";

/** What a card is given, apart from its data and strings, which come with the module. */
export type FaceProps = Omit<CardProps<unknown>, "data" | "t" | "size">;

/**
 * A module's card in its box, whatever its size: it measures the box, gives the card its room
 * (lib/room.ts), draws the module's glance in the smallest boxes and its card in the rest, and
 * opens the whole module in a sheet when asked. The same on the panel and in the dev gallery.
 */
export function ModuleFace({
  entry,
  props,
  size,
  resetKey,
  fallback,
  onDay,
}: {
  entry: Shown;
  props: FaceProps;
  size: Size;
  /** Show another day on the panel (a day ahead was tapped). */
  onDay?: (day: DayKey) => void;
  /** A new value gives a card that threw another go (the plan's version). */
  resetKey: number;
  /** What to show if the card throws. */
  fallback: React.ReactNode;
}) {
  const { module, t } = entry;
  const views = viewsOf(module.id);
  const [measure, box] = useSize<HTMLDivElement>();
  const [full, setFull] = useState(false);
  if (!views) return null;
  const Card = views.Card;
  const card = { ...props, data: entry.state, t, size } as CardProps<unknown>;
  const room = roomOf(box.width, box.height);
  const open = () => setFull(true);
  // The days after the one on screen, for a card with room for them (`Ahead`).
  const days: Days = {
    after: DAY_KEYS.slice(DAY_KEYS.indexOf(props.day) + 1),
    glanceOn: (day) => {
      const other = {
        ...card,
        day,
        relation: relationOf(day, props.today),
        now: null,
        focus: null,
      };
      return views.glance?.(other) ?? summaryGlance(entry, day);
    },
    go: onDay,
  };

  return (
    <div ref={measure} className="h-full w-full">
      {box.width > 0 ? (
        <RoomProvider room={room}>
          <FullViewProvider value={{ open, name: t.name, inside: false }}>
            <DaysProvider value={days}>
              <ModuleBoundary resetKey={resetKey} fallback={fallback}>
                {room.form === "glance" ? (
                  <GlanceFace
                    glance={views.glance?.(card) ?? summaryGlance(entry, props.day)}
                    icon={module.icon}
                    name={t.name}
                    room={room}
                    onOpen={open}
                  />
                ) : (
                  <Card {...card} />
                )}
              </ModuleBoundary>
            </DaysProvider>
          </FullViewProvider>
        </RoomProvider>
      ) : null}
      <ModuleSheet
        open={full}
        name={t.name}
        onClose={() => setFull(false)}
        style={toneStyle(module.tone)}
      >
        <DaysProvider
          value={{
            ...days,
            // From the sheet, a day ahead closes it and shows that day on the panel.
            go: onDay
              ? (day) => {
                  setFull(false);
                  onDay(day);
                }
              : undefined,
          }}
        >
          <ModuleBoundary resetKey={resetKey} fallback={fallback}>
            <Card {...card} focus={null} />
          </ModuleBoundary>
        </DaysProvider>
      </ModuleSheet>
    </div>
  );
}

/** A glance for a module that draws none: its count for the day and its short summary. */
function summaryGlance(entry: Shown, day: CardProps<unknown>["day"]): Glance {
  const { module, state, t } = entry;
  const load = module.week?.load?.(state, day) ?? 0;
  const summary = module.week?.summary?.(state, day, t) ?? null;
  return { value: String(load), label: summary ?? t.name };
}

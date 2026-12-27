"use client";

import type { Size } from "@tukkteam/modules";
import { DAY_KEYS, type DayKey } from "@tukkteam/modules/week";
import { useEffect, useState, type ReactNode } from "react";
import { DaysProvider, type Days } from "@/components/app/ahead";
import { GlanceFace } from "@/components/app/glance-face";
import { LookProvider } from "@/components/app/look";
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
  onLook,
  opening = 0,
}: {
  entry: Shown;
  props: FaceProps;
  size: Size;
  /** One more opens the whole module, from outside the card (the panel's bar). */
  opening?: number;
  /** Show another day on the panel (a day ahead was tapped). */
  onDay?: (day: DayKey) => void;
  /** Change how the module looks: a button in the whole module's sheet. */
  onLook?: () => void;
  /** A new value gives a card that threw another go (the plan's version). */
  resetKey: number;
  /** What to show if the card throws. */
  fallback: React.ReactNode;
}) {
  const { module, look, t } = entry;
  const views = viewsOf(module.id);
  const [measure, box] = useSize<HTMLDivElement>();
  const [full, setFull] = useState(false);
  // A tap on the day's timeline reaches a glance, which has no editors: it opens the whole
  // module instead, and hands the tap on to the card there.
  const [handed, setHanded] = useState<FaceProps["focus"]>(null);
  const [seen, setSeen] = useState(props.focus?.nonce ?? 0);
  const room = roomOf(box.width, box.height);
  if (props.focus && props.focus.nonce !== seen) {
    setSeen(props.focus.nonce);
    if (box.width > 0 && room.form === "glance") {
      setHanded(props.focus);
      setFull(true);
    }
  }
  const [opened, setOpened] = useState(opening);
  if (opening !== opened) {
    setOpened(opening);
    setHanded(null);
    setFull(true);
  }
  if (!views) return null;
  const Card = views.Card;
  const card = { ...props, data: entry.state, t, size } as CardProps<unknown>;
  const open = () => {
    setHanded(null);
    setFull(true);
  };
  const close = () => {
    setHanded(null);
    setFull(false);
  };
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
      return glanceOf(views, other, entry);
    },
    go: onDay,
  };

  return (
    <LookProvider look={look}>
      <div ref={measure} className="h-full w-full">
        {box.width > 0 ? (
          <RoomProvider room={room}>
            <FullViewProvider value={{ open, name: t.name, inside: false }}>
              <DaysProvider value={days}>
                <ModuleBoundary resetKey={resetKey} fallback={fallback}>
                  {room.form === "glance" ? (
                    <GlanceFace
                      glance={glanceOf(views, card, entry)}
                      icon={look.icon}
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
          onClose={close}
          onLook={onLook}
          style={toneStyle(look.tone)}
        >
          <DaysProvider
            value={{
              ...days,
              // From the sheet, a day ahead closes it and shows that day on the panel.
              go: onDay
                ? (day) => {
                    close();
                    onDay(day);
                  }
                : undefined,
            }}
          >
            <ModuleBoundary resetKey={resetKey} fallback={fallback}>
              <HandOn focus={handed}>{(focus) => <Card {...card} focus={focus} />}</HandOn>
            </ModuleBoundary>
          </DaysProvider>
        </ModuleSheet>
      </div>
    </LookProvider>
  );
}

/**
 * The module's glance for the card's day. One that draws none, or whose glance throws, shows its
 * count for the day and its short summary; failing that, its name. Never throws: it is drawn
 * outside the card, where a failure would reach the whole screen.
 */
export function glanceOf(
  views: NonNullable<ReturnType<typeof viewsOf>>,
  card: CardProps<unknown>,
  entry: Shown,
): Glance {
  const { module, state, t } = entry;
  try {
    const own = views.glance?.(card);
    if (own) return own;
  } catch (error) {
    console.error(`${module.id}: glance failed`, error);
  }
  try {
    const load = module.week?.load?.(state, card.day) ?? 0;
    const summary = module.week?.summary?.(state, card.day, t) ?? null;
    return { value: String(load), label: summary ?? t.name };
  } catch {
    return { value: "", label: t.name };
  }
}

/**
 * Hands a tap on to a card only once the card is there: a card takes a tap that changes while it
 * is on screen (`useTapped`), not one it was drawn with.
 */
function HandOn({
  focus,
  children,
}: {
  focus: FaceProps["focus"];
  children: (focus: FaceProps["focus"]) => ReactNode;
}) {
  const [given, setGiven] = useState<FaceProps["focus"]>(null);
  useEffect(() => {
    // The frame after the card is drawn.
    const frame = requestAnimationFrame(() => setGiven(focus));
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  return children(given);
}

"use client";

import type { Doc } from "@tukkteam/modules";
import { ChevronLeft, ChevronRight, GripVertical, Minus, Plus } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { placeOver, useDrag } from "@/components/app/use-drag";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { moveInList, placeForKey } from "@/lib/arrange";
import { kernelFor } from "@/modules/registry";
import { allModules, summaries } from "@/modules/board";
import { ModuleIcon, toneStyle } from "@/modules/look";

/** The desk as the person has it: nothing of it is saved yet. */
interface Desk {
  /** The modules on it, in order. */
  order: string[];
  /** The one in hand, by the pointer or by the keys, and the order when it was picked up. */
  hand: { id: string; keys: boolean; origin: string[] } | null;
  /** Drawn over the others: the one in hand, or the last that was, on its way to its place. */
  top: string | null;
}

/**
 * The welcome for a screen that is still empty: the modules laid out like a desk of tiles. Tap
 * a module to bring it on, drag a tile to move it (`useDrag`, as on the panel) or pick it up by its
 * grip and use the arrow keys, tap its minus to take it off. Nothing is saved until "Start", which
 * sends one operation: one line in the receipt and one undo. Once there are cards, they are
 * arranged in place instead (`Panel`).
 */
export function ModuleDesk({
  doc,
  busy = false,
  onDone,
}: {
  doc: Doc;
  /** A request that may change the screen is on its way: "Start" waits for it. */
  busy?: boolean;
  /** The order the person left, or null when they changed nothing. */
  onDone: (order: string[] | null) => void;
}) {
  const { lang, dict } = useLocale();
  const t = dict.modules;
  const hintId = useId();
  const kernel = kernelFor(doc);
  const initial = useMemo(() => kernel.onScreen(doc).map((module) => module.id), [doc, kernel]);
  const [desk, setDesk] = useState<Desk>({ order: initial, hand: null, top: null });
  const [said, setSaid] = useState("");
  const { order, hand } = desk;
  // The page keeps the order it had while one is in hand: an element that moves in it loses the
  // pointer, and whatever is under way in it. Until the drop only CSS puts the tiles in their places.
  const page = hand?.origin ?? order;

  /** The desk as of the last change, drawn or not: a drag is faster than the screen. */
  const latest = useRef(desk);
  const grid = useRef<HTMLUListElement>(null);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const grips = useRef(new Map<string, HTMLButtonElement>());
  /** What had the focus when the last change was made. */
  const focused = useRef<Element | null>(null);

  const info = useMemo(
    () =>
      new Map(
        allModules(doc, lang).map(
          (entry) =>
            [entry.module.id, { entry, summary: summaries([entry], null)[0]?.text }] as const,
        ),
      ),
    [doc, lang],
  );
  const available = kernel.modules.filter((module) => !order.includes(module.id));

  const change = (next: Partial<Desk>) => {
    focused.current = document.activeElement;
    latest.current = { ...latest.current, ...next };
    setDesk(latest.current);
  };

  /** What happened to a module, and which place that leaves it in. */
  const say = (what: "picked" | "moved" | "dropped" | "cancelled", id: string) => {
    const { order: now } = latest.current;
    const name = info.get(id)?.entry.t.name ?? id;
    setSaid(t.announce[what](name, t.position(now.indexOf(id) + 1, now.length), ""));
  };

  const pick = (id: string, keys: boolean) => {
    put("here");
    change({ hand: { id, keys, origin: latest.current.order }, top: id });
    if (keys) drag.rise(id, true);
    say("picked", id);
  };

  const put = (where: "here" | "back") => {
    const was = latest.current.hand;
    if (!was) return;
    if (was.keys) drag.rise(was.id, false);
    change({ hand: null, order: where === "back" ? was.origin : latest.current.order });
    say(where === "back" ? "cancelled" : "dropped", was.id);
  };

  const moveTo = (id: string, place: number) => {
    const { order: now } = latest.current;
    if (place < 0 || now.indexOf(id) === place) return;
    change({ order: moveInList(now, id, place), top: id });
    say("moved", id);
  };

  const drag = useDrag({
    tiles,
    grows: 1.04,
    onLift: (id) => pick(id, false),
    onMove: (id, left, top) => moveTo(id, placeOver(tiles.current, id, left, top)),
    onDrop: (_id, where) => put(where),
  });

  // After the desk changes, every other tile glides from where it is drawn to its new place.
  useLayoutEffect(() => {
    drag.settle();
    if (hand?.keys) drag.reveal(hand.id);
    // A button that took its tile as far as it goes can do no more: the focus goes to the grip.
    const was = focused.current;
    focused.current = null;
    if (was?.matches(":disabled")) was.closest("li")?.querySelector("button")?.focus();
  }, [order, hand, drag]);

  /** A press on a tile, or on its grip, which a finger drags at once. The rest of its buttons press. */
  const press = (id: string, grip: boolean) => (event: ReactPointerEvent<HTMLElement>) => {
    if (!grip && (event.target as Element).closest("button")) return;
    drag.press(event, id, { ready: true, grip });
  };

  /** A press of the grip that is not a drag: picked up for the keys, or put down. */
  const onGrip = (id: string) => {
    if (latest.current.hand?.id === id) return put("here");
    pick(id, true);
    grips.current.get(id)?.focus({ preventScroll: true });
  };

  const onGripKey = (id: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    // Held down, Enter would pick it up and put it down over and over.
    if (event.key === "Enter" && event.repeat) return event.preventDefault();
    const now = latest.current;
    if (!now.hand?.keys || now.hand.id !== id || !grid.current) return;
    const columns = getComputedStyle(grid.current).gridTemplateColumns.split(" ").length;
    const place = placeForKey(event.key, now.order.indexOf(id), now.order.length, columns);
    if (event.key === "Escape") put("back");
    else if (place !== null) moveTo(id, place);
    else return;
    event.preventDefault();
  };

  const finish = () => {
    const same = order.length === initial.length && order.every((id, i) => id === initial[i]);
    onDone(same ? null : order);
  };

  return (
    <section aria-label={t.title} className="flex flex-col gap-6">
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="type-display">{t.welcomeTitle}</h1>
        <p className="text-[1.0625rem] leading-relaxed text-ink-muted">{t.welcomeLead}</p>
      </div>

      <p id={hintId} className="sr-only">
        {t.orderHint}
      </p>
      <p id="desk-status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {said}
      </p>
      {order.length > 0 ? (
        <ul
          ref={grid}
          className="relative grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        >
          {page.map((id) => {
            const known = info.get(id);
            if (!known) return null;
            const { entry, summary } = known;
            const { name } = entry.t;
            const index = order.indexOf(id);
            const held = hand?.id === id;
            return (
              <li
                key={id}
                ref={(node) => {
                  if (node) tiles.current.set(id, node);
                  else tiles.current.delete(id);
                }}
                onPointerDown={press(id, false)}
                style={{
                  ...toneStyle(entry.look.tone),
                  order: index,
                  zIndex: desk.top === id ? 15 : undefined,
                }}
                className={`relative select-none [-webkit-touch-callout:none] ${
                  held ? "cursor-grabbing" : "cursor-grab"
                }`}
              >
                {/* What rises in the hand (`useDrag`). */}
                <div className="relative h-full rounded-[18px]">
                  <div
                    className={`flex h-full min-h-[9.5rem] flex-col gap-2.5 rounded-[18px] border bg-surface p-3.5 transition-colors ${
                      held ? "border-tone" : "pw-jiggle border-tone/40"
                    }`}
                    // Each wobbles to its own beat, wherever it goes.
                    style={{
                      animationDelay: `${(kernel.modules.indexOf(entry.module) % 3) * -120}ms`,
                    }}
                  >
                    <span className="flex items-start justify-between">
                      <span className="flex size-10 items-center justify-center rounded-full bg-tone/15 text-tone">
                        <ModuleIcon name={entry.look.icon} size={20} strokeWidth={1.75} />
                      </span>
                      <button
                        type="button"
                        ref={(node) => {
                          if (node) grips.current.set(id, node);
                          else grips.current.delete(id);
                        }}
                        aria-label={t.grab(name)}
                        aria-describedby={hintId}
                        aria-pressed={held}
                        data-press="none"
                        onPointerDown={press(id, true)}
                        // Safari takes the focus from a button that is pressed, which would put the
                        // tile down just before the click that is meant to.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onGrip(id)}
                        onKeyDown={onGripKey(id)}
                        onBlur={() => {
                          if (latest.current.hand?.keys) put("here");
                        }}
                        className="-mt-[13px] -mr-[13px] flex size-11 cursor-[inherit] touch-none items-center justify-center rounded-full text-ink-muted"
                      >
                        <GripVertical size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </span>
                    <span className="type-heading truncate">{name}</span>
                    <span className="type-caption line-clamp-2 text-ink-muted">
                      {summary ?? entry.t.description}
                    </span>
                    <span className="mt-auto flex items-center justify-between">
                      <span className="type-numeric text-ink-muted">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="flex gap-1">
                        <StepButton
                          label={t.moveEarlier(name)}
                          disabled={index === 0}
                          onClick={() => moveTo(id, index - 1)}
                        >
                          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
                        </StepButton>
                        <StepButton
                          label={t.moveLater(name)}
                          disabled={index === order.length - 1}
                          onClick={() => moveTo(id, index + 1)}
                        >
                          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                        </StepButton>
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => change({ order: order.filter((other) => other !== id) })}
                    aria-label={t.removeOne(name)}
                    className="absolute -top-2.5 -left-2.5 flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface-raised text-ink shadow-float hover:text-danger"
                  >
                    <Minus size={16} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-col gap-3">
        {order.length === 0 ? null : <h2 className="type-label text-ink-muted">{t.available}</h2>}
        {available.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map((module) => {
              const entry = info.get(module.id)!.entry;
              return (
                <li key={module.id} style={toneStyle(entry.look.tone)}>
                  <button
                    type="button"
                    onClick={() => change({ order: [...order, module.id] })}
                    aria-label={t.addOne(entry.t.name)}
                    className="group flex h-full w-full items-start gap-3 rounded-[18px] border-2 border-dashed border-line p-3.5 text-left transition-colors hover:border-tone/70 hover:bg-tone/[0.05]"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone">
                      <ModuleIcon name={entry.look.icon} size={20} strokeWidth={1.75} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="type-heading">{entry.t.name}</span>
                      <span className="type-caption text-ink-muted">{entry.t.description}</span>
                      <span className="type-caption text-ink">{t.say(entry.t.example)}</span>
                      {module.author ? (
                        <span className="type-label mt-1 text-ink-muted">
                          {t.by(module.author)}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line-strong text-ink-muted group-hover:border-tone group-hover:text-tone">
                      <Plus size={18} strokeWidth={2} aria-hidden="true" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="type-caption text-ink-muted">{t.allOnScreen}</p>
        )}
      </div>

      <Button
        variant="primary"
        size="lg"
        className="self-start"
        disabled={order.length === 0 || busy}
        onClick={finish}
      >
        {t.start}
      </Button>
    </section>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-9 items-center justify-center rounded-full border border-line text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

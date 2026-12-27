"use client";

import {
  useEffect,
  useLayoutEffect,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { closestTo, edgeScroll } from "@/lib/arrange";
import { glide, halt, wake, whereabouts } from "@/lib/glide";
import { buzz } from "@/lib/haptics";
import { durations, easings, reducedMotion, springEasing, springs } from "@/lib/motion";
import { speedometer } from "@/lib/speedometer";
import type { Swing } from "@/lib/spring";

/*
 * Dragging, the same everywhere (docs/motion.md, "Moving things by hand"): what is dragged
 * behaves as an object in the hand, and what makes room for it, as objects that are pushed.
 *
 * - Picked up with a mouse as soon as it moves a few pixels; with a finger, by resting on it, so
 *   that a finger that just slides still scrolls the page. It starts from where it is, and rises: a
 *   little bigger, with a deeper shadow.
 * - In hand it is exactly under the pointer. Near the top and the bottom of the window the page
 *   scrolls under it, faster the closer it is.
 * - Let go of, it goes to its place at the speed of the hand. Escape puts it back.
 * - Whatever makes room glides there, and turns round without stopping if it has to come back.
 * - Taken again on its way, it stops there and goes on from there.
 *
 * All of it is drawn with `transform`, from the place each thing has in the page; what rises is its
 * first child. Which place that is, and what a drop means, is the screen's to say (`DragHost`).
 */

/** What does something of its own when pressed. Dragged by it, a thing moves and it does nothing. */
export const CONTROL =
  "button, a, input, textarea, select, label, summary, [role=button], [role=checkbox], [role=radio], [role=slider]";
/** Where a press never drags: what is typed in, slid or in a window of its own. */
const NEVER = "dialog, input, textarea, select, [role=slider], [contenteditable=true]";

/** How far a mouse moves before it is dragging rather than clicking. */
const SLOP = 6;
/** The same on something with a click of its own, which is easy to nudge, and for a finger. */
const CONTROL_SLOP = 10;
/** The same on a thing caught on its way: it is in the hand already. */
const CAUGHT_SLOP = 1;
/** How long a finger rests on a thing before it lifts. */
const LONG_PRESS = 400;
/** The same on one that is there to be moved: a card already selected, a tile being ordered. */
const SHORT_PRESS = 180;
/** The app's header covers the top of the window, and the Voice Dock the bottom. */
const HEADER = 64;
const DOCK = 104;
/** A frame of a 60 Hz screen, in milliseconds. */
const FRAME = 1000 / 60;
/** How much bigger a thing is drawn in the hand, unless its screen says otherwise. */
const GROWS = 1.02;
/** The room left around one that is brought into sight, in pixels. */
const MARGIN = 12;
/** How long after a lift or a drop its frame, the busiest there is, is surely over. */
const CALM = 100;
/** The name of the animation that raises a thing and puts it down. */
const RISE = "pw-drag-rise";

const STILL: Swing = { at: 0, speed: 0 };
const draw = ([x, y]: number[]) => ({ transform: `translate(${x}px, ${y}px)` });

export interface DragHost {
  /** Everything that moves, by its id: drawn at its place in the page, or on its way there. */
  tiles: RefObject<Map<string, HTMLElement>>;
  /** How much bigger one is drawn in the hand: 1.02 when nothing is said, more for small things. */
  grows?: number;
  /** Picked up. */
  onLift: (id: string) => void;
  /** Moved: where its top left corner is now, in the window. The moment to make room for it. */
  onMove: (id: string, left: number, top: number) => void;
  /** Let go of. `back` when it was cancelled: everything goes back to where it was. */
  onDrop: (id: string, put: "here" | "back") => void;
}

/** What is pressed, and perhaps in hand. */
interface Held {
  id: string;
  node: HTMLElement;
  pointerId: number;
  /** A finger that has to rest on it first. */
  waits: boolean;
  timer: number | null;
  slop: number;
  active: boolean;
  /** Drawn this far from its place: from the moment it is caught or lifted. */
  off: { x: number; y: number } | null;
  /** From its top left corner to the pointer, once in hand. */
  grab: { x: number; y: number };
  start: { x: number; y: number };
  x: number;
  y: number;
  speed: ReturnType<typeof speedometer>;
}

/**
 * Raises a thing in the hand, or puts it down, from however it is drawn. It is not a class with a
 * transition: the screen may move its element in the page as it is let go of, which cuts those short.
 */
function rise(node: HTMLElement, grows: number | null) {
  const shell = node.firstElementChild;
  if (!shell) return;
  const style = getComputedStyle(shell);
  const [scale, boxShadow] = [style.scale, style.boxShadow];
  const before = shell.getAnimations().filter((one) => one.id === RISE);
  const still = reducedMotion();
  const up = {
    scale: String(still ? 1 : grows),
    boxShadow: style.getPropertyValue("--shadow-float"),
  };
  shell.animate([{ scale, boxShadow }, grows === null ? {} : up], {
    id: RISE,
    duration: still ? durations.instant : springs.bouncy.duration,
    easing: still ? easings.standard : springEasing("bouncy"),
    fill: grows === null ? "none" : "forwards",
  });
  for (const one of before) one.cancel();
}

function createDrag() {
  let host: DragHost | null = null;
  let held: Held | null = null;
  let scrolling: number | null = null;
  /** The one let go of last: it is still at hand, so it can be caught on its way. */
  let last: string | null = null;
  /** Where everything was the last time it was placed, on the grid, in pixels. */
  let places: { width: number; at: Map<string, { x: number; y: number }> } = {
    width: 0,
    at: new Map(),
  };

  /** Where a thing's place is in the window. */
  const placeOf = (node: HTMLElement) => {
    const frame = node.offsetParent?.getBoundingClientRect();
    return { x: (frame?.left ?? 0) + node.offsetLeft, y: (frame?.top ?? 0) + node.offsetTop };
  };

  const put = (now: Held, x: number, y: number) => {
    now.off = { x, y };
    now.node.style.transform = draw([x, y]).transform;
  };

  /** Keeps what is in hand under the pointer, whatever place the page gives it. */
  const follow = () => {
    if (!held?.active) return;
    const place = placeOf(held.node);
    put(held, held.x - held.grab.x - place.x, held.y - held.grab.y - place.y);
  };

  const move = () => {
    if (!held?.active) return;
    follow();
    host?.onMove(held.id, held.x - held.grab.x, held.y - held.grab.y);
  };

  /**
   * While something is in hand, nothing on the page can be selected: Safari selects whatever is
   * closest to a finger that rests, an empty cell of the grid or a line of the Voice Dock. It is a
   * style of the whole page, so it waits for a calm moment; Safari takes half a second.
   */
  const guardText = () =>
    window.setTimeout(() => {
      const { style } = document.documentElement;
      // By the name that every browser knows.
      if (held?.active) style.setProperty("-webkit-user-select", "none");
      else style.removeProperty("-webkit-user-select");
    }, CALM);

  /** Near the top or the bottom edge the page scrolls under what is in hand. */
  const scrollAtEdges = (from: number, owed: number) => (now: number) => {
    scrolling = null;
    if (!held?.active) return;
    const free = { top: HEADER, bottom: window.innerHeight - DOCK };
    // As much as the time that passed asks for, so it is as fast on a screen of 120 Hz; what is
    // less than a pixel waits for the next frame.
    const frames = Math.min(3, Math.max(0, now - from) / FRAME);
    const by = owed + frames * edgeScroll(held.y, held.start.y, free, window.innerHeight);
    const whole = Math.trunc(by);
    const at = window.scrollY;
    // As far as the page itself goes. Something dragged past its end makes the page scroll
    // further, and following it there would never stop.
    const end = Math.max(at, document.body.offsetHeight - window.innerHeight);
    if (whole !== 0) window.scrollTo(0, Math.min(at + whole, end));
    if (window.scrollY !== at) move();
    scrolling = requestAnimationFrame(scrollAtEdges(now, by - whole));
  };

  const lift = () => {
    const now = held;
    if (!now || now.active) return;
    if (now.timer !== null) window.clearTimeout(now.timer);
    now.timer = null;
    // Gone from the screen while the finger rested on it.
    if (host?.tiles.current.get(now.id) !== now.node) return stop("back");
    const [x, y] = halt(now.node) ?? [];
    const off = now.off ?? { x: x?.at ?? 0, y: y?.at ?? 0 };
    const place = placeOf(now.node);
    // From where it is, not in one jump: the pixels that told this from a click are left out.
    const [right, down] = [now.x - now.start.x, now.y - now.start.y];
    const kept = Math.min(1, now.slop / Math.max(1, Math.hypot(right, down)));
    now.grab = {
      x: now.start.x + right * kept - (place.x + off.x),
      y: now.start.y + down * kept - (place.y + off.y),
    };
    now.active = true;
    put(now, off.x, off.y);
    rise(now.node, host.grows ?? GROWS);
    if (now.waits) buzz("hold");
    host.onLift(now.id);
    move();
    guardText();
    scrolling ??= requestAnimationFrame(scrollAtEdges(performance.now(), 0));
  };

  const release = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onEnd);
    window.removeEventListener("pointercancel", onEnd);
    if (scrolling !== null) cancelAnimationFrame(scrolling);
    scrolling = null;
  };

  /** Lets go of it. Not lifted yet, nothing happened, and what was caught goes on its way. */
  const stop = (where: "here" | "back", at?: number) => {
    const was = held;
    if (!was) return;
    held = null;
    release();
    if (was.timer !== null) window.clearTimeout(was.timer);
    if (was.off) {
      const pace = was.active ? was.speed.read(at) : { x: 0, y: 0 };
      was.node.style.transform = "";
      const from = [
        { at: was.off.x, speed: pace.x * 1000 },
        { at: was.off.y, speed: pace.y * 1000 },
      ];
      glide(was.node, "bouncy", from, draw);
      last = was.id;
    }
    if (!was.active) return;
    rise(was.node, null);
    host?.onDrop(was.id, where);
    guardText();
  };

  /** Puts back what is in hand, if anything is. Letting go of the button then presses nothing. */
  const cancel = () => {
    if (!held?.active) return false;
    stop("back");
    const later = new AbortController();
    const options = { capture: true, signal: later.signal };
    const onRelease = (event: PointerEvent) => {
      later.abort();
      if (event.type === "pointerup") swallowClick();
    };
    window.addEventListener("pointerup", onRelease, options);
    window.addEventListener("pointercancel", onRelease, options);
    return true;
  };

  const onMove = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.pointerId) return;
    // The button came up where this page could not see it.
    if (event.pointerType === "mouse" && event.buttons === 0) return stop("here", event.timeStamp);
    held.x = event.clientX;
    held.y = event.clientY;
    held.speed.add(held.x, held.y, event.timeStamp);
    if (held.active) return move();
    if (Math.hypot(held.x - held.start.x, held.y - held.start.y) < held.slop) return;
    // A finger that slides before the thing lifts is scrolling the page: let it.
    if (held.waits) return stop("here");
    lift();
  };

  const onEnd = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.pointerId) return;
    if (held.active) swallowClick();
    stop(event.type === "pointercancel" ? "back" : "here", event.timeStamp);
  };

  return {
    /** The screen this is dragging for, as it is now. */
    serve(now: DragHost) {
      host = now;
    },

    /**
     * A press on a thing. `ready` when it is there to be moved, so a finger waits less; `grip` on
     * a handle, which moves at once (and needs `touch-action: none`). Whether it was taken.
     */
    press(
      event: ReactPointerEvent<HTMLElement>,
      id: string,
      { ready = false, grip = false }: { ready?: boolean; grip?: boolean } = {},
    ): boolean {
      const on = event.target as Element;
      if (event.button !== 0 || !event.isPrimary || held || on.closest(NEVER)) return false;
      const node = host?.tiles.current.get(id);
      if (!node) return false;
      const finger = event.pointerType !== "mouse";
      // Still flying from the hand that let it go: it stops there, and needs no picking up.
      const caught = last === id ? halt(node) : null;
      const { clientX: x, clientY: y } = event;
      const control = !grip && on.closest(CONTROL) !== null;
      held = {
        id,
        node,
        pointerId: event.pointerId,
        waits: finger && !grip && !caught,
        timer: null,
        slop: control ? CONTROL_SLOP : caught ? CAUGHT_SLOP : finger ? CONTROL_SLOP : SLOP,
        active: false,
        off: null,
        grab: { x: 0, y: 0 },
        start: { x, y },
        x,
        y,
        speed: speedometer(),
      };
      held.speed.add(x, y, event.timeStamp);
      if (caught) put(held, caught[0]!.at, caught[1]!.at);
      if (held.waits) held.timer = window.setTimeout(lift, ready ? SHORT_PRESS : LONG_PRESS);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
      return true;
    },

    /** Whether something is pressed or in hand. */
    busy: () => held !== null,

    /** Puts back what is in hand, because the screen changed under it. Whether anything was. */
    cancel,

    /** The same look for one picked up with the keys, which the screen moves by itself. */
    rise(id: string, up: boolean) {
      const node = host?.tiles.current.get(id);
      if (node) rise(node, up ? (host?.grows ?? GROWS) : null);
    },

    /** Scrolls the page until a thing's place can be seen: the keys may take it out of sight. */
    reveal(id: string) {
      const node = host?.tiles.current.get(id);
      if (!node) return;
      const { y } = placeOf(node);
      const above = y - MARGIN - HEADER;
      const below = y + node.offsetHeight + MARGIN - (window.innerHeight - DOCK);
      const by = above < 0 ? above : Math.max(0, Math.min(above, below));
      // In sight already, it still says so: the page may be on its way to where it was before.
      const behavior = by && !reducedMotion() ? "smooth" : "instant";
      window.scrollTo({ top: window.scrollY + by, behavior });
    },

    /**
     * For a layout effect, after the screen may have moved things, on the grid or in the page:
     * what is in hand stays under the pointer, and the others glide from where they are drawn, at
     * the speed they have, to their new place. `except` is one that is moved by something else.
     */
    settle(except?: string | null) {
      const tiles = host?.tiles.current;
      if (!tiles) return;
      const at = new Map<string, { x: number; y: number }>();
      const [some] = tiles.values();
      const width = (some?.offsetParent as HTMLElement | null | undefined)?.offsetWidth ?? 0;
      for (const [id, node] of tiles) {
        const now = { x: node.offsetLeft, y: node.offsetTop };
        at.set(id, now);
        wake(node);
        // On a page of another width everything is somewhere else, and nothing has moved.
        const was = places.width === width ? places.at.get(id) : undefined;
        if (!was || id === except || (was.x === now.x && was.y === now.y)) continue;
        const [right, down] = [was.x - now.x, was.y - now.y];
        if (held?.id === id) {
          if (held.off && !held.active) put(held, held.off.x + right, held.off.y + down);
          continue;
        }
        const [x = STILL, y = STILL] = whereabouts(node) ?? [];
        glide(
          node,
          "bouncy",
          [
            { at: right + x.at, speed: x.speed },
            { at: down + y.at, speed: y.speed },
          ],
          draw,
        );
      }
      places = { width, at };
      follow();
    },

    /** Once lifted, a finger moves the thing and not the page, letting go presses nothing, and Escape puts it back. */
    listen() {
      const hold = (event: TouchEvent) => {
        if (held?.active && event.cancelable) event.preventDefault();
      };
      // Resting a finger on it lifts it: no menu over it.
      const menu = (event: Event) => {
        if (held?.waits) event.preventDefault();
      };
      // A link or a picture on it is not dragged off the page: the thing is moved.
      const ours = (event: Event) => {
        if (held) event.preventDefault();
      };
      // Escape is for what is in hand, before anything else hears of it.
      const escape = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || !cancel()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      // They have to be there before the touch starts, and must not be passive.
      const over = new AbortController();
      const options = { passive: false, capture: true, signal: over.signal };
      window.addEventListener("touchmove", hold, options);
      window.addEventListener("touchend", hold, options);
      window.addEventListener("contextmenu", menu, options);
      window.addEventListener("dragstart", ours, options);
      window.addEventListener("keydown", escape, options);
      return () => {
        over.abort();
        stop("back");
      };
    },
  };
}

/** One of these per screen: what it returns is the same from one render to the next. */
export function useDrag(host: DragHost) {
  const [drag] = useState(createDrag);
  useLayoutEffect(() => drag.serve(host));
  useEffect(() => drag.listen(), [drag]);
  return drag;
}

/**
 * For things in rows, each as big as the ones beside it: the place in the list that one of them is
 * over, when its top left corner is here in the window (`onMove`).
 */
export function placeOver(
  tiles: ReadonlyMap<string, HTMLElement>,
  id: string,
  left: number,
  top: number,
): number {
  const node = tiles.get(id);
  const frame = node?.offsetParent?.getBoundingClientRect();
  if (!node || !frame) return -1;
  const middleOf = (one: HTMLElement, x = one.offsetLeft, y = one.offsetTop) => ({
    x: x + one.offsetWidth / 2,
    y: y + one.offsetHeight / 2,
  });
  const middles = [...tiles.values()]
    .map((one) => middleOf(one))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  return closestTo(middleOf(node, left - frame.left, top - frame.top), middles);
}

/** The click the browser sends after a drag presses nothing. One of a new press does. */
export function swallowClick() {
  const over = new AbortController();
  const options = { capture: true, signal: over.signal };
  const swallow = (event: MouseEvent) => {
    over.abort();
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("click", swallow, options);
  window.addEventListener("pointerdown", () => over.abort(), options);
  window.setTimeout(() => over.abort(), 60);
}

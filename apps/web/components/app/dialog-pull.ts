import { animate } from "motion";
import { physics, reducedMotion } from "@/lib/motion";
import { leaves, resist, strain } from "@/lib/pull";
import { speedometer } from "@/lib/speedometer";

/** How far a finger may drift and still be pressing something, in pixels: what iOS allows. */
const SLOP = 10;

/** How long a finger rests on the field being written before it moves its caret, in milliseconds. */
const HOLD = 400;

interface PullOptions {
  /** Whether it can be taken hold of at this moment. */
  ready: () => boolean;
  /** Whether it may leave. One that may not follows the finger less and less, and comes back. */
  free: () => boolean;
  /** Let go of on its way out, at this speed down the screen, in pixels per second. */
  onLeave: (speed: number) => void;
}

/** Whether a point is outside an element's box. For a dialog, that is its backdrop. */
export function outside(element: Element, point: { clientX: number; clientY: number }): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const { clientX: x, clientY: y } = point;
  return x < left || x > right || y < top || y > bottom;
}

/** Whether the page is zoomed in: a finger moves the view over it then, dialogs and all. */
const zoomedIn = () => (window.visualViewport?.scale ?? 1) > 1.01;

/** Whether a finger is selecting text in the dialog, or moving the caret of the field in use. */
function selecting(dialog: Element, on: Element, rested: number): boolean {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    if (field === on && rested > HOLD) return true;
    if (dialog.contains(field) && field.selectionStart !== field.selectionEnd) return true;
  }
  const selection = document.getSelection();
  return Boolean(selection && !selection.isCollapsed && dialog.contains(selection.anchorNode));
}

/**
 * Whether the finger is on something of its own inside the dialog: what can still scroll back up,
 * or what is dragged by itself, which already says so with `touch-action: none`.
 */
function spokenFor(target: Element, dialog: Element): boolean {
  for (let el: Element | null = target; el; el = el === dialog ? null : el.parentElement)
    if (el.scrollTop > 0 || getComputedStyle(el).touchAction === "none") return true;
  return false;
}

/**
 * Lets a finger pull a dialog down and away (principle 3): it follows the finger pixel for pixel,
 * the page behind comes back into the light, and on release it leaves or springs home with the
 * finger's speed. Only from the top of what scrolls inside it, and only downwards: anything else
 * is still the browser's to scroll.
 *
 * The distance lives in the `translate` property. `transform` belongs to opening and closing, so
 * a dialog can be taken hold of while it is still arriving, and leaves from where it was let go.
 * `--pull` says how much of its own height that is, for the backdrop (`globals.css`).
 */
export function pullable(dialog: HTMLDialogElement, { ready, free, onLeave }: PullOptions) {
  /** The finger on the dialog, while it may still turn into a pull. */
  let finger: { id: number; x: number; y: number; at: number; on: Element } | null = null;
  /**
   * The pull under way: how far the finger has pulled, and where it was last. The dialog moves
   * from the first move that arrives, not from the touch: some browsers keep the first pixels to
   * themselves, and it would jump them. `before` is those, which count to tell where it is going.
   * A finger that catches it on its way home may only be pressing something: `moved` is whether
   * it is pulling after all, and `start` where it came down.
   */
  let held: {
    id: number;
    reach: number;
    before: number;
    y: number | null;
    free: boolean;
    start: { x: number; y: number };
    moved: boolean;
  } | null = null;
  let speed = speedometer();
  let away = 0;
  let height = 1;
  let settling: { stop: () => void } | null = null;

  const place = (distance: number) => {
    away = distance;
    dialog.style.translate = `0 ${distance}px`;
    dialog.style.setProperty("--pull", Math.min(1, Math.max(0, distance / height)).toFixed(3));
  };

  /** Back to an ordinary dialog, wherever it was. */
  const rest = () => {
    settling?.stop();
    settling = null;
    held = null;
    finger = null;
    away = 0;
    dialog.style.translate = "";
    dialog.style.removeProperty("--pull");
    dialog.removeAttribute("data-pulled");
  };

  const take = (touch: Touch, before = 0) => {
    settling?.stop();
    settling = null;
    finger = null;
    const may = free();
    held = {
      id: touch.identifier,
      // Caught on its way home, it goes on from where it is.
      reach: may && away > 0 ? away : strain(away),
      before,
      y: null,
      free: may,
      start: { x: touch.clientX, y: touch.clientY },
      moved: before > 0,
    };
    height = Math.max(1, dialog.offsetHeight);
    dialog.setAttribute("data-pulled", "");
  };

  const settle = (velocity = 0) => {
    held = null;
    if (away === 0 || reducedMotion()) return rest();
    settling = animate(away, 0, {
      ...physics("bouncy"),
      velocity,
      onUpdate: place,
      onComplete: rest,
    });
  };

  const onStart = (event: TouchEvent) => {
    // A second finger: not a pull any more.
    if (held) return settle();
    finger = null;
    const touch = event.changedTouches[0];
    const on = event.target;
    if (event.touches.length > 1 || !touch || !(on instanceof Element)) return;
    if (!ready() || zoomedIn()) return;
    // A dialog opened from this one is inside it, and pulls for itself.
    if (on.closest("dialog") !== dialog || outside(dialog, touch)) return;
    speed = speedometer();
    speed.add(touch.clientX, touch.clientY, event.timeStamp);
    if (settling) return take(touch);
    finger = {
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      at: event.timeStamp,
      on,
    };
  };

  const onMove = (event: TouchEvent) => {
    const id = held?.id ?? finger?.id;
    const touch = [...event.touches].find((one) => one.identifier === id);
    if (!touch) return;
    speed.add(touch.clientX, touch.clientY, event.timeStamp);
    if (finger) {
      const { x, y, at, on } = finger;
      const right = touch.clientX - x;
      const down = touch.clientY - y;
      // It may still be a press. Safari gives up on a press, and on scrolling, at the first move
      // it is told not to follow, so nothing is said until it is clear.
      if (Math.hypot(right, down) < SLOP) return;
      finger = null;
      if (!event.cancelable || down <= Math.abs(right)) return;
      if (spokenFor(on, dialog) || selecting(dialog, on, event.timeStamp - at)) return;
      take(touch, down);
    }
    if (!held) return;
    const { start } = held;
    held.moved ||= Math.hypot(touch.clientX - start.x, touch.clientY - start.y) >= SLOP;
    if (held.moved && event.cancelable) event.preventDefault();
    held.reach += touch.clientY - (held.y ?? touch.clientY);
    held.y = touch.clientY;
    place(held.free && held.reach > 0 ? held.reach : resist(held.reach));
  };

  const onEnd = (event: TouchEvent) => {
    finger = null;
    if (!held || [...event.touches].some((one) => one.identifier === held?.id)) return;
    const { free: may, reach, before, moved } = held;
    // A press on something while it was coming home: it is answered, and the way home goes on.
    if (!moved) return settle();
    // It was a pull, not a press on whatever was under the finger.
    if (event.cancelable) event.preventDefault();
    if (event.type === "touchcancel" || !may || reach < 0) return settle();
    const pace = speed.read(event.timeStamp).y;
    if (!leaves(reach + before, pace, height)) return settle(pace * 1000);
    held = null;
    onLeave(pace * 1000);
  };

  dialog.addEventListener("touchstart", onStart, { passive: true });
  dialog.addEventListener("touchmove", onMove, { passive: false });
  dialog.addEventListener("touchend", onEnd, { passive: false });
  dialog.addEventListener("touchcancel", onEnd, { passive: true });
  return {
    settle,
    rest,
    stop: () => {
      rest();
      dialog.removeEventListener("touchstart", onStart);
      dialog.removeEventListener("touchmove", onMove);
      dialog.removeEventListener("touchend", onEnd);
      dialog.removeEventListener("touchcancel", onEnd);
    },
  };
}

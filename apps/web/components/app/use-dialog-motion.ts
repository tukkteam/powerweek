"use client";

import { animate } from "motion";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { outside, pullable } from "@/components/app/dialog-pull";
import { bezier, durations, physics, reducedMotion } from "@/lib/motion";

/*
 * Dialogs open from what you tapped and close back into it (principle 4), on springs that can be
 * turned round mid-flight with their velocity (principle 2): close a dialog while it is still
 * opening and it heads home from where it is; press what it is going back into and it returns. A
 * finger can also pull one down and away, and a press outside closes it; neither takes away
 * something typed that is not saved yet.
 */

/** What was last pressed, and what last had the focus: where the next dialog grows from. */
let pressed: { element: Element; at: number } | null = null;
let focused: Element | null = null;
/** A dialog takes the focus as it opens. This had it before that, on the page or in a dialog. */
let focusedBehind: Element | null = null;
/** Whether the keyboard was the last thing used: only then does a focus moved here show a ring. */
let byKeyboard = false;
/** The last press, and the first of its run: a double click is a run of two. */
let press = { x: 0, y: 0, at: 0, first: 0 };
/** When a dialog last opened, set off home or was brought back. */
let turned = 0;
let listening = false;

const ORIGIN = "button, a, [role='button'], [data-origin]";

/** How soon after one press another is the rest of a double click, in milliseconds, and how near. */
const AGAIN = 500;
const NEAR = 24;

function note({ target }: Event) {
  const element = target instanceof Element ? target.closest(ORIGIN) : null;
  if (element) pressed = { element, at: performance.now() };
}

function listen() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener(
    "pointerdown",
    (event) => {
      byKeyboard = false;
      const at = performance.now();
      const { clientX: x, clientY: y } = event;
      const again = at - press.at < AGAIN && Math.hypot(x - press.x, y - press.y) < NEAR;
      press = { x, y, at, first: again ? press.first : at };
      note(event);
    },
    { capture: true, passive: true },
  );
  // A finger that lands beside a small button presses it all the same: only the click says so.
  document.addEventListener("click", note, { capture: true, passive: true });
  document.addEventListener("keydown", () => (byKeyboard = true), { capture: true, passive: true });
  document.addEventListener(
    "focusin",
    (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest("dialog") !== focused?.closest("dialog")) focusedBehind = focused;
      focused = event.target;
    },
    { capture: true },
  );
}

/**
 * Whether this click is the rest of a double click that already did something to a dialog. The
 * dialog it opened is under the pointer by then, and whatever is there was not what was pressed.
 */
const isEcho = () =>
  !byKeyboard && press.first < turned && turned < press.at && performance.now() - press.at < AGAIN;

/**
 * What a dialog was opened from. A press in the last moment (a tap, a click or a long press), or
 * else what has the focus (Enter or Space). It is on the page, or in a dialog that is still open
 * behind this one.
 */
function origin(dialog: HTMLDialogElement): Element | null {
  const recent = pressed && performance.now() - pressed.at < 1200 ? pressed.element : null;
  const pointed = byKeyboard ? null : recent;
  const behind = (el: Element | null) =>
    el?.isConnected && !dialog.contains(el) && !el.closest("dialog:not([open])");
  return [pointed, focused, focusedBehind].find(behind) ?? null;
}

/**
 * Safari rings what a dialog focuses as it opens, also when it was opened with a tap. The ring is
 * for the keyboard: take it off, and leave the focus where it is.
 */
function unring(dialog: HTMLDialogElement) {
  const on = document.activeElement;
  if (!(on instanceof HTMLElement) || !dialog.contains(on)) return;
  if (!on.matches(ORIGIN) || !on.matches(":focus-visible")) return;
  on.blur();
  on.focus({ preventScroll: true, focusVisible: false });
}

/** The forms of a dialog, without those of a dialog opened inside it. */
const formsOf = (dialog: HTMLDialogElement) =>
  [...dialog.querySelectorAll("form")].filter((form) => form.closest("dialog") === dialog);

/** What the fields of a form hold. */
const holds = (form: HTMLFormElement) =>
  JSON.stringify(
    [...form.querySelectorAll<HTMLInputElement>("input, select, textarea")].map((field) =>
      field.matches("[type='checkbox'], [type='radio']") ? field.checked : field.value,
    ),
  );

/** What each form held as it came. When it holds anything else, something was written in it. */
const asItCame = new WeakMap<HTMLFormElement, string>();

const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Where to stand, relative to the dialog's own place, so it covers `from`. */
function towards(dialog: HTMLDialogElement, from: Element | null) {
  const box = dialog.getBoundingClientRect();
  // The dialog may be mid-animation: take its translation off to find its resting centre. A
  // scale about the centre leaves the centre where it is.
  const moved = new DOMMatrixReadOnly(getComputedStyle(dialog).transform);
  const rest = { x: centre(box).x - moved.e, y: centre(box).y - moved.f };
  const width = box.width / (moved.a || 1);
  const target = from?.isConnected ? from.getBoundingClientRect() : null;
  if (!target || target.width === 0) return { x: 0, y: 32, scale: 0.88 };
  const to = centre(target);
  return { x: to.x - rest.x, y: to.y - rest.y, scale: clamp(target.width / width, 0.12, 0.9) };
}

/**
 * A dialog handing over to the next one (`handOff`): it stays on screen, waiting for the next
 * dialog to open, and then the two morph into each other: the old box moves and resizes onto
 * the new one while fading out, the new one starts at the old box and settles into its own.
 */
interface Handing {
  dialog: HTMLDialogElement;
  box: DOMRect;
  origin: Element | null;
  at: number;
  morph: (into: DOMRect, done: () => void) => void;
}
let handing: Handing | null = null;
/** Every value these animations touch, at rest. */
const AT_REST = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, opacity: 1 };

/** How long a hand-over waits for the next dialog before it closes the ordinary way. */
const HAND_OVER_WAIT = 400;

/** How hard a dialog that stays shrugs off a press outside: its scale's speed, per second. */
const SHRUG = 0.5;

export interface DialogMotion {
  /**
   * Close with the way back: the dialog shrinks into what opened it. Use instead of the element's
   * own `close()`, once what the dialog was for is done: something saved, something chosen.
   */
  close: () => void;
  /**
   * The same, for a button that only closes it ("Close", "Cancel"): nothing was done, so pressing
   * what opened the dialog while it leaves brings it back.
   */
  dismiss: () => void;
  /**
   * Close by turning into the next dialog: call it, then open the other one (in the same event).
   * For "Edit" in a detail that opens an editor: one window that changes, not one that leaves
   * and another that arrives. The next dialog also inherits the way home: closing it shrinks
   * into what opened the first.
   */
  handOff: () => void;
}

/**
 * Gives a native `<dialog>` its motion. Opening needs nothing: `showModal()` is noticed and the
 * dialog grows out of what was tapped (or morphs out of a dialog that handed over to it).
 * Closing goes through `close`, `dismiss` or `handOff`; Escape dismisses it, and so do a press
 * outside and a finger that pulls the dialog down, unless something was written in its form.
 * `onClose` still fires once the dialog has closed.
 */
export function useDialogMotion(ref: RefObject<HTMLDialogElement | null>): DialogMotion {
  const state = useRef({
    from: null as Element | null,
    shown: false,
    closing: false,
    /** Closing without having done anything, so it may still be wanted back. */
    dismissed: false,
    stop: () => {},
  });

  /** Close with the way back, from wherever it is and at whatever speed it is going (px/s). */
  const leave = useCallback(
    (dismissed: boolean, speed = 0) => {
      const dialog = ref.current;
      const s = state.current;
      if (!dialog?.open || s.closing) return;
      s.closing = true;
      s.dismissed = dismissed;
      turned = performance.now();
      dialog.setAttribute("data-closing", "");
      const finish = () => {
        if (s.closing) dialog.close();
      };
      s.stop();
      if (reducedMotion()) {
        const fade = animate(dialog, { opacity: 0 }, { duration: durations.instant / 1000 });
        s.stop = () => fade.stop();
        void fade.then(finish);
        return;
      }
      const to = towards(dialog, s.from);
      const back = animate(
        dialog,
        { x: to.x, y: to.y, scale: to.scale },
        {
          ...physics("snappy"),
          ...(speed ? { y: { ...physics("snappy"), velocity: speed } } : {}),
        },
      );
      // Gone once it has faded into its origin, not when the spring's last pixel settles: the
      // page is usable again as soon as nothing is left to see.
      const fade = animate(
        dialog,
        { opacity: 0 },
        { duration: durations.base / 1000, ease: [...bezier.exit] },
      );
      s.stop = () => {
        back.stop();
        fade.stop();
      };
      void fade.then(finish);
    },
    [ref],
  );

  const close = useCallback(() => leave(false), [leave]);
  const dismiss = useCallback(() => leave(true), [leave]);

  const handOff = useCallback(() => {
    const dialog = ref.current;
    const s = state.current;
    if (!dialog?.open || s.closing) return;
    if (reducedMotion()) return close();
    s.closing = true;
    s.dismissed = false;
    s.stop();
    const box = dialog.getBoundingClientRect();
    let wait = 0;
    const entry: Handing = {
      dialog,
      box,
      origin: s.from,
      at: performance.now(),
      morph: (into, done) => {
        window.clearTimeout(wait);
        const move = animate(
          dialog,
          {
            x: centre(into).x - centre(box).x,
            y: centre(into).y - centre(box).y,
            scaleX: into.width / box.width,
            scaleY: into.height / box.height,
          },
          physics("smooth"),
        );
        const fade = animate(
          dialog,
          { opacity: 0 },
          { duration: durations.quick / 1000, ease: [...bezier.exit] },
        );
        s.stop = () => {
          move.stop();
          fade.stop();
        };
        void fade.then(() => {
          if (s.closing) dialog.close();
          done();
        });
      },
    };
    handing = entry;
    // Nothing opened after all: close the ordinary way.
    wait = window.setTimeout(() => {
      if (handing !== entry) return;
      handing = null;
      s.closing = false;
      close();
    }, HAND_OVER_WAIT);
  }, [ref, close]);

  useEffect(() => {
    listen();
    const dialog = ref.current;
    if (!dialog) return;
    const s = state.current;
    /** Nothing written in it would be lost: otherwise only a button or Escape closes it. */
    const free = () => formsOf(dialog).every((form) => holds(form) === asItCame.get(form));
    const pull = pullable(dialog, {
      ready: () => s.shown && !s.closing,
      free,
      onLeave: (speed) => leave(true, speed),
    });

    const opened = () => {
      if (dialog.open && !s.shown) {
        s.shown = true;
        s.closing = false;
        turned = performance.now();
        for (const form of formsOf(dialog)) asItCame.set(form, holds(form));
        pull.rest();
        dialog.removeAttribute("data-closing");
        s.stop();
        const before =
          handing && handing.dialog !== dialog && performance.now() - handing.at < HAND_OVER_WAIT
            ? handing
            : null;
        handing = null;
        if (!byKeyboard) unring(dialog);
        s.from = before ? before.origin : origin(dialog);
        if (reducedMotion()) {
          const fade = animate(dialog, { opacity: [0, 1] }, { duration: durations.instant / 1000 });
          s.stop = () => fade.stop();
          return;
        }
        if (before) {
          // Morph out of the dialog that handed over. Its backdrop stays until it has gone, so
          // the page behind never flickers; ours shows when it does.
          const into = dialog.getBoundingClientRect();
          dialog.setAttribute("data-handoff", "");
          before.morph(into, () => dialog.removeAttribute("data-handoff"));
          const settle = animate(
            dialog,
            {
              x: [centre(before.box).x - centre(into).x, 0],
              y: [centre(before.box).y - centre(into).y, 0],
              scaleX: [before.box.width / into.width, 1],
              scaleY: [before.box.height / into.height, 1],
              opacity: [0, 1],
            },
            {
              ...physics("smooth"),
              opacity: { duration: durations.quick / 1000, ease: [...bezier.standard] },
            },
          );
          s.stop = () => settle.stop();
          return;
        }
        const from = towards(dialog, s.from);
        const grow = animate(
          dialog,
          { x: [from.x, 0], y: [from.y, 0], scale: [from.scale, 1], opacity: [0, 1] },
          {
            ...physics("bouncy"),
            opacity: { duration: durations.quick / 1000, ease: [...bezier.standard] },
          },
        );
        s.stop = () => grow.stop();
      } else if (!dialog.open && s.shown) {
        // Closed, by `close` or directly: rest, ready for the next time.
        s.shown = false;
        s.closing = false;
        s.stop();
        s.stop = () => {};
        dialog.removeAttribute("data-closing");
        dialog.removeAttribute("data-handoff");
        // `motion` remembers each value it animated; put them all back at rest, or the next
        // opening would start from the last closing's scale.
        void animate(dialog, AT_REST, { duration: 0 });
        dialog.style.transform = "";
        dialog.style.opacity = "";
        pull.rest();
        // The browser gives the focus back to what had it, and what was pressed may never have: a
        // finger held down does not give it, nor does a click in Safari.
        if (s.from instanceof HTMLElement && s.from.matches(ORIGIN))
          s.from.focus({ preventScroll: true, ...(byKeyboard ? {} : { focusVisible: false }) });
      }
    };

    const observer = new MutationObserver(() => {
      opened();
      // What is in it may change for another form while it is open.
      for (const form of formsOf(dialog)) if (!asItCame.has(form)) asItCame.set(form, holds(form));
    });
    observer.observe(dialog, {
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
      subtree: true,
    });
    opened();
    const cancel = (event: Event) => {
      event.preventDefault();
      dismiss();
    };
    /** On its way out and wanted again: it turns round where it is. */
    const comeBack = () => {
      s.closing = false;
      turned = performance.now();
      s.stop();
      dialog.removeAttribute("data-closing");
      pull.settle();
      const back = reducedMotion()
        ? animate(dialog, { opacity: 1 }, { duration: durations.instant / 1000 })
        : animate(
            dialog,
            { x: 0, y: 0, scale: 1, opacity: 1 },
            {
              ...physics("bouncy"),
              opacity: { duration: durations.quick / 1000, ease: [...bezier.standard] },
            },
          );
      s.stop = () => back.stop();
    };
    // Both ends of the press: a selection dragged out of a field does not close anything.
    let began = false;
    const onBackdrop = (event: MouseEvent) => event.target === dialog && outside(dialog, event);
    const down = (event: PointerEvent) => {
      began = onBackdrop(event);
    };
    const click = (event: MouseEvent) => {
      const echo = isEcho();
      if (echo || dialog.hasAttribute("data-closing")) {
        // On its way out nothing in it answers, only what it is going back into.
        event.preventDefault();
        event.stopPropagation();
        const back = !echo && s.dismissed && s.from?.isConnected;
        if (back && !outside(s.from!, event)) comeBack();
        return;
      }
      if (!began || !onBackdrop(event)) return;
      if (free()) dismiss();
      else if (!reducedMotion())
        animate(dialog, { scale: 1 }, { ...physics("bouncy"), velocity: SHRUG });
    };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("pointerdown", down);
    dialog.addEventListener("click", click, true);
    return () => {
      observer.disconnect();
      dialog.removeEventListener("cancel", cancel);
      dialog.removeEventListener("pointerdown", down);
      dialog.removeEventListener("click", click, true);
      pull.stop();
      s.stop();
    };
  }, [ref, dismiss, leave]);

  return { close, dismiss, handOff };
}

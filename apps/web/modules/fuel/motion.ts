"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { durations, easings, reducedMotion, springEasing, springs } from "@/lib/motion";

/**
 * How the Meals card moves from one state of the day to the next. Everything goes from where it
 * was to where it is. The meal that is next is lit by one light: eating it sends the light on to
 * the one after, and an option chosen grows until it is the light, carrying its text. The options
 * not chosen fade; they come out of the dots that counted them; and the meals around make room. Each change is told apart by looking (which options were there, which is chosen now), so
 * a choice made by voice or on another device moves the same way as a tap.
 *
 * The markup says what is what: `data-slot` on each meal (with `data-chosen`, the id of its
 * chosen option), and inside it `data-part` = `light` (in the lit one), `label` or `title`, `data-dot` and
 * `data-bubble`; `data-late` = `light` or `options` on what waits for the rest. An empty element with `data-fx` takes the copies of what leaves.
 */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MealShot {
  box: Box;
  light: Box | null;
  label: Box | null;
  title: { box: Box; text: string; size: number; color: string } | null;
  dots: Box[];
  bubbles: { id: string; box: Box; node: HTMLElement }[];
}

interface Shot {
  width: number;
  /** Where what follows the meals starts (the days ahead), if anything does. */
  after: number | null;
  /** The light, wherever it is, and how it looks (full, or a dashed outline that asks). */
  light: { box: Box; look: string } | null;
  meals: Map<string, MealShot>;
}

function shoot(root: HTMLElement): Shot {
  const origin = root.getBoundingClientRect();
  const boxOf = (node: Element | null): Box | null => {
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  };
  const meals = new Map<string, MealShot>();
  for (const node of root.querySelectorAll<HTMLElement>("[data-slot]")) {
    const title = node.querySelector<HTMLElement>("[data-part=title]");
    const style = title ? getComputedStyle(title) : null;
    meals.set(node.dataset.slot!, {
      box: boxOf(node)!,
      light: boxOf(node.querySelector("[data-part=light]")),
      label: boxOf(node.querySelector("[data-part=label]")),
      title:
        title && style
          ? {
              box: boxOf(title)!,
              text: title.textContent ?? "",
              size: parseFloat(style.fontSize),
              color: style.color,
            }
          : null,
      dots: [...node.querySelectorAll("[data-dot]")].map((dot) => boxOf(dot)!),
      bubbles: [...node.querySelectorAll<HTMLElement>("[data-bubble]")].map((bubble) => ({
        id: bubble.dataset.bubble!,
        box: boxOf(bubble)!,
        node: bubble,
      })),
    });
  }
  const after = boxOf(root.nextElementSibling);
  const light = root.querySelector<HTMLElement>("[data-part=light]");
  return {
    width: origin.width,
    after: after && after.y,
    light: light && { box: boxOf(light)!, look: light.className },
    meals,
  };
}

const middle = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
const near = (a: number, b: number) => Math.abs(a - b) < 1;

/**
 * Plays the change whenever `state` does. Returns `capture`, to call just before a change made by
 * hand: things then start from where they are on screen, even halfway through another change.
 * `day` tells a change of the day (which has its own motion) from a change within it.
 */
export function useMealMotion(
  ref: RefObject<HTMLElement | null>,
  { state, day }: { state: string; day: string },
): () => void {
  const last = useRef<{ shot: Shot; day: string } | null>(null);
  const captured = useRef<Shot | null>(null);
  const running = useRef<Animation[]>([]);

  const capture = useCallback(() => {
    if (ref.current) captured.current = shoot(ref.current);
  }, [ref]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    for (const animation of running.current) animation.cancel();
    running.current = [];
    root.querySelector("[data-fx]")?.replaceChildren();
    const next = shoot(root);
    const before = last.current?.day === day ? (captured.current ?? last.current.shot) : null;
    captured.current = null;
    last.current = { shot: next, day };
    // The first drawing, another day, or a card that changed size: nothing to move from.
    if (before && near(before.width, next.width)) running.current = play(root, before, next);
  }, [ref, state, day]);

  return capture;
}

function play(root: HTMLElement, before: Shot, next: Shot): Animation[] {
  const all: Animation[] = [];
  const run = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = node.animate(frames, { fill: "backwards", ...options });
    all.push(animation);
    return animation;
  };
  if (reducedMotion()) {
    run(root, [{ opacity: 0.4 }, { opacity: 1 }], {
      duration: durations.instant,
      easing: easings.standard,
    });
    return all;
  }
  const smooth = { duration: springs.smooth.duration, easing: springEasing("smooth") };
  const bouncy = { duration: springs.bouncy.duration, easing: springEasing("bouncy") };
  const quick = { duration: durations.quick, easing: easings.standard };
  const styles = getComputedStyle(root);
  const onTone = styles.getPropertyValue("--bg").trim() || styles.color;
  const fx = root.querySelector<HTMLElement>("[data-fx]");

  // What comes after the meals makes room with them.
  const after = root.nextElementSibling;
  if (after && before.after !== null && next.after !== null && !near(before.after, next.after))
    run(
      after,
      [{ transform: `translateY(${before.after - next.after}px)` }, { transform: "none" }],
      smooth,
    );

  for (const [slot, to] of next.meals) {
    const node = root.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!;
    const part = (name: string) => node.querySelector<HTMLElement>(`[data-part=${name}]`);
    const from = before.meals.get(slot);
    if (!from) {
      run(node, [{ opacity: 0 }, { opacity: 1 }], quick);
      continue;
    }
    // The meal itself glides; what is inside it starts from its own old place, so the meal's
    // own shift is taken off.
    const dx = from.box.x - to.box.x;
    const dy = from.box.y - to.box.y;
    if (!near(dx, 0) || !near(dy, 0))
      run(node, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], smooth);
    const shift = (a: Box, b: Box) => ({ x: a.x - b.x - dx, y: a.y - b.y - dy });

    const label = part("label");
    if (label && from.label && to.label) {
      const d = shift(from.label, to.label);
      if (!near(d.x, 0) || !near(d.y, 0))
        run(label, [{ transform: `translate(${d.x}px, ${d.y}px)` }, { transform: "none" }], smooth);
    }

    // The option that is the choice now, if the options were open and have closed.
    const closed = from.bubbles.length > 0 && to.bubbles.length === 0;
    const grown = closed
      ? from.bubbles.find((bubble) => bubble.id === node.dataset.chosen)
      : undefined;

    // The meal's tick and arrow come once the light has grown under them; the options' own buttons,
    // once the meals below have moved out of their way.
    if (grown)
      for (const late of node.querySelectorAll("[data-late=light]"))
        run(late, [{ opacity: 0 }, { opacity: 1 }], { ...quick, delay: durations.quick });
    if (from.bubbles.length === 0 && to.bubbles.length > 0)
      for (const late of node.querySelectorAll("[data-late=options]"))
        run(late, [{ opacity: 0 }, { opacity: 1 }], { ...quick, delay: durations.base });

    const light = part("light");
    const lightFrom = grown?.box ?? before.light?.box;
    if (light && to.light && lightFrom) {
      const d = shift(lightFrom, to.light);
      if (
        !near(d.x, 0) ||
        !near(d.y, 0) ||
        !near(lightFrom.w, to.light.w) ||
        !near(lightFrom.h, to.light.h)
      )
        run(
          light,
          [
            {
              left: `${d.x}px`,
              top: `${d.y}px`,
              width: `${lightFrom.w}px`,
              height: `${lightFrom.h}px`,
            },
            { left: "0px", top: "0px", width: `${to.light.w}px`, height: `${to.light.h}px` },
          ],
          grown ? bouncy : smooth,
        );
    } else if (light) run(light, [{ opacity: 0 }, { opacity: 1 }], quick);

    const title = part("title");
    if (title && to.title) {
      const start = grown
        ? // The text sits inside its bubble, by the bubble's padding.
          {
            box: { ...grown.box, x: grown.box.x + INSET.x, y: grown.box.y + INSET.y },
            size: TEXT,
            color: onTone,
          }
        : from.title && from.title.text === to.title.text
          ? from.title
          : null;
      if (start) {
        const d = shift(start.box, to.title.box);
        if (!near(d.x, 0) || !near(d.y, 0) || !near(start.size, to.title.size))
          run(
            title,
            [
              {
                transform: `translate(${d.x}px, ${d.y}px) scale(${start.size / to.title.size})`,
                color: start.color,
              },
              { color: to.title.color, offset: 0.4 },
              { transform: "none", color: to.title.color },
            ],
            grown ? bouncy : smooth,
          );
      } else run(title, [{ opacity: 0 }, { opacity: 1 }], quick);
    }

    if (closed && fx)
      from.bubbles.forEach((bubble, index) => {
        if (bubble === grown) return;
        // A copy of the option, back to the dot that counts it, or simply gone.
        const copy = bubble.node.cloneNode(true) as HTMLElement;
        copy.removeAttribute("data-bubble");
        // Its own margins stay: only its place and size are fixed.
        Object.assign(copy.style, {
          position: "absolute",
          left: `${bubble.box.x}px`,
          top: `${bubble.box.y}px`,
          width: `${bubble.box.w}px`,
          height: `${bubble.box.h}px`,
        });
        fx.append(copy);
        const dot = to.dots[index];
        const a = middle(bubble.box);
        const b = dot ? middle(dot) : { x: a.x, y: a.y - 6 };
        run(
          copy,
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${dot ? 0.12 : 0.6})`,
              opacity: 0,
            },
          ],
          {
            duration: dot ? durations.base : durations.instant,
            easing: easings.standard,
            fill: "both",
            delay: dot ? index * (durations.stagger / 2) : 0,
          },
        ).onfinish = () => copy.remove();
      });

    if (from.bubbles.length === 0 && to.bubbles.length > 0)
      to.bubbles.forEach((bubble, index) => {
        const chosen = bubble.id === node.dataset.chosen;
        const dot = from.dots[index];
        const a = middle(bubble.box);
        // Out of the dot that counted it; the chosen one, out of the bar it had become.
        const scale = dot ? 0.14 : chosen ? 1.2 : 0.4;
        // It grows about its middle: as wide as it starts, its left edge lines up with the bar's.
        const start =
          dot ??
          (chosen && from.light
            ? { ...from.light, w: bubble.box.w * scale }
            : to.light
              ? { ...to.light, x: to.light.x + INSET.x, w: bubble.box.w * scale }
              : bubble.box);
        const b = middle(start);
        const x = b.x - a.x - (dot || (chosen && from.light) ? dx : 0);
        const y = b.y - a.y - (dot || (chosen && from.light) ? dy : 0);
        run(
          bubble.node,
          [
            {
              transform: `translate(${x}px, ${y}px) scale(${scale})`,
              opacity: chosen ? 1 : 0,
            },
            { opacity: 1, offset: 0.25 },
            { transform: "none", opacity: 1 },
          ],
          { ...bouncy, delay: index * durations.stagger },
        );
      });
  }
  // The last meal eaten: the light goes out where it was.
  if (before.light && !next.light && fx) {
    const ghost = document.createElement("span");
    ghost.className = before.light.look;
    const { x, y, w, h } = before.light.box;
    Object.assign(ghost.style, {
      inset: "auto",
      left: `${x}px`,
      top: `${y}px`,
      width: `${w}px`,
      height: `${h}px`,
    });
    fx.append(ghost);
    run(ghost, [{ opacity: 1 }, { opacity: 0 }], { ...quick, fill: "both" }).onfinish = () =>
      ghost.remove();
  }
  return all;
}

/** Where an option's text sits inside its bubble, in pixels, and its size. */
export const INSET = { x: 18, y: 11 } as const;
const TEXT = 15;

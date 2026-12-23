"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { durations, easings, reducedMotion, springEasing, springs } from "@/lib/motion";

/**
 * How the Meals card moves from one state of the day to the next. Everything goes from where it
 * was to where it is: the option chosen grows until it is the bar, carrying its text; the ones
 * not chosen fade; options come out of the dots that counted them; and the meals around make
 * room. Each change is told apart by looking (which options were there, which is chosen now), so
 * a choice made by voice or on another device moves the same way as a tap.
 *
 * The markup says what is what: `data-slot` on each meal (with `data-chosen`, the id of its
 * chosen option), and inside it `data-part` = `fill`, `label` or `title`, `data-dot` and
 * `data-bubble`; `data-late` = `bar` or `options` on what waits for the rest. An empty element with `data-fx` takes the copies of what leaves.
 */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MealShot {
  box: Box;
  fill: Box | null;
  label: Box | null;
  title: { box: Box; text: string; size: number; color: string } | null;
  dots: Box[];
  bubbles: { id: string; box: Box; node: HTMLElement }[];
}

interface Shot {
  width: number;
  /** Where what follows the meals starts (the days ahead), if anything does. */
  after: number | null;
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
      fill: boxOf(node.querySelector("[data-part=fill]")),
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
  return { width: origin.width, after: after && after.y, meals };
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

    // The bar's tick and arrow come once the bar has grown under them; the options' own buttons,
    // once the meals below have moved out of their way.
    if (grown)
      for (const late of node.querySelectorAll("[data-late=bar]"))
        run(late, [{ opacity: 0 }, { opacity: 1 }], { ...quick, delay: durations.quick });
    if (from.bubbles.length === 0 && to.bubbles.length > 0)
      for (const late of node.querySelectorAll("[data-late=options]"))
        run(late, [{ opacity: 0 }, { opacity: 1 }], { ...quick, delay: durations.base });

    const fill = part("fill");
    const fillFrom = grown?.box ?? from.fill;
    if (fill && fillFrom && to.fill) {
      const d = shift(fillFrom, to.fill);
      if (
        !near(d.x, 0) ||
        !near(d.y, 0) ||
        !near(fillFrom.w, to.fill.w) ||
        !near(fillFrom.h, to.fill.h)
      )
        run(
          fill,
          [
            {
              left: `${d.x}px`,
              top: `${d.y}px`,
              width: `${fillFrom.w}px`,
              height: `${fillFrom.h}px`,
              ...(grown ? { opacity: 1 } : {}),
            },
            { left: "0px", top: "0px", width: `${to.fill.w}px`, height: `${to.fill.h}px` },
          ],
          grown ? bouncy : smooth,
        );
    }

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
          (chosen && from.fill
            ? { ...from.fill, w: bubble.box.w * scale }
            : to.fill
              ? { ...to.fill, x: to.fill.x + INSET.x, w: bubble.box.w * scale }
              : bubble.box);
        const b = middle(start);
        const x = b.x - a.x - (dot || (chosen && from.fill) ? dx : 0);
        const y = b.y - a.y - (dot || (chosen && from.fill) ? dy : 0);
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
  return all;
}

/** Where an option's text sits inside its bubble, in pixels, and its size. */
export const INSET = { x: 18, y: 11 } as const;
const TEXT = 15;

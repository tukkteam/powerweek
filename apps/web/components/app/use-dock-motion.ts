"use client";

import { useLayoutEffect, useRef } from "react";
import { springEasing, springs, useReducedMotion } from "@/lib/motion";

/**
 * The bottom edge and the controls stay under the finger. Lay out the new text once,
 * then move the top cap and stretch only the straight sides. A new line mid-spring
 * starts at the current painted edge, not the last target height.
 */
export function useDockMotion() {
  const form = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLSpanElement>(null);
  const sides = useRef<HTMLSpanElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const box = form.current;
    const cap = top.current;
    const middle = sides.current;
    const shade = shadow.current;
    if (!box || !cap || !middle || !shade || reduced) return;
    let height = box.offsetHeight;
    let running: Animation[] = [];
    const observer = new ResizeObserver(() => {
      const next = box.offsetHeight;
      if (!next || next === height) return;
      const offset = cap.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const delta = next - height + offset;
      height = next;
      running.forEach((animation) => animation.cancel());
      running = [];
      if (box.closest("[data-follow-viewport]")) return;
      const move = (element: HTMLElement, from: string) => {
        running.push(
          element.animate([{ transform: from }, { transform: "none" }], {
            duration: springs.smooth.duration,
            easing: springEasing("smooth"),
          }),
        );
      };
      move(cap, `translateY(${delta}px)`);
      move(middle, `scaleY(${1 - delta / middle.offsetHeight})`);
      move(shade, `scaleY(${1 - delta / next})`);
      // Reveal wrapped lines through the text column. Never scale the glyphs or caret.
      if (copy.current && delta > 0) move(copy.current, `translateY(${delta}px)`);
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      running.forEach((animation) => animation.cancel());
    };
  }, [reduced]);

  return { form, top, sides, shadow, copy };
}

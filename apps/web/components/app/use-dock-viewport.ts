"use client";

import { useLayoutEffect, useRef } from "react";

/** Follow the visible screen even when the keyboard pans it instead of resizing the page. */
export function useDockViewport() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const footer = ref.current;
    if (!footer) return;
    const viewport = window.visualViewport;
    let frame = 0;
    let height = 0;

    function measure() {
      if (!footer) return;
      const field = footer.querySelector<HTMLElement>("[data-dock-scroll]");
      if (!field) return;
      const line = parseFloat(getComputedStyle(field).lineHeight);
      // Leave the header accessible in portrait and a strip of the page in landscape.
      const reserve = Math.max(12, Math.min(height - 280, Math.max(76, height * 0.15)));
      // Includes the safe area, controls, notices and any validation message.
      const other = footer.offsetHeight - field.offsetHeight;
      const lines = Math.max(1, Math.floor((height - reserve - other) / line));
      footer.style.setProperty("--dock-text-height", `${lines * line}px`);
    }

    const align = () => {
      // Zoom is user controlled. Don't chase a pinch across the page.
      const view = viewport?.scale === 1 ? viewport : null;
      const next = view?.height ?? window.innerHeight;
      const inset = Math.max(0, window.innerHeight - next - (view?.offsetTop ?? 0));
      footer.style.bottom = inset ? `${inset}px` : "";
      if (next === height) return;
      height = next;
      // The OS already animates the keyboard. Do not start a second spring every frame.
      footer.dataset.followViewport = "";
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => delete footer.dataset.followViewport);
      });
      measure();
    };

    align();
    // A changed line limit can itself resize the footer. Measure outside the observer cycle.
    let layout = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(layout);
      layout = requestAnimationFrame(measure);
    });
    observer.observe(footer);
    viewport?.addEventListener("resize", align);
    viewport?.addEventListener("scroll", align);
    window.addEventListener("resize", align);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(layout);
      observer.disconnect();
      viewport?.removeEventListener("resize", align);
      viewport?.removeEventListener("scroll", align);
      window.removeEventListener("resize", align);
    };
  }, []);
  return ref;
}

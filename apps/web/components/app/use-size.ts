"use client";

import { useLayoutEffect, useState } from "react";

/**
 * The size of an element's content box, in pixels, kept up to date as it changes: pass the first
 * value as the element's `ref`. Zero until it has been measured, and again while it is not there. For a card that
 * decides what to show by the room it has, not by its cells.
 */
export function useSize<T extends HTMLElement>(): [
  (node: T | null) => void,
  { width: number; height: number },
] {
  const [node, setNode] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => {
      const width = Math.floor(node.clientWidth);
      const height = Math.floor(node.clientHeight);
      setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, size];
}

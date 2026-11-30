"use client";

import { Component, createRef, type ReactNode } from "react";
import { durations, easings, reducedMotion, springEasing, springs } from "@/lib/motion";

interface SwapSlideProps {
  /** Where this content stands among its siblings, left to right: the day, the screen. */
  at: number;
  /**
   * How it travels. "box": by its own width, inside the page, for a part of a screen. "screen":
   * by the window's width, over the page, for a whole screen.
   */
  reach?: "box" | "screen";
  /** Asked when `at` changes: whether this change slides. Always, by default. */
  when?: () => boolean;
  className?: string;
  children: ReactNode;
}

/** The content as it was just before it changed, and where it was on its way to. */
interface Leaving {
  copy: HTMLElement;
  rect: DOMRect;
  x: number;
  opacity: number;
}

interface Ghost {
  at: number;
  copy: HTMLElement;
}

/** The room between what leaves and what comes in, as between two cards. */
const GAP = 16;

/** At most this many copies at once, however fast someone flicks through the days. */
const GHOSTS = 2;

/**
 * Content that changes in place and slides the way it changed: to something later, it comes in
 * from the right as the old one leaves to the left; to something earlier, the other way round.
 *
 * The real content is never remounted, held back or frozen: it is the new one, live, from the
 * first frame, and what leaves is an inert copy of it. So a tap halfway through is answered at
 * once (React's `<ViewTransition>` waits for the animation to end), and it continues from where
 * things are: going back turns the copy that was leaving round.
 *
 * A class because only `getSnapshotBeforeUpdate` sees the old content with the change decided.
 */
export class SwapSlide extends Component<SwapSlideProps> {
  private box = createRef<HTMLDivElement>();
  private layer = createRef<HTMLDivElement>();
  private ghosts: Ghost[] = [];
  /** The content's own slide. Kept, as asking the browser for it recalculates the page's styles. */
  private coming: Animation[] = [];

  getSnapshotBeforeUpdate(previous: SwapSlideProps): Leaving | null {
    const box = this.box.current;
    if (!box || previous.at === this.props.at) return null;
    if (this.props.when && !this.props.when()) return null;
    // Hidden with its whole screen (the day was chosen from the week board): nothing to see.
    if (box.offsetWidth === 0) return null;
    return { copy: copyOf(box), rect: box.getBoundingClientRect(), ...placeOf(box) };
  }

  componentDidUpdate(previous: SwapSlideProps, _: unknown, leaving: Leaving | null) {
    if (leaving) this.swap(previous.at, leaving);
  }

  componentWillUnmount() {
    for (const ghost of this.ghosts) ghost.copy.remove();
    this.ghosts = [];
  }

  private swap(from: number, { copy, rect, x, opacity }: Leaving) {
    const box = this.box.current;
    const layer = this.layer.current;
    if (!box || !layer) return;

    const screen = this.props.reach === "screen";
    const still = reducedMotion();
    const side = this.props.at > from ? 1 : -1;
    const distance = still ? 0 : side * (screen ? window.innerWidth : rect.width + GAP);
    const travel = { duration: springs.smooth.duration, easing: springEasing("smooth") };
    // What comes in is there to see almost at once; what leaves fades along its whole way.
    const fade = {
      duration: still ? durations.instant : durations.quick,
      easing: easings.standard,
    };

    // Going back to something still on its way out: it turns round where it is.
    const returning = this.ghosts.find((ghost) => ghost.at === this.props.at);
    const start = returning ? placeOf(returning.copy) : { x: distance, opacity: 0 };
    if (returning) this.drop(returning);
    while (this.ghosts.length >= GHOSTS) this.drop(this.ghosts[0]!);

    const ghost: Ghost = { at: from, copy };
    this.ghosts.push(ghost);
    copy.style.position = "absolute";
    copy.style.width = `${rect.width}px`;
    copy.style.left = screen ? `${rect.left - x}px` : "0";
    copy.style.top = screen ? `${rect.top}px` : "0";
    layer.append(copy);
    if (still) copy.style.translate = `${x}px 0px`;
    else copy.animate([move(x), move(-distance)], { ...travel, fill: "forwards" });
    // A whole screen doesn't fade, like the ones the links slide (pw-forward, pw-back).
    const exit = copy.animate([{ opacity }, { opacity: screen && !still ? 1 : 0 }], {
      ...(still ? fade : travel),
      fill: "forwards",
    });
    exit.onfinish = () => this.drop(ghost);

    for (const animation of this.coming) animation.cancel();
    this.coming = [];
    if (!still) this.coming.push(box.animate([move(start.x), move(0)], travel));
    if (still || !screen)
      this.coming.push(box.animate([{ opacity: start.opacity }, { opacity: 1 }], fade));
  }

  private drop(ghost: Ghost) {
    ghost.copy.remove();
    this.ghosts = this.ghosts.filter((other) => other !== ghost);
  }

  render() {
    const { reach = "box", className = "", children } = this.props;
    return (
      <div className="relative">
        <div
          ref={this.layer}
          aria-hidden="true"
          inert
          // The copy may be taller than what replaced it: it must not make the page scroll.
          className={`pointer-events-none inset-0 ${
            reach === "screen" ? "fixed overflow-clip" : "absolute overflow-y-clip"
          }`}
        />
        <div ref={this.box} data-swap-slide={reach} className={className}>
          {children}
        </div>
      </div>
    );
  }
}

function move(x: number): Keyframe {
  return { translate: `${x}px 0px` };
}

/** Where an element is right now, mid-slide or at rest. */
function placeOf(element: HTMLElement): { x: number; opacity: number } {
  const style = getComputedStyle(element);
  return { x: Number.parseFloat(style.translate) || 0, opacity: Number(style.opacity) };
}

/**
 * A picture of an element: its markup, with nothing that could be found, focused, announced or
 * drawn twice. Screens Next.js keeps around hidden are left out, and its own entrances don't
 * replay (`pw-ghost`, app/globals.css). What is off screen only keeps its room: laying
 * out the copy of a full day is what costs.
 */
function copyOf(element: HTMLElement): HTMLElement {
  const copy = element.cloneNode(false) as HTMLElement;
  for (const child of element.children)
    if (getComputedStyle(child).display !== "none") copy.append(partOf(child));
  for (const dialog of copy.querySelectorAll("dialog, script")) dialog.remove();
  for (const node of [copy, ...copy.querySelectorAll("[id], [name], [data-swap-slide]")]) {
    node.removeAttribute("id");
    node.removeAttribute("name");
    node.removeAttribute("data-swap-slide");
  }
  copy.classList.add("pw-ghost");
  return copy;
}

/** A copy of the parts of an element that are on screen; the rest only keeps its room. */
function partOf(node: Node): Node {
  if (!(node instanceof HTMLElement) || node.childElementCount === 0) return node.cloneNode(true);
  const { top, bottom, width, height } = node.getBoundingClientRect();
  // No box of its own (`display: contents`): its children may well be on screen.
  const boxless = width === 0 && height === 0;
  const copy = node.cloneNode(false) as HTMLElement;
  if (boxless || (bottom > 0 && top < window.innerHeight)) {
    for (const child of node.childNodes) copy.append(partOf(child));
  } else {
    copy.style.minWidth = `${width}px`;
    copy.style.height = `${height}px`;
  }
  return copy;
}

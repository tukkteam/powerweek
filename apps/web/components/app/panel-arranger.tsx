"use client";

import {
  bottomOf,
  GRID_COLUMNS,
  resizeIn,
  rise,
  sameSize,
  withinRows,
  type Doc,
  type Place,
  type Size,
} from "@tukkteam/modules";
import type { DayKey, DayRelation } from "@tukkteam/modules/week";
import { ChevronDown, ChevronUp, GripVertical, Minus, MoveDiagonal2, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ModuleSlot } from "@/components/app/module-slot";
import { useLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import {
  boxOf,
  cellAt,
  edgeScroll,
  lowestRow,
  moveOnGrid,
  pressKey,
  pushedBy,
  resizeStep,
  samePlaces,
  pixelsOf,
  rubberBand,
  sizeForPull,
  sizeStepOf,
  stepOnGrid,
  type Held,
  type Moved,
} from "@/lib/arrange";
import { buzz } from "@/lib/haptics";
import { PANEL_GRID, placeStyle } from "@/lib/panel-grid";
import { durations, reducedMotion, springEasing, springs, trembleAngle } from "@/lib/motion";
import { kernel } from "@/modules";
import type { Shown } from "@/modules/board";
import { ModuleIcon, toneStyle } from "@/modules/look";

/** How far a mouse or a handle moves before it counts as a drag rather than a click. */
const DRAG_SLOP = 6;
/** How long a finger rests on a card before it lifts; moving sooner scrolls the page. */
const LONG_PRESS = 400;
/** The Voice Dock covers the bottom of the window. */
const DOCK = 104;
/** How long a card counts as new, so its entrance runs once and not again when it moves. */
const ENTERING = 900;
/** Empty rows drawn under the last card, so a card can be dropped below everything. */
const SPARE_ROWS = 2;

/** A card being pulled bigger or smaller by its corner. */
interface Pull {
  id: string;
  pointerId: number;
  /** The screen when the pull started: every size makes room from it again. */
  origin: Place[];
  /** Where on the handle the pointer took hold, from the card's bottom right corner. */
  offsetX: number;
  offsetY: number;
  /** The card's top left corner when the pull started, in page coordinates. */
  left: number;
  top: number;
  /** The frame being pulled, in pixels: it follows the pointer, snapping is the grid's. */
  frame: { w: number; h: number };
  /** The frame when the pull started: which way it goes, mostly down or mostly sideways. */
  start: { w: number; h: number };
  size: Size;
  /** The card itself, inside its place in the grid: the part that stretches. */
  shell: HTMLElement;
  move: (event: PointerEvent) => void;
  end: (event: PointerEvent) => void;
}

interface Drag {
  id: string;
  pointerId: number;
  /** A finger on the card itself: it must rest before lifting, so the page can still scroll. */
  waits: boolean;
  timer: number | null;
  active: boolean;
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** The screen when the card was picked up: every move makes room from it again. */
  origin: Place[];
  /** The cell the card's top left corner is over. */
  cell: { x: number; y: number };
  move: (event: PointerEvent) => void;
  end: (event: PointerEvent) => void;
}

/**
 * The Today panel in edit mode: the real cards, at their real size, on the same grid as always,
 * so what you arrange is what you get. The grid's cells show faintly, and only here. The cards'
 * content stops responding; drag a card (press and hold on a touch screen, or grab its handle at
 * once) to any cell: an outline shows where it lands, and whatever is in the way moves down to
 * make room. Take a card off with its minus (what was under it rises), or bring one on from the list
 * below. A handle also works from the keyboard, one cell per arrow. Nothing is saved until
 * "Done", which sends one operation: one line in the receipt and one undo.
 */
export function PanelArranger({
  doc,
  day,
  relation,
  now,
  busy = false,
  adding = false,
  onDone,
}: {
  doc: Doc;
  day: DayKey;
  relation: DayRelation;
  now: number | null;
  /** A request that may change the screen is on its way: "Done" waits for it. */
  busy?: boolean;
  /** Opened to add a module: the list of modules to bring on gets the focus. */
  adding?: boolean;
  /** The screen the person left, or null when they changed nothing or cancelled. */
  onDone: (places: Place[] | null) => void;
}) {
  const { lang, dict } = useLocale();
  const t = dict.modules;
  const keysId = useId();
  const resizeKeysId = useId();
  // The modules this build knows. Any other stays where it is: "Done" never touches it.
  const initial = useMemo(
    () => doc.layout.filter((place) => kernel.get(place.module)).map((place) => ({ ...place })),
    [doc],
  );
  const [places, setPlaces] = useState<Place[]>(initial);
  const [held, setHeld] = useState<Held | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // The card being dragged and the screen it was picked up from.
  const [lifting, setLifting] = useState<{ id: string; origin: Place[] } | null>(null);
  const [said, setSaid] = useState("");
  // Cards whose entrance is still playing. The browser restarts an element's CSS animations
  // when React moves it in the list, so the entrance classes come off once it has played.
  const [entering, setEntering] = useState<ReadonlySet<string>>(
    () => new Set(initial.map((place) => place.module)),
  );

  const placesRef = useRef(places);
  const heldRef = useRef(held);
  const drag = useRef<Drag | null>(null);
  const pull = useRef<Pull | null>(null);
  /** A card let go that glides into its place once the grid has settled. */
  const settleNext = useRef<{ shell: HTMLElement; from: DOMRect } | null>(null);
  const [pulling, setPulling] = useState<string | null>(null);
  const scrolling = useRef<number | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const moreList = useRef<HTMLUListElement>(null);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const before = useRef(new Map<string, DOMRect>());
  /** What gets the focus after the next change: a module's handle or step button, or Done. */
  const shakers = useRef<ResizeObserver | null>(null);
  const focusNext = useRef<{ id: string; step?: -1 | 1; resize?: boolean } | "done" | null>(null);

  // Every module this build knows, with its data, even those off screen: one added while
  // arranging shows its real card at once, with what it kept from before.
  const info = useMemo(() => {
    const broken = kernel.unreadable(doc);
    return new Map(
      kernel.modules.map((module) => {
        const entry: Shown = {
          module,
          state: kernel.state(doc, module),
          t: kernel.messages(module, lang),
          readable: !broken.has(module.id),
        };
        return [module.id, entry] as const;
      }),
    );
  }, [doc, lang]);
  const available = kernel.modules.filter((module) => !boxOf(places, module.id));
  const nameOf = (id: string) => info.get(id)?.t.name ?? id;
  // In reading order: the order a screen reader and the keyboard go through the cards.
  const order = useMemo(
    () => [...places].sort((a, b) => a.y - b.y || a.x - b.x).map((place) => place.module),
    [places],
  );
  // A card in hand can go as low as the first row under the others, so the rows it may need are
  // there from the moment it is lifted: the page never grows under it while it moves.
  const inHand = lifting ?? (held ? { id: held.id, origin: held.origin } : null);
  const rows = inHand
    ? Math.max(
        bottomOf(places),
        bottomOf(inHand.origin) + Math.max(SPARE_ROWS, boxOf(inHand.origin, inHand.id)?.h ?? 0),
      )
    : bottomOf(places) + SPARE_ROWS;

  const announce = (event: Moved) => {
    const name = nameOf(event.id);
    const cell = t.cell(event.column, event.row);
    setSaid(
      event.kind === "moved"
        ? t.announce.moved(name, cell, event.pushed.map(nameOf).join(", "))
        : t.announce[event.kind](name, cell),
    );
  };

  const keepHeld = (next: Held | null) => {
    heldRef.current = next;
    setHeld(next);
  };

  /** A new screen, with every card's place noted first so the others can glide to theirs. */
  const change = useCallback((next: Place[]) => {
    before.current = new Map(
      [...tiles.current].map(([id, node]) => [id, node.getBoundingClientRect()]),
    );
    placesRef.current = next;
    setPlaces(next);
  }, []);

  /** Where the grid is drawn and how big its cells are, read from the page. */
  const metrics = () => {
    const node = grid.current;
    if (!node) return null;
    const frame = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const gap = Number.parseFloat(style.columnGap) || 0;
    return {
      left: frame.left,
      top: frame.top,
      cell: (frame.width - gap * (GRID_COLUMNS - 1)) / GRID_COLUMNS,
      row: Number.parseFloat(style.gridAutoRows) || 88,
      gap: Number.parseFloat(style.rowGap) || gap,
    };
  };

  /** Keep the dragged card under the pointer, whatever place the grid gives it. */
  const follow = useCallback(() => {
    const current = drag.current;
    const node = current?.active ? tiles.current.get(current.id) : null;
    const frame = grid.current?.getBoundingClientRect();
    if (!current || !node || !frame) return;
    const x = current.x - current.grabX - (frame.left + node.offsetLeft);
    const y = current.y - current.grabY - (frame.top + node.offsetTop);
    // Only the position here, every move, so the card stays exactly under the pointer. The lift
    // (a little larger, a deeper shadow) is a spring on the card inside.
    node.style.transform = `translate(${x}px, ${y}px)`;
  }, []);

  /** Make room in the cell the card is over, starting again from where everything was. */
  const hover = () => {
    const current = drag.current;
    const grid = metrics();
    const box = current ? boxOf(current.origin, current.id) : undefined;
    if (!current?.active || !grid || !box) return;
    const cell = cellAt(
      current.x - current.grabX,
      current.y - current.grabY,
      box,
      grid,
      lowestRow(current.origin, current.id),
    );
    if (cell.x === current.cell.x && cell.y === current.cell.y) return;
    current.cell = cell;
    const next = moveOnGrid(current.origin, current.id, cell.x, cell.y);
    change(next);
    announce({
      kind: "moved",
      id: current.id,
      column: cell.x + 1,
      row: cell.y + 1,
      pushed: pushedBy(current.origin, next, current.id),
    });
  };

  /** Near the top or bottom edge the page scrolls under the card, so any place is reachable. */
  const scrollAtEdges = () => {
    const current = drag.current;
    if (!current?.active) {
      scrolling.current = null;
      return;
    }
    // Where the toolbar's bottom edge is once it sticks, not where it is now: before that it is
    // down the page, and the zone under it would be the middle of the window.
    const bar = toolbar.current;
    const free = {
      top: bar ? (Number.parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight : 0,
      bottom: window.innerHeight - DOCK,
    };
    const by = edgeScroll(current.y, current.startY, free, window.innerHeight);
    if (by !== 0) {
      const from = window.scrollY;
      // As far as the page itself goes. A card dragged past its end makes the page scroll
      // further, and following it there would never stop.
      const end = Math.max(from, document.body.offsetHeight - window.innerHeight);
      window.scrollTo(0, Math.min(from + by, end));
      if (window.scrollY !== from) {
        follow();
        hover();
      }
    }
    scrolling.current = requestAnimationFrame(scrollAtEdges);
  };

  const placeOf = (id: string) => {
    const box = boxOf(placesRef.current, id);
    return { id, column: (box?.x ?? 0) + 1, row: (box?.y ?? 0) + 1, pushed: [] };
  };

  const lift = () => {
    const current = drag.current;
    if (!current || current.active) return;
    current.active = true;
    current.timer = null;
    if (current.waits) buzz("hold");
    setDragging(current.id);
    setLifting({ id: current.id, origin: current.origin });
    announce({ kind: "picked", ...placeOf(current.id) });
    follow();
    scrolling.current ??= requestAnimationFrame(scrollAtEdges);
  };

  const stopDrag = (put: "here" | "back") => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    if (current.timer !== null) window.clearTimeout(current.timer);
    window.removeEventListener("pointermove", current.move);
    window.removeEventListener("pointerup", current.end);
    window.removeEventListener("pointercancel", current.end);
    if (scrolling.current !== null) cancelAnimationFrame(scrolling.current);
    scrolling.current = null;
    if (!current.active) return;
    const node = tiles.current.get(current.id);
    if (node) {
      // Settle into the place instead of snapping to it.
      const from = node.style.transform;
      node.style.transform = "";
      if (!reducedMotion())
        node.animate([{ transform: from }, { transform: "none" }], {
          duration: springs.bouncy.duration,
          easing: springEasing("bouncy"),
        });
    }
    if (put === "back") change(current.origin);
    setDragging(null);
    setLifting(null);
    announce({ kind: put === "back" ? "cancelled" : "dropped", ...placeOf(current.id) });
  };

  const startDrag =
    (id: string, from: "card" | "handle") => (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || drag.current || pull.current) return;
      const node = tiles.current.get(id);
      if (!node) return;
      if (heldRef.current) keepHeld(null);
      const rect = node.getBoundingClientRect();
      const waits = from === "card" && event.pointerType !== "mouse";
      const box = boxOf(placesRef.current, id);
      if (!box) return;
      const current: Drag = {
        id,
        pointerId: event.pointerId,
        waits,
        timer: null,
        active: false,
        grabX: event.clientX - rect.left,
        grabY: event.clientY - rect.top,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        origin: [...placesRef.current],
        cell: { x: box.x, y: box.y },
        move: (move) => {
          if (move.pointerId !== current.pointerId) return;
          current.x = move.clientX;
          current.y = move.clientY;
          if (!current.active) {
            const far = Math.hypot(current.x - current.startX, current.y - current.startY);
            if (far < DRAG_SLOP) return;
            // A finger that moves before the card lifts is scrolling the page: let it.
            if (current.waits) return stopDrag("here");
            lift();
          }
          follow();
          hover();
        },
        end: (end) => {
          if (end.pointerId === current.pointerId)
            stopDrag(end.type === "pointercancel" ? "back" : "here");
        },
      };
      drag.current = current;
      if (waits) current.timer = window.setTimeout(lift, LONG_PRESS);
      window.addEventListener("pointermove", current.move);
      window.addEventListener("pointerup", current.end);
      window.addEventListener("pointercancel", current.end);
    };

  // Once a card is lifted by a finger, the finger moves the card, not the page. The listener
  // must exist before the touch starts and must not be passive, or the browser scrolls anyway.
  const leave = useEffectEvent(() => stopDrag("back"));
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (drag.current?.active) event.preventDefault();
    };
    window.addEventListener("touchmove", hold, { passive: false });
    return () => {
      window.removeEventListener("touchmove", hold);
      leave();
    };
  }, []);

  /** The pulled card over its place, at the frame being pulled, from where the pull began. */
  const placeShell = (current: Pull) => {
    const place = current.shell.parentElement;
    if (!place) return;
    const at = place.getBoundingClientRect();
    const style = current.shell.style;
    style.position = "absolute";
    style.left = `${current.left - (at.left + window.scrollX)}px`;
    style.top = `${current.top - (at.top + window.scrollY)}px`;
    style.width = `${current.frame.w}px`;
    style.height = `${current.frame.h}px`;
  };

  /** A card let go glides from the frame it was pulled to into its place in the grid. */
  const settle = (shell: HTMLElement, from: DOMRect) => {
    const clear = () => {
      for (const key of ["position", "left", "top", "width", "height"] as const)
        shell.style[key] = "";
    };
    clear();
    const place = shell.parentElement;
    if (!place || reducedMotion()) return;
    const to = place.getBoundingClientRect();
    shell.style.position = "absolute";
    const glide = shell.animate(
      [
        {
          left: `${from.left - to.left}px`,
          top: `${from.top - to.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
        },
        { left: "0px", top: "0px", width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: springs.bouncy.duration, easing: springEasing("bouncy") },
    );
    glide.onfinish = glide.oncancel = clear;
  };

  // After the screen changes, every other card glides from where it was to its new place, and
  // the focus stays on (or moves to) the handle that should have it.
  useLayoutEffect(() => {
    follow();
    const still = reducedMotion();
    for (const [id, node] of tiles.current) {
      const from = before.current.get(id);
      if (!from || id === drag.current?.id || id === pull.current?.id) continue;
      for (const animation of node.getAnimations()) animation.cancel();
      const to = node.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (still || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) continue;
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: springs.bouncy.duration,
        easing: springEasing("bouncy"),
      });
    }
    before.current = new Map();

    // React may move a card's node to reorder the list, and a moved node loses the focus.
    const target = focusNext.current ?? (heldRef.current ? { id: heldRef.current.id } : null);
    focusNext.current = null;
    if (target === "done") doneButton.current?.focus();
    else if (target) {
      const stepper = target.step
        ? tiles.current
            .get(target.id)
            ?.querySelector<HTMLButtonElement>(`[data-step="${target.step}"]:not(:disabled)`)
        : null;
      const corner = target.resize
        ? tiles.current.get(target.id)?.querySelector<HTMLButtonElement>("[data-resize]")
        : null;
      const control = corner ?? stepper ?? handles.current.get(target.id);
      if (control && document.activeElement !== control) {
        control.focus({ preventScroll: true });
        control.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
      }
    }
    if (pull.current) placeShell(pull.current);
    const settling = settleNext.current;
    settleNext.current = null;
    if (settling) settle(settling.shell, settling.from);
  }, [places, follow]);

  useEffect(() => {
    if (entering.size === 0) return;
    const played = window.setTimeout(() => setEntering(new Set()), ENTERING);
    return () => window.clearTimeout(played);
  }, [entering]);

  // Every card trembles so its edges move the same distance, whatever its width. The observer
  // is made on first use: cards attach (ref callbacks) before effects run.
  const shaker = () =>
    (shakers.current ??= new ResizeObserver((entries) => {
      for (const entry of entries) {
        const node = entry.target as HTMLElement;
        node.style.setProperty("--pw-tremble", `${trembleAngle(node.offsetWidth).toFixed(3)}deg`);
      }
    }));
  useEffect(
    () => () => {
      shakers.current?.disconnect();
      shakers.current = null;
    },
    [],
  );

  // Entering: the focus goes where the person meant to go.
  useEffect(() => {
    if (adding) {
      moreList.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      moreList.current?.querySelector("button")?.focus({ preventScroll: true });
    } else doneButton.current?.focus({ preventScroll: true });
  }, [adding]);

  const sizeText = (size: Size) => t.size(size.w, size.h);
  const announceSize = (
    id: string,
    size: Size,
    before: readonly Place[],
    after: readonly Place[],
  ) =>
    setSaid(
      t.announce.resized(
        nameOf(id),
        sizeText(size),
        pushedBy(before, after, id).map(nameOf).join(", "),
      ),
    );

  /** One size wider, narrower, taller or shorter, from the keyboard. */
  const resizeBy = (id: string, key: string, from: "corner" | "handle"): boolean => {
    const step = sizeStepOf(key);
    if (!step) return false;
    letGo();
    const list = placesRef.current;
    const result = resizeStep(list, id, kernel.sizesOf(id), step);
    if (!result || !withinRows(result.places)) {
      const box = boxOf(list, id);
      if (box) setSaid(t.announce.sizeLimit(nameOf(id), sizeText(box)));
      return true;
    }
    // The focus stays on the control the key was pressed on.
    focusNext.current = from === "corner" ? { id, resize: true } : { id };
    change(result.places);
    announceSize(id, result.size, list, result.places);
    return true;
  };

  const onResizeKey = (id: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (drag.current || pull.current) return;
    if (!resizeBy(id, event.key, "corner")) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const stopPull = (put: "here" | "back") => {
    const current = pull.current;
    if (!current) return;
    pull.current = null;
    window.removeEventListener("pointermove", current.move);
    window.removeEventListener("pointerup", current.end);
    window.removeEventListener("pointercancel", current.end);
    document.documentElement.style.removeProperty("cursor");
    setPulling(null);
    const from = current.shell.getBoundingClientRect();
    if (put === "back" && !samePlaces(placesRef.current, current.origin)) {
      // Back to where it was: it glides there once the grid has put everything back.
      settleNext.current = { shell: current.shell, from };
      change(current.origin);
    } else settle(current.shell, from);
    if (put === "back") {
      const box = boxOf(current.origin, current.id);
      if (box) announceSize(current.id, box, current.origin, current.origin);
    }
  };

  /**
   * Pull a card bigger or smaller by its corner. The card follows the pointer from the first
   * pixel, giving way past its smallest and largest size; the grid snaps to the size whose frame
   * is closest (a short buzz each time), and the card settles into it when let go.
   */
  const startPull = (id: string) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || drag.current || pull.current) return;
    const node = tiles.current.get(id);
    const shell = node?.firstElementChild;
    const box = boxOf(placesRef.current, id);
    const grid = metrics();
    if (!node || !(shell instanceof HTMLElement) || !box || !grid) return;
    event.preventDefault();
    letGo();
    const rect = node.getBoundingClientRect();
    const allowed = kernel.sizesOf(id);
    const frames = allowed.map((size) => pixelsOf(size, grid));
    const smallest = {
      w: Math.min(...frames.map((f) => f.w)),
      h: Math.min(...frames.map((f) => f.h)),
    };
    const largest = {
      w: Math.max(...frames.map((f) => f.w)),
      h: Math.max(...frames.map((f) => f.h)),
    };
    // As far right as the grid goes: a wider size grows to the left once the edge is reached.
    const room = grid.left + GRID_COLUMNS * grid.cell + (GRID_COLUMNS - 1) * grid.gap - rect.left;
    const current: Pull = {
      id,
      pointerId: event.pointerId,
      origin: [...placesRef.current],
      offsetX: event.clientX - rect.right,
      offsetY: event.clientY - rect.bottom,
      left: rect.left + window.scrollX,
      top: rect.top + window.scrollY,
      frame: { w: rect.width, h: rect.height },
      start: { w: rect.width, h: rect.height },
      size: { w: box.w, h: box.h },
      shell,
      move: (move) => {
        if (move.pointerId !== current.pointerId) return;
        const metricsNow = metrics();
        if (!metricsNow) return;
        // The corner, in page coordinates, so a page that scrolls under the pull is followed.
        const w = move.clientX + window.scrollX - current.offsetX - current.left;
        const h = move.clientY + window.scrollY - current.offsetY - current.top;
        current.frame = {
          w: rubberBand(w, smallest.w, Math.min(largest.w, room)),
          h: rubberBand(h, smallest.h, largest.h),
        };
        placeShell(current);
        const size = sizeForPull(
          current.frame,
          current.size,
          allowed,
          metricsNow,
          room,
          current.start,
          { w, h },
        );
        if (sameSize(size, current.size)) return;
        const next = resizeIn(current.origin, id, size);
        if (!withinRows(next)) return;
        current.size = size;
        buzz("tick");
        change(next);
        announceSize(id, size, current.origin, next);
      },
      end: (end) => {
        if (end.pointerId === current.pointerId)
          stopPull(end.type === "pointercancel" ? "back" : "here");
      },
    };
    pull.current = current;
    setPulling(id);
    document.documentElement.style.setProperty("cursor", "nwse-resize");
    placeShell(current);
    window.addEventListener("pointermove", current.move);
    window.addEventListener("pointerup", current.end);
    window.addEventListener("pointercancel", current.end);
  };

  // A pull still going when the editor closes is put back.
  const dropPull = useEffectEvent(() => stopPull("back"));
  useEffect(() => () => dropPull(), []);

  const onHandleKey = (id: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (drag.current || pull.current) return;
    // Shift and an arrow resize the card, as the arrows do on its corner.
    if (event.shiftKey && resizeBy(id, event.key, "handle")) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const state = { places: placesRef.current, held: heldRef.current };
    if (event.key === "Tab" && heldRef.current?.id === id) {
      keepHeld(null);
      announce({ kind: "dropped", ...placeOf(id) });
      return;
    }
    const result = pressKey(state, id, event.key);
    if (!result) return;
    event.preventDefault();
    event.stopPropagation();
    if (!samePlaces(result.state.places, state.places)) change(result.state.places);
    keepHeld(result.state.held);
    if (result.event) announce(result.event);
  };

  // A held card is dropped where it is when the focus leaves its handle, but not when the
  // handle only lost it for a moment because the card moved in the page.
  const onHandleBlur = (id: string) => () => {
    requestAnimationFrame(() => {
      if (heldRef.current?.id !== id || document.activeElement === handles.current.get(id)) return;
      keepHeld(null);
      announce({ kind: "dropped", ...placeOf(id) });
    });
  };

  /** A card held from the keyboard is dropped where it is before another control changes the screen. */
  const letGo = () => {
    const current = heldRef.current;
    if (!current) return;
    keepHeld(null);
    announce({ kind: "dropped", ...placeOf(current.id) });
  };

  /** One row up or down, making room as a drag would. */
  const step = (id: string, by: -1 | 1) => {
    // One change at a time: a second finger cannot change the screen under a pull or a drag.
    if (pull.current || drag.current?.active) return;
    letGo();
    const list = placesRef.current;
    const next = stepOnGrid(list, id, by);
    const box = next && boxOf(next, id);
    if (!next || !box) return;
    focusNext.current = { id, step: by };
    change(next);
    announce({
      kind: "moved",
      id,
      column: box.x + 1,
      row: box.y + 1,
      pushed: pushedBy(list, next, id),
    });
  };

  /** Off the screen. What was under it rises into the room it leaves. */
  const remove = (id: string) => {
    if (pull.current || drag.current?.active) return;
    const index = order.indexOf(id);
    const next = rise(placesRef.current.filter((place) => place.module !== id));
    const rest = order.filter((other) => other !== id);
    if (heldRef.current) keepHeld(null);
    const neighbour = rest[index] ?? rest[index - 1];
    focusNext.current = neighbour ? { id: neighbour } : "done";
    change(next);
    setSaid(t.announce.removed(nameOf(id)));
  };

  /** On the screen, at its size, in the first row under everything. */
  const add = (id: string) => {
    if (pull.current || drag.current?.active) return;
    letGo();
    const box = { module: id, x: 0, y: bottomOf(placesRef.current), ...kernel.sizeOf(id) };
    setEntering((previous) => new Set(previous).add(id));
    focusNext.current = { id };
    change([...placesRef.current, box]);
    setSaid(t.announce.added(nameOf(id), t.cell(1, box.y + 1)));
  };

  const finish = () => {
    stopDrag("here");
    stopPull("here");
    onDone(samePlaces(placesRef.current, initial) ? null : placesRef.current);
  };

  // Escape puts a dragged card back; with nothing in hand, it leaves without saving. (A card
  // held from the keyboard takes its own Escape on its handle.)
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || heldRef.current) return;
    if (pull.current) stopPull("back");
    else if (drag.current?.active) stopDrag("back");
    else onDone(null);
  });
  useEffect(() => {
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, []);

  return (
    <section aria-label={t.title} className="flex flex-col gap-4">
      <div
        ref={toolbar}
        className="pw-rise sticky top-16 z-20 -mx-4 flex items-center justify-between gap-3 border-b border-line bg-bg/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6"
      >
        <h2 className="type-label min-w-0 text-ink-muted">{t.arranging}</h2>
        <div className="flex shrink-0 gap-1 sm:gap-2">
          <Button variant="ghost" onClick={() => onDone(null)}>
            {dict.common.cancel}
          </Button>
          <Button ref={doneButton} variant="primary" onClick={finish} disabled={busy}>
            {t.done}
          </Button>
        </div>
      </div>
      <p className="type-caption -mt-1 max-w-2xl text-ink-muted">{t.hint}</p>
      <p id={keysId} className="sr-only">
        {t.keysHint}
      </p>
      <p id={resizeKeysId} className="sr-only">
        {t.resizeKeys}
      </p>
      <p id="panel-arranger-status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {said}
      </p>

      {places.length > 0 ? (
        <div className="relative">
          {/* The grid's cells, faint, under the cards: only while arranging. It is as tall as the
              cards plus two empty rows, so a card can go below everything. */}
          <div aria-hidden="true" className={PANEL_GRID}>
            {Array.from({ length: rows * GRID_COLUMNS }, (_, cell) => (
              <div
                key={cell}
                className="pw-cell pw-fade"
                style={placeStyle({
                  x: cell % GRID_COLUMNS,
                  y: Math.floor(cell / GRID_COLUMNS),
                  w: 1,
                  h: 1,
                })}
              />
            ))}
            {(dragging ?? pulling) ? (
              // Where the card in hand lands when it is let go.
              <div
                data-landing
                style={{
                  ...placeStyle(boxOf(places, (dragging ?? pulling)!)!),
                  ...toneStyle(info.get((dragging ?? pulling)!)!.module.tone),
                }}
                className="z-[1] rounded-[14px] border-2 border-dashed border-tone bg-tone/10"
              />
            ) : null}
          </div>
          <ul
            ref={grid}
            aria-label={t.onScreen}
            className={`absolute inset-x-0 top-0 ${PANEL_GRID}`}
          >
            {order.map((id, index) => {
              const entry = info.get(id);
              const box = boxOf(places, id);
              if (!entry || !box) return null;
              const name = entry.t.name;
              const lifted = dragging === id || held?.id === id || pulling === id;
              const fresh = entering.has(id);
              // Staggered entrance, and each card trembles at its own pace, never in step.
              const pop = fresh
                ? { animationDelay: `${(index + 2) * durations.stagger}ms` }
                : undefined;
              return (
                <li
                  key={id}
                  ref={(node) => {
                    if (node) tiles.current.set(id, node);
                    else tiles.current.delete(id);
                  }}
                  style={{
                    ...toneStyle(entry.module.tone),
                    ...placeStyle(box),
                    zIndex: lifted ? 15 : 1,
                  }}
                  className="@container relative min-h-0 min-w-0"
                >
                  <div
                    className={`relative h-full rounded-[14px] ${
                      lifted
                        ? `shadow-float ${pulling === id ? "" : "motion-safe:scale-[1.03]"}`
                        : ""
                    }`}
                    style={{
                      transition:
                        "scale var(--spring-bouncy-duration) var(--spring-bouncy), box-shadow var(--duration-quick) var(--easing-standard)",
                    }}
                  >
                    {/* The card trembles; its controls hold still, so they are easy to hit. */}
                    <div
                      ref={(node) => {
                        if (!node) return;
                        const observer = shaker();
                        observer.observe(node);
                        return () => observer.unobserve(node);
                      }}
                      className={`h-full ${lifted ? "" : "pw-tremble"}`}
                      style={{
                        animationDuration: `${260 + ((index * 37) % 70)}ms`,
                        animationDelay: `${-((index * 113) % 300)}ms`,
                      }}
                    >
                      {/* The card as it is, but asleep: nothing inside can be pressed or focused. */}
                      <div inert className="h-full [&>*]:h-full">
                        <ModuleSlot
                          entry={entry}
                          day={day}
                          relation={relation}
                          now={now}
                          focus={null}
                          size={box}
                        />
                      </div>
                      <div
                        aria-hidden="true"
                        onPointerDown={startDrag(id, "card")}
                        onContextMenu={(event) => event.preventDefault()}
                        className={`absolute inset-0 touch-manipulation select-none [-webkit-touch-callout:none] ${
                          lifted ? "cursor-grabbing" : "cursor-grab"
                        }`}
                      >
                        {/* A dashed edge in the module's tone whose dashes march slowly round the
                          card; solid, and glowing, while the card is in hand. */}
                        <svg
                          data-lifted={lifted || undefined}
                          className={`pw-outline absolute inset-0 size-full overflow-visible ${
                            fresh ? "pw-fade" : ""
                          } ${lifted ? "text-tone" : "text-tone/60"}`}
                        >
                          <rect
                            width="100%"
                            height="100%"
                            rx="14"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          />
                        </svg>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(id)}
                      aria-label={t.removeOne(name)}
                      style={pop}
                      className={`${fresh ? "pw-pop" : ""} absolute -top-3 -left-3 flex size-11 items-center justify-center rounded-full border border-line-strong bg-surface-raised text-ink shadow-float hover:text-danger`}
                    >
                      <Minus size={18} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                    {/* The corner to pull, opposite the minus; only for a module of more than one size. */}
                    {kernel.sizesOf(id).length > 1 ? (
                      <button
                        type="button"
                        data-resize
                        aria-label={`${t.resize(name)}: ${t.size(box.w, box.h)}`}
                        aria-describedby={resizeKeysId}
                        onPointerDown={startPull(id)}
                        onKeyDown={onResizeKey(id)}
                        style={pop}
                        className={`${fresh ? "pw-pop" : ""} absolute -right-3 -bottom-3 z-[2] flex size-11 cursor-nwse-resize touch-none items-center justify-center rounded-full border shadow-float ${
                          pulling === id
                            ? "border-tone bg-tone text-bg"
                            : "border-line-strong bg-surface-raised text-tone hover:bg-tone/10"
                        }`}
                      >
                        <MoveDiagonal2 size={18} strokeWidth={2.25} aria-hidden="true" />
                      </button>
                    ) : null}
                    {/* In a narrow box the controls sit at the foot of the card, on the left, so its
                        name shows and its corner stays free. */}
                    <div
                      style={pop}
                      className={`${fresh ? "pw-pop" : ""} absolute top-2 right-2 @max-[14rem]:top-auto @max-[14rem]:right-auto @max-[14rem]:bottom-2 @max-[14rem]:left-1 flex items-center rounded-full border border-line-strong bg-surface-raised p-0.5 shadow-float`}
                    >
                      <StepButton
                        step={-1}
                        label={t.moveUp(name)}
                        disabled={stepOnGrid(places, id, -1) === null}
                        onClick={() => step(id, -1)}
                      >
                        <ChevronUp size={18} strokeWidth={2} aria-hidden="true" />
                      </StepButton>
                      <button
                        type="button"
                        ref={(node) => {
                          if (node) handles.current.set(id, node);
                          else handles.current.delete(id);
                        }}
                        aria-label={t.grab(name)}
                        aria-describedby={keysId}
                        aria-pressed={held?.id === id}
                        onKeyDown={onHandleKey(id)}
                        onBlur={onHandleBlur(id)}
                        onPointerDown={startDrag(id, "handle")}
                        className={`flex size-11 touch-none items-center justify-center rounded-full text-tone ${
                          lifted ? "cursor-grabbing bg-tone/15" : "cursor-grab hover:bg-tone/10"
                        }`}
                      >
                        <GripVertical size={20} strokeWidth={2} aria-hidden="true" />
                      </button>
                      <StepButton
                        step={1}
                        label={t.moveDown(name)}
                        disabled={stepOnGrid(places, id, 1) === null}
                        onClick={() => step(id, 1)}
                      >
                        <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
                      </StepButton>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="type-body rounded-[14px] border border-dashed border-line px-4 py-6 text-ink-muted">
          {t.noneOnScreen}
        </p>
      )}

      <div className="flex flex-col gap-3 pt-2">
        <h2 className="type-label text-ink-muted">{t.available}</h2>
        {available.length > 0 ? (
          <ul ref={moreList} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.map((module) => {
              const entry = info.get(module.id)!;
              return (
                <li key={module.id} style={toneStyle(module.tone)}>
                  <button
                    type="button"
                    onClick={() => add(module.id)}
                    aria-label={t.addOne(entry.t.name)}
                    className="group flex h-full w-full items-start gap-3 rounded-[14px] border-2 border-dashed border-line p-3.5 text-left transition-colors hover:border-tone/70 hover:bg-tone/[0.05]"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tone/15 text-tone">
                      <ModuleIcon name={module.icon} size={20} strokeWidth={1.75} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="type-heading">{entry.t.name}</span>
                      <span className="type-caption text-ink-muted">{entry.t.description}</span>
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
    </section>
  );
}

function StepButton({
  step,
  label,
  disabled,
  onClick,
  children,
}: {
  step: -1 | 1;
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-step={step}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

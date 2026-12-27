"use client";

import {
  bottomOf,
  GRID_COLUMNS,
  resizeIn,
  rise,
  sameSize,
  withinRows,
  type Place,
  type Size,
} from "@tukkteam/modules";
import type { DayKey, DayRelation } from "@tukkteam/modules/week";
import { Expand, GripVertical, Minus, MoveDiagonal2, Palette, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AddModule } from "@/components/app/add-module";
import { useApp } from "@/components/app/app-provider";
import { LookDialog } from "@/components/app/look-dialog";
import { ModuleSlot } from "@/components/app/module-slot";
import { useLocale } from "@/components/i18n/locale-provider";
import {
  boxOf,
  cellAt,
  edgeScroll,
  lowestRow,
  moveOnGrid,
  pixelsOf,
  pressKey,
  pushedBy,
  resizeStep,
  rubberBand,
  samePlaces,
  sizeForPull,
  sizeStepOf,
} from "@/lib/arrange";
import { buzz } from "@/lib/haptics";
import { reducedMotion, springEasing, springs } from "@/lib/motion";
import { PANEL_GRID, placeStyle } from "@/lib/panel-grid";
import { markHintSeen } from "@/lib/panel-hint";
import { kernel } from "@/modules";
import type { Shown } from "@/modules/board";
import { toneStyle } from "@/modules/look";

/** How far a mouse moves before it counts as a drag rather than a click. */
const DRAG_SLOP = 6;
/** The same when it goes down on something with a click of its own, which is easy to nudge. */
const CONTROL_SLOP = 10;
/** How long a finger rests on a card before it lifts; moving sooner scrolls the page. */
const LONG_PRESS = 400;
/** The same on a card already selected: it is about to be moved. */
const SELECTED_PRESS = 180;
/** Moved with the keyboard, a card is saved once the keys rest this long. */
const KEYS_REST = 1500;
/** The app's header covers the top of the window, and the Voice Dock the bottom. */
const HEADER = 64;
const DOCK = 104;
/** Rows for the outline of the next module, under the last card. */
const ADD_ROWS = 2;

/** What does something of its own when pressed: a click on it never selects the card. */
const CONTROL =
  "button, a, input, textarea, select, label, summary, [role=button], [role=checkbox], [role=radio], [role=slider]";
/** Where a press is never the card's: what is typed in, slid or in a window of its own. */
const NEVER = "dialog, input, textarea, select, [role=slider], [contenteditable=true]";

/** A screen the person is changing, not saved yet, and the one it started from. */
interface Draft {
  places: Place[];
  origin: Place[];
  /** Done with: to be saved. Until then it is still in hand. */
  done: boolean;
}

interface Drag {
  id: string;
  pointerId: number;
  /** A finger on the card: it must rest before lifting, so the page can still scroll. */
  waits: boolean;
  slop: number;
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

/** A card being moved or resized with the keyboard. */
interface Keys {
  id: string;
  /** The screen when it began: Escape goes back to it. */
  first: Place[];
  /** The screen each move makes room from: the first, or the one after the last resize. */
  origin: Place[];
  timer: number;
}

/** Where a card was after the last change, on the grid, in pixels. */
interface Rest {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The outline of the next module moves on the grid like a card. */
const ADD = "+";

/**
 * The person's panel: one card per module on screen, each in its box on a grid of four columns.
 * There is no edit mode: the cards are always live, and always in reach.
 *
 * - A click on an empty part of a card selects it: its edge lights up, and it can be pulled by its
 *   corner, opened whole, given another look or taken off. A click outside, or Escape, lets go of
 *   it.
 * - A mouse drags a card from anywhere on it, selected or not; a finger lifts it by resting on it,
 *   so that the page still scrolls. Whatever is in the way moves down to make room.
 * - From the keyboard each card has a frame to focus: Enter selects it, the arrows move it a cell
 *   at a time and, with Shift, resize it.
 *
 * What the controls in a card do is theirs: a tick ticks, a button presses. Every change is saved
 * as it is let go, as one operation: one receipt and one undo.
 */
export function Panel({
  shown,
  day,
  relation,
  now,
  focus,
}: {
  shown: readonly Shown[];
  day: DayKey;
  relation: DayRelation;
  now: number | null;
  /** Something of a module tapped on the day's timeline. */
  focus: { module: string; id: string; nonce: number } | null;
}) {
  const { doc, edit, thinking, dismissReceipt } = useApp();
  const { dict } = useLocale();
  const t = dict.modules;
  const keysId = useId();

  const layoutKey = JSON.stringify(doc.layout);
  // The modules this build knows. Any other stays where it is: saving never touches it.
  const known = useMemo(
    () => (JSON.parse(layoutKey) as Place[]).filter((place) => kernel.get(place.module)),
    [layoutKey],
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  // The screen changed: by what was just saved, by voice, or on another device. A draft made from
  // what it was before is over; one made from what it is now goes on.
  const [seenKey, setSeenKey] = useState(layoutKey);
  if (seenKey !== layoutKey) {
    setSeenKey(layoutKey);
    if (draft && !samePlaces(draft.origin, known)) setDraft(null);
  }
  const places = draft?.places ?? known;

  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [pulling, setPulling] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** The module whose name, colour and icon are being changed. */
  const [styling, setStyling] = useState<string | null>(null);
  /** A count per module: one more opens it whole. */
  const [opening, setOpening] = useState<Record<string, number>>({});
  const [said, setSaid] = useState("");

  const placesRef = useRef(places);
  const knownRef = useRef(known);
  const selectedRef = useRef(selected);
  const drag = useRef<Drag | null>(null);
  const pull = useRef<Pull | null>(null);
  const keys = useRef<Keys | null>(null);
  /** The draft already on its way to be saved. */
  const sent = useRef<Draft | null>(null);
  /** A card let go that glides into its place once the grid has settled. */
  const settleNext = useRef<{ shell: HTMLElement; from: DOMRect } | null>(null);
  const scrolling = useRef<number | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const frames = useRef(new Map<string, HTMLButtonElement>());
  const addButton = useRef<HTMLButtonElement>(null);
  /** Where cards are drawn just before a change, mid-glide or not. */
  const before = useRef(new Map<string, DOMRect>());
  const rest = useRef<{ width: number; at: Map<string, Rest> }>({ width: 0, at: new Map() });
  /** Whose frame gets the focus after the next change, or the button that adds. */
  const focusNext = useRef<string | null>(null);
  /** A module just added: brought into view once it is drawn. */
  const added = useRef<string | null>(null);

  const entries = useMemo(
    () => new Map(shown.map((entry) => [entry.module.id, entry] as const)),
    [shown],
  );
  const nameOf = (id: string) => entries.get(id)?.t.name ?? id;
  const inHand = dragging ?? pulling;
  // In reading order: the order a screen reader and the keyboard go through the cards. It waits
  // while a card is in hand: the browser drops the press of a card that moves in the page.
  const reading = draft && !draft.done ? draft.origin : places;
  const order = useMemo(
    () =>
      [...reading]
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((place) => place.module)
        .filter((id) => entries.has(id)),
    [reading, entries],
  );
  const off = kernel.modules.length > known.length;
  const bottom = bottomOf(places);
  // A card in hand can go as low as the first row under the others, so the rows it may need are
  // there from the moment it is lifted: the page never grows under it while it moves.
  const origin = draft?.origin ?? places;
  const rows = inHand
    ? Math.max(bottom, bottomOf(origin) + Math.max(ADD_ROWS, boxOf(origin, inHand)?.h ?? 0))
    : bottom;

  /** A new screen, with every card's place noted first so the others can glide to theirs. */
  const change = useCallback((next: Draft | null) => {
    before.current = new Map(
      [...tiles.current].map(([id, node]) => [id, node.getBoundingClientRect()]),
    );
    placesRef.current = next?.places ?? knownRef.current;
    setDraft(next);
  }, []);

  /** Let go of a change: it is saved, unless it changed nothing. */
  const finish = (next: Place[], from: Place[]) =>
    change(samePlaces(next, knownRef.current) ? null : { places: next, origin: from, done: true });

  // A change is saved once nothing else is on its way that may change the screen (a request to the
  // assistant): saved over it, it would put back what that request took away.
  useEffect(() => {
    if (!draft?.done || thinking || sent.current === draft) return;
    sent.current = draft;
    void edit([{ op: "layout.arrange", places: draft.places }]).then((ok) => {
      if (!ok) setDraft((current) => (current === draft ? null : current));
    });
  }, [draft, thinking, edit]);

  const cellText = (id: string) => {
    const box = boxOf(placesRef.current, id);
    return t.cell((box?.x ?? 0) + 1, (box?.y ?? 0) + 1);
  };
  const sayMoved = (id: string, from: readonly Place[], to: readonly Place[]) =>
    setSaid(
      t.announce.moved(nameOf(id), cellText(id), pushedBy(from, to, id).map(nameOf).join(", ")),
    );
  const saySize = (id: string, was: Size, is: Size, from: readonly Place[], to: readonly Place[]) =>
    setSaid(
      t.announce.resized(
        nameOf(id),
        Math.sign(is.w - was.w),
        Math.sign(is.h - was.h),
        pushedBy(from, to, id).map(nameOf).join(", "),
      ),
    );

  const select = (id: string | null) => {
    if (id === selectedRef.current) return;
    stopKeys("here");
    selectedRef.current = id;
    setSelected(id);
    if (!id) return;
    markHintSeen();
    // So the arrows work on it at once, however it was selected.
    frames.current.get(id)?.focus({ preventScroll: true });
  };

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

  // ── Dragging ────────────────────────────────────────────────────────────────────────────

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
    const at = metrics();
    const box = current ? boxOf(current.origin, current.id) : undefined;
    if (!current?.active || !at || !box) return;
    const cell = cellAt(
      current.x - current.grabX,
      current.y - current.grabY,
      box,
      at,
      lowestRow(current.origin, current.id),
    );
    if (cell.x === current.cell.x && cell.y === current.cell.y) return;
    current.cell = cell;
    const next = moveOnGrid(current.origin, current.id, cell.x, cell.y);
    change({ places: next, origin: current.origin, done: false });
    sayMoved(current.id, current.origin, next);
  };

  /** Near the top or bottom edge the page scrolls under the card, so any place is reachable. */
  const scrollAtEdges = () => {
    const current = drag.current;
    if (!current?.active) {
      scrolling.current = null;
      return;
    }
    const free = { top: HEADER, bottom: window.innerHeight - DOCK };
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

  const lift = () => {
    const current = drag.current;
    if (!current || current.active) return;
    current.active = true;
    current.timer = null;
    if (current.waits) buzz("hold");
    // The receipt of the last change leaves: on a phone it covers the cards.
    dismissReceipt();
    select(current.id);
    setDragging(current.id);
    change({ places: [...placesRef.current], origin: current.origin, done: false });
    setSaid(t.announce.picked(nameOf(current.id), cellText(current.id)));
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
    if (put === "here") finish(placesRef.current, current.origin);
    else change(null);
    setDragging(null);
    setSaid(
      t.announce[put === "here" ? "dropped" : "cancelled"](
        nameOf(current.id),
        cellText(current.id),
      ),
    );
  };

  /** A press on a card, or on its bar (`grip`), which a finger drags at once. */
  const startDrag = (id: string, grip: boolean) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current || pull.current) return;
    const target = event.target as Element;
    // A dialog opened from a card is inside it, for React and for the page.
    if (target.closest(NEVER)) return;
    if (!grip && target.closest("[data-panel-control]")) return;
    const node = tiles.current.get(id);
    const box = boxOf(placesRef.current, id);
    if (!node || !box) return;
    const rect = node.getBoundingClientRect();
    const waits = !grip && event.pointerType !== "mouse";
    const current: Drag = {
      id,
      pointerId: event.pointerId,
      waits,
      slop: target.closest(CONTROL) ? CONTROL_SLOP : DRAG_SLOP,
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
          if (far < current.slop) return;
          // A finger that moves before the card lifts is scrolling the page: let it.
          if (current.waits) return stopDrag("here");
          stopKeys("here");
          current.origin = [...placesRef.current];
          lift();
        }
        follow();
        hover();
      },
      end: (end) => {
        if (end.pointerId !== current.pointerId) return;
        if (current.active) swallowClick();
        stopDrag(end.type === "pointercancel" ? "back" : "here");
      },
    };
    drag.current = current;
    if (waits)
      current.timer = window.setTimeout(
        () => {
          stopKeys("here");
          current.origin = [...placesRef.current];
          lift();
        },
        selectedRef.current === id ? SELECTED_PRESS : LONG_PRESS,
      );
    window.addEventListener("pointermove", current.move);
    window.addEventListener("pointerup", current.end);
    window.addEventListener("pointercancel", current.end);
  };

  // ── Resizing ────────────────────────────────────────────────────────────────────────────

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

  const stopPull = (put: "here" | "back") => {
    const current = pull.current;
    if (!current) return;
    pull.current = null;
    window.removeEventListener("pointermove", current.move);
    window.removeEventListener("pointerup", current.end);
    window.removeEventListener("pointercancel", current.end);
    document.documentElement.style.removeProperty("cursor");
    setPulling(null);
    const next = put === "here" ? placesRef.current : current.origin;
    // It glides from the pulled frame into its place, once the grid has it.
    settleNext.current = { shell: current.shell, from: current.shell.getBoundingClientRect() };
    finish(next, current.origin);
    if (put === "back") setSaid(t.announce.cancelled(nameOf(current.id), cellText(current.id)));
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
    const at = metrics();
    if (!node || !(shell instanceof HTMLElement) || !box || !at) return;
    event.preventDefault();
    event.stopPropagation();
    dismissReceipt();
    select(id);
    stopKeys("here");
    const rect = node.getBoundingClientRect();
    const allowed = kernel.sizesOf(id);
    const sizes = allowed.map((size) => pixelsOf(size, at));
    const smallest = {
      w: Math.min(...sizes.map((f) => f.w)),
      h: Math.min(...sizes.map((f) => f.h)),
    };
    const largest = {
      w: Math.max(...sizes.map((f) => f.w)),
      h: Math.max(...sizes.map((f) => f.h)),
    };
    // As far right as the grid goes: a wider size grows to the left once the edge is reached.
    const room = at.left + GRID_COLUMNS * at.cell + (GRID_COLUMNS - 1) * at.gap - rect.left;
    const started: Size = { w: box.w, h: box.h };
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
      size: started,
      shell,
      move: (move) => {
        if (move.pointerId !== current.pointerId) return;
        const now = metrics();
        if (!now) return;
        // The corner, in page coordinates, so a page that scrolls under the pull is followed.
        const w = move.clientX + window.scrollX - current.offsetX - current.left;
        const h = move.clientY + window.scrollY - current.offsetY - current.top;
        current.frame = {
          w: rubberBand(w, smallest.w, Math.min(largest.w, room)),
          h: rubberBand(h, smallest.h, largest.h),
        };
        placeShell(current);
        const size = sizeForPull(current.frame, current.size, allowed, now, room, current.start, {
          w,
          h,
        });
        if (sameSize(size, current.size)) return;
        const next = resizeIn(current.origin, id, size);
        if (!withinRows(next)) return;
        current.size = size;
        buzz("tick");
        change({ places: next, origin: current.origin, done: false });
        saySize(id, started, size, current.origin, next);
      },
      end: (end) => {
        if (end.pointerId !== current.pointerId) return;
        swallowClick();
        stopPull(end.type === "pointercancel" ? "back" : "here");
      },
    };
    pull.current = current;
    setPulling(id);
    change({ places: [...placesRef.current], origin: current.origin, done: false });
    document.documentElement.style.setProperty("cursor", "nwse-resize");
    placeShell(current);
    window.addEventListener("pointermove", current.move);
    window.addEventListener("pointerup", current.end);
    window.addEventListener("pointercancel", current.end);
  };

  // ── The keyboard ────────────────────────────────────────────────────────────────────────

  /** The keys are done with a card: what they changed is saved, or put back. */
  const stopKeys = (put: "here" | "back") => {
    const current = keys.current;
    if (!current) return;
    window.clearTimeout(current.timer);
    keys.current = null;
    if (put === "back") {
      change(null);
      setSaid(t.announce.cancelled(nameOf(current.id), cellText(current.id)));
    } else finish(placesRef.current, current.first);
  };

  /** A step from the keyboard. Saved when the keys rest, or the card is let go. */
  const step = (id: string, next: Place[], resized: boolean) => {
    const going = keys.current;
    if (going) window.clearTimeout(going.timer);
    const first = going?.first ?? [...placesRef.current];
    keys.current = {
      id,
      first,
      origin: resized ? next : (going?.origin ?? first),
      timer: window.setTimeout(() => stopKeys("here"), KEYS_REST),
    };
    dismissReceipt();
    change({ places: next, origin: first, done: false });
  };

  const onFrameKey = (id: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (drag.current || pull.current) return;
    const mine = selectedRef.current === id;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (event.repeat) return;
      if (mine) {
        setSaid(t.announce.dropped(nameOf(id), cellText(id)));
        select(null);
      } else {
        select(id);
        setSaid(t.announce.picked(nameOf(id), cellText(id)));
      }
      return;
    }
    if (!mine) return;
    const list = placesRef.current;
    const box = boxOf(list, id);
    const way = event.shiftKey ? sizeStepOf(event.key) : null;
    if (way && box) {
      event.preventDefault();
      const result = resizeStep(list, id, kernel.sizesOf(id), way);
      if (!result || !withinRows(result.places)) return setSaid(t.announce.sizeLimit(nameOf(id)));
      step(id, result.places, true);
      saySize(id, box, result.size, list, result.places);
      return;
    }
    const from = keys.current?.origin ?? list;
    const result = pressKey({ places: list, held: { id, origin: from } }, id, event.key);
    // Escape is the window's: it also lets go of a card whose frame has no focus.
    if (!result || event.key === "Escape") return;
    event.preventDefault();
    if (samePlaces(result.state.places, list)) return;
    step(id, result.state.places, false);
    sayMoved(id, from, result.state.places);
  };

  /** The focus left a card for another part of the page: what the keys did is saved. */
  const onCardBlur = (id: string) => (event: ReactFocusEvent<HTMLLIElement>) => {
    const next = event.relatedTarget;
    if (!(next instanceof Element) || event.currentTarget.contains(next)) return;
    // A dialog opened from its bar: the card is still the one in hand when it closes.
    if (next.closest("dialog")) return;
    if (selectedRef.current === id && !drag.current && !pull.current) select(null);
  };

  // ── Selecting ───────────────────────────────────────────────────────────────────────────

  /** Whether a click landed on the card itself, not on something in it that does its own thing. */
  const onItself = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    return !target.closest("dialog") && !target.closest(CONTROL);
  };

  const open = (id: string) => {
    select(null);
    setOpening((counts) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }));
  };

  const restyle = (id: string) => {
    dismissReceipt();
    setStyling(id);
  };

  /** Off the screen. What was under it rises into the room it leaves. */
  const remove = (id: string) => {
    if (pull.current || drag.current?.active) return;
    const index = order.indexOf(id);
    const left = order.filter((other) => other !== id);
    const name = nameOf(id);
    select(null);
    focusNext.current = left[index] ?? left[index - 1] ?? null;
    const from = placesRef.current;
    finish(rise(from.filter((place) => place.module !== id)), [...from]);
    setSaid(t.announce.removed(name));
  };

  /** On the screen, at its size, in the first row under everything. */
  const add = (id: string) => {
    const from = placesRef.current;
    const box = { module: id, x: 0, y: bottomOf(from), ...kernel.sizeOf(id) };
    setAdding(false);
    added.current = id;
    finish([...from, box], [...from]);
  };

  // Escape puts back what is in hand; then what the keys did; then it lets go of the card. In a
  // dialog it is the dialog's.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (pull.current) stopPull("back");
    else if (drag.current?.active) {
      swallowClick();
      stopDrag("back");
    } else if (keys.current) stopKeys("back");
    else if (selectedRef.current) select(null);
  });
  // A press anywhere else lets go of the selected card.
  const onPress = useEffectEvent((event: PointerEvent) => {
    const id = selectedRef.current;
    const target = event.target;
    if (!id || !(target instanceof Element) || target.closest("dialog")) return;
    if (!tiles.current.get(id)?.contains(target)) select(null);
  });
  useEffect(() => {
    window.addEventListener("keydown", onEscape);
    window.addEventListener("pointerdown", onPress);
    return () => {
      window.removeEventListener("keydown", onEscape);
      window.removeEventListener("pointerdown", onPress);
    };
  }, []);

  // Once a card is lifted by a finger, the finger moves the card, not the page, and letting go
  // presses nothing. The listeners must exist before the touch starts and must not be passive.
  const leave = useEffectEvent(() => {
    stopDrag("back");
    stopPull("back");
    const current = keys.current;
    if (!current) return;
    window.clearTimeout(current.timer);
    keys.current = null;
    // Leaving the screen with a move from the keyboard half saved: save it.
    if (!samePlaces(placesRef.current, knownRef.current))
      void edit([{ op: "layout.arrange", places: placesRef.current }]);
  });
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault();
    };
    const options = { passive: false, capture: true } as const;
    window.addEventListener("touchmove", hold, options);
    window.addEventListener("touchend", hold, options);
    return () => {
      window.removeEventListener("touchmove", hold, options);
      window.removeEventListener("touchend", hold, options);
      leave();
    };
  }, []);

  // The screen changed under a card in hand (by voice, or on another device): it is put back.
  const drop = useEffectEvent(() => {
    const going = drag.current?.origin ?? pull.current?.origin ?? keys.current?.first;
    if (!going || samePlaces(going, known)) return;
    stopDrag("back");
    stopPull("back");
    if (keys.current) window.clearTimeout(keys.current.timer);
    keys.current = null;
  });
  useLayoutEffect(() => {
    knownRef.current = known;
    drop();
  }, [known]);

  // After the screen changes, every other card glides from where it was to its new place, and the
  // focus stays on (or moves to) the frame that should have it.
  useLayoutEffect(() => {
    placesRef.current = places;
    follow();
    const still = reducedMotion();
    const glide = { duration: springs.bouncy.duration, easing: springEasing("bouncy") };
    const width = grid.current?.offsetWidth ?? 0;
    const known = rest.current.width === width ? rest.current.at : new Map<string, Rest>();
    const at = new Map<string, Rest>();
    const settling = settleNext.current;
    settleNext.current = null;
    for (const [id, node] of tiles.current) {
      const now = {
        x: node.offsetLeft,
        y: node.offsetTop,
        w: node.offsetWidth,
        h: node.offsetHeight,
      };
      at.set(id, now);
      const was = known.get(id);
      if (!was || still || id === drag.current?.id || id === pull.current?.id) continue;
      if (was.x !== now.x || was.y !== now.y) {
        // From where it is drawn, which mid-glide is not where the grid had it.
        const drawn = before.current.get(id);
        for (const animation of node.getAnimations()) animation.cancel();
        const to = node.getBoundingClientRect();
        const dx = drawn ? drawn.left - to.left : was.x - now.x;
        const dy = drawn ? drawn.top - to.top : was.y - now.y;
        node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], glide);
      }
      const shell = node.firstElementChild;
      if ((was.w !== now.w || was.h !== now.h) && shell instanceof HTMLElement)
        if (shell !== settling?.shell)
          stretch(shell, { left: 0, top: 0, width: was.w, height: was.h });
    }
    rest.current = { width, at };
    before.current = new Map();

    if (pull.current) placeShell(pull.current);
    if (settling) settle(settling.shell, settling.from);
  }, [places, follow]);

  // React moves a card in the page when the reading order changes, and a moved one loses the focus.
  useLayoutEffect(() => {
    const target = focusNext.current ?? (keys.current ? null : selectedRef.current);
    focusNext.current = null;
    const active = document.activeElement;
    if (target && (!active || active === document.body))
      frames.current.get(target)?.focus({ preventScroll: true });
    const fresh = added.current;
    const node = fresh ? tiles.current.get(fresh) : null;
    if (!fresh || !node) return;
    added.current = null;
    node.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    selectedRef.current = fresh;
    setSelected(fresh);
    frames.current.get(fresh)?.focus({ preventScroll: true });
  }, [order]);

  return (
    <>
      <p id={keysId} className="sr-only">
        {t.keysHint}
      </p>
      <p id="panel-status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {said}
      </p>
      <div className="relative">
        {/* The grid's cells, faint, under the cards: only while one is in hand. */}
        {inHand ? (
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${PANEL_GRID}`}>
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
            {boxOf(places, inHand) ? (
              // Where the card in hand lands when it is let go.
              <div
                data-landing
                style={{
                  ...placeStyle(boxOf(places, inHand)!),
                  ...toneStyle(entries.get(inHand)?.look.tone ?? "volt"),
                }}
                className="z-[1] rounded-[14px] border-2 border-dashed border-tone bg-tone/10"
              />
            ) : null}
          </div>
        ) : null}
        <ul ref={grid} aria-label={t.onScreen} className={`relative ${PANEL_GRID}`}>
          {order.map((id) => {
            const entry = entries.get(id)!;
            const box = boxOf(places, id);
            if (!box) return null;
            const { name } = entry.t;
            const mine = selected === id;
            const lifted = inHand === id;
            const resizes = kernel.sizesOf(id).length > 1;
            return (
              <li
                key={id}
                ref={(node) => {
                  if (node) tiles.current.set(id, node);
                  else tiles.current.delete(id);
                }}
                style={{
                  ...toneStyle(entry.look.tone),
                  ...placeStyle(box),
                  zIndex: lifted ? 15 : mine ? 10 : undefined,
                }}
                onPointerDown={startDrag(id, false)}
                onContextMenu={(event) => {
                  // A finger resting on a card lifts it: no menu over it.
                  if (drag.current?.waits) event.preventDefault();
                }}
                onClick={(event) => {
                  if (onItself(event)) select(id);
                }}
                onDoubleClick={(event) => {
                  if (onItself(event)) open(id);
                }}
                onBlur={onCardBlur(id)}
                className={`group/card relative min-h-0 min-w-0 ${lifted ? "cursor-grabbing" : ""}`}
              >
                <div
                  className={`@container relative h-full rounded-[14px] ${
                    lifted ? `shadow-float ${pulling === id ? "" : "motion-safe:scale-[1.02]"}` : ""
                  }`}
                  style={{
                    transition:
                      "scale var(--spring-bouncy-duration) var(--spring-bouncy), box-shadow var(--duration-quick) var(--easing-standard)",
                  }}
                >
                  {/* The card's edge, and what the keyboard holds it by. It lets presses through:
                      they are the card's. */}
                  <button
                    type="button"
                    ref={(node) => {
                      if (node) frames.current.set(id, node);
                      else frames.current.delete(id);
                    }}
                    aria-label={t.grab(name)}
                    aria-describedby={keysId}
                    aria-pressed={mine}
                    data-panel-frame
                    onKeyDown={onFrameKey(id)}
                    className="pw-panel-frame pointer-events-none absolute inset-0 z-[2] rounded-[14px]"
                  />
                  {mine && !lifted ? (
                    // Above the card, so it covers nothing of it; under the app's header while a tall card
                    // is scrolled past it.
                    <div
                      className={`pointer-events-none absolute inset-x-0 -top-12 bottom-0 z-[4] flex items-start ${
                        // Wider than a card of one column, it reaches over the cards beside it,
                        // never off the screen.
                        box.x > 0 ? "justify-end pr-2" : "pl-2"
                      }`}
                    >
                      <div
                        data-panel-control
                        onPointerDown={startDrag(id, true)}
                        className="pw-pop pointer-events-auto sticky top-[4.5rem] flex shrink-0 touch-none items-center rounded-full border border-tone/50 bg-surface-raised p-0.5 shadow-float"
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-7 cursor-grab items-center justify-center text-tone"
                        >
                          <GripVertical size={18} strokeWidth={2} />
                        </span>
                        <BarButton label={t.open(name)} text={t.openShort} onClick={() => open(id)}>
                          <Expand size={16} strokeWidth={2} aria-hidden="true" />
                        </BarButton>
                        <BarButton
                          label={t.look.of(name)}
                          text={t.look.title}
                          onClick={() => restyle(id)}
                        >
                          <Palette size={16} strokeWidth={2} aria-hidden="true" />
                        </BarButton>
                        <BarButton
                          label={t.removeOne(name)}
                          text={t.removeShort}
                          onClick={() => remove(id)}
                          danger
                        >
                          <Minus size={16} strokeWidth={2.5} aria-hidden="true" />
                        </BarButton>
                      </div>
                    </div>
                  ) : null}
                  {/* The corner to pull; only for a module of more than one size. A mouse finds it by
                      passing over the card; a finger, once the card is selected. */}
                  {resizes && dragging !== id ? (
                    <button
                      type="button"
                      data-panel-control
                      data-resize
                      tabIndex={-1}
                      aria-hidden={mine ? undefined : true}
                      aria-label={t.resize(name)}
                      onPointerDown={startPull(id)}
                      className={`absolute -right-2.5 -bottom-2.5 z-[3] flex size-8 cursor-nwse-resize touch-none items-center justify-center rounded-full border shadow-float transition-[opacity,scale,background-color] duration-(--duration-quick) before:absolute before:-inset-1.5 before:content-[''] ${
                        pulling === id
                          ? "border-tone bg-tone text-bg"
                          : "border-tone/50 bg-surface-raised text-tone"
                      } ${
                        mine
                          ? ""
                          : "pointer-events-none scale-75 opacity-0 group-hover/card:pointer-events-auto group-hover/card:scale-90 group-hover/card:opacity-100"
                      }`}
                    >
                      <MoveDiagonal2 size={16} strokeWidth={2.25} aria-hidden="true" />
                    </button>
                  ) : null}
                  <div
                    className={`h-full select-none [-webkit-touch-callout:none] [&_dialog]:select-text ${
                      lifted ? "pointer-events-none" : ""
                    }`}
                  >
                    <ModuleSlot
                      entry={entry}
                      day={day}
                      relation={relation}
                      now={now}
                      focus={focus?.module === id ? focus : null}
                      opening={opening[id]}
                      onLook={() => restyle(id)}
                      size={box}
                    />
                  </div>
                </div>
              </li>
            );
          })}
          {off ? (
            <li
              ref={(node) => {
                if (node) tiles.current.set(ADD, node);
                else tiles.current.delete(ADD);
              }}
              style={placeStyle({ x: 0, y: bottom, w: GRID_COLUMNS, h: ADD_ROWS })}
              className={`transition-opacity ${inHand ? "pointer-events-none opacity-0" : ""}`}
            >
              <button
                ref={addButton}
                type="button"
                onClick={() => {
                  dismissReceipt();
                  setAdding(true);
                }}
                className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-line text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
              >
                <span className="flex size-10 items-center justify-center rounded-full border border-dashed border-current">
                  <Plus size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="type-heading">{t.add}</span>
              </button>
            </li>
          ) : null}
          {rows > bottom ? (
            // Room under the cards for the one in hand.
            <li
              aria-hidden="true"
              className="pointer-events-none"
              style={placeStyle({ x: 0, y: rows - 1, w: 1, h: 1 })}
            />
          ) : null}
        </ul>
      </div>
      <AddModule
        open={adding}
        doc={doc}
        places={places}
        onAdd={add}
        onClose={() => setAdding(false)}
      />
      <LookDialog
        entry={(styling !== null && entries.get(styling)) || null}
        day={day}
        relation={relation}
        now={now}
        onClose={() => setStyling(null)}
      />
    </>
  );
}

/** A button on the bar of the selected card: its icon, and its word where the card is wide. */
function BarButton({
  label,
  text,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  text: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`relative flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-bold before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:bg-surface ${
        danger ? "text-ink-muted hover:text-danger" : "text-ink"
      }`}
    >
      {children}
      <span className="hidden @min-[20rem]:inline">{text}</span>
    </button>
  );
}

/** The click the browser sends after a drag presses nothing. */
function swallowClick() {
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 60);
}

/** A card let go glides from the frame it was pulled to into its place in the grid. */
function settle(shell: HTMLElement, from: DOMRect) {
  for (const key of ["position", "left", "top", "width", "height"] as const) shell.style[key] = "";
  const place = shell.parentElement;
  if (!place) return;
  const to = place.getBoundingClientRect();
  stretch(shell, {
    left: from.left - to.left,
    top: from.top - to.top,
    width: from.width,
    height: from.height,
  });
}

/** Take a card from a frame, measured from its place, to its place. */
function stretch(
  shell: HTMLElement,
  from: { left: number; top: number; width: number; height: number },
) {
  const place = shell.parentElement;
  if (!place || reducedMotion()) return;
  shell.style.position = "absolute";
  const glide = shell.animate(
    [
      {
        left: `${from.left}px`,
        top: `${from.top}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
      },
      {
        left: "0px",
        top: "0px",
        width: `${place.offsetWidth}px`,
        height: `${place.offsetHeight}px`,
      },
    ],
    { duration: springs.bouncy.duration, easing: springEasing("bouncy") },
  );
  glide.onfinish = glide.oncancel = () => {
    shell.style.position = "";
  };
}

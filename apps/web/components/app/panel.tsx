"use client";

import {
  bottomOf,
  panelFor,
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
import { CONTROL, swallowClick, useDrag } from "@/components/app/use-drag";
import { useLocale } from "@/components/i18n/locale-provider";
import {
  boxOf,
  cellAt,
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
import { glide, halt, whereabouts } from "@/lib/glide";
import { buzz } from "@/lib/haptics";
import { reducedMotion } from "@/lib/motion";
import { PANEL_GRID, placeStyle } from "@/lib/panel-grid";
import { markHintSeen } from "@/lib/panel-hint";
import { speedometer } from "@/lib/speedometer";
import type { Swing } from "@/lib/spring";
import { catalog } from "@/modules/connections";
import { Builder } from "@/modules/custom/editors";
import { canCreate, kernelFor } from "@/modules/registry";
import type { Shown } from "@/modules/board";
import { toneStyle } from "@/modules/look";

/** Moved with the keyboard, a card is saved once the keys rest this long. */
const KEYS_REST = 1500;
/** Rows for the outline of the next module, under the last card. */
const ADD_ROWS = 2;

/** A screen the person is changing, not saved yet, and the one it started from. */
interface Draft {
  places: Place[];
  origin: Place[];
  /** Done with: to be saved. Until then it is still in hand. */
  done: boolean;
}

/** A card in hand: the drag itself is `useDrag`'s. */
interface Hand {
  /** The screen when the card was picked up: every move makes room from it again. */
  origin: Place[];
  /** The cell the card's top left corner is over. */
  cell: { x: number; y: number };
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
  /** How fast the frame grows or shrinks: it is let go of at that speed. */
  speed: ReturnType<typeof speedometer>;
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

const STILL: Swing = { at: 0, speed: 0 };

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
  const { doc, edit, thinking, dismissReceipt, receipt } = useApp();
  const { dict } = useLocale();
  const t = dict.modules;
  const keysId = useId();

  const kernel = kernelFor(doc);
  const layoutKey = JSON.stringify(panelFor(doc, day).layout);
  // The modules this build knows. Any other stays where it is: saving never touches it.
  const known = useMemo(
    () => (JSON.parse(layoutKey) as Place[]).filter((place) => kernel.get(place.module)),
    [layoutKey, kernel],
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
  const [building, setBuilding] = useState(false);
  const [adding, setAdding] = useState(false);
  /** The module whose name, colour and icon are being changed. */
  const [styling, setStyling] = useState<string | null>(null);
  /** A count per module: one more opens it whole. */
  const [opening, setOpening] = useState<Record<string, number>>({});
  const [said, setSaid] = useState("");

  const placesRef = useRef(places);
  const knownRef = useRef(known);
  const selectedRef = useRef(selected);
  const hand = useRef<Hand | null>(null);
  const pull = useRef<Pull | null>(null);
  const keys = useRef<Keys | null>(null);
  /** The draft already on its way to be saved. */
  const sent = useRef<Draft | null>(null);
  /** A card whose corner was let go of: it glides into its place once the grid has settled. */
  const landing = useRef<{
    shell: HTMLElement;
    from: DOMRect;
    speed: { x: number; y: number };
  } | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const frames = useRef(new Map<string, HTMLButtonElement>());
  const addButton = useRef<HTMLButtonElement>(null);
  /** How big each card was after the last change, in pixels, on a grid of this width. */
  const sizes = useRef<{ width: number; of: Map<string, Size> }>({ width: 0, of: new Map() });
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
  // while a card is in hand: one that moves in the page loses the pointer, and what is under way in it.
  const reading = draft && !draft.done ? draft.origin : places;
  const order = useMemo(
    () =>
      [...reading]
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((place) => place.module)
        .filter((id) => entries.has(id)),
    [reading, entries],
  );
  const off = kernel.modules.length > known.length || canCreate(doc);
  const bottom = bottomOf(places);
  // A card in hand can go as low as the first row under the others, so the rows it may need are
  // there from the moment it is lifted: the page never grows under it while it moves.
  const origin = draft?.origin ?? places;
  const rows = inHand
    ? Math.max(bottom, bottomOf(origin) + Math.max(ADD_ROWS, boxOf(origin, inHand)?.h ?? 0))
    : bottom;

  /** A new screen. The cards glide to their places in it once it is drawn. */
  const change = useCallback((next: Draft | null) => {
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
    void edit([{ op: "layout.arrange", places: draft.places }], day).then((ok) => {
      if (!ok) setDraft((current) => (current === draft ? null : current));
    });
  }, [draft, thinking, edit, day]);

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

  const drag = useDrag({
    tiles,
    onLift: (id) => {
      // What the keys did is saved first: the drag starts from there.
      stopKeys("here");
      const origin = [...placesRef.current];
      const { x, y } = boxOf(origin, id)!;
      hand.current = { origin, cell: { x, y } };
      // The receipt of the last change leaves: on a phone it covers the cards.
      dismissReceipt();
      select(id);
      setDragging(id);
      change({ places: origin, origin, done: false });
      setSaid(t.announce.picked(nameOf(id), cellText(id)));
    },
    // Room in the cell the card is over, made again from where everything was.
    onMove: (id, left, top) => {
      const now = hand.current;
      const at = metrics();
      const box = now ? boxOf(now.origin, id) : undefined;
      if (!now || !at || !box) return;
      const cell = cellAt(left, top, box, at, lowestRow(now.origin, id));
      if (cell.x === now.cell.x && cell.y === now.cell.y) return;
      now.cell = cell;
      const next = moveOnGrid(now.origin, id, cell.x, cell.y);
      change({ places: next, origin: now.origin, done: false });
      sayMoved(id, now.origin, next);
    },
    onDrop: (id, put) => {
      const now = hand.current;
      if (!now) return;
      hand.current = null;
      if (put === "here") finish(placesRef.current, now.origin);
      else change(null);
      setDragging(null);
      setSaid(t.announce[put === "here" ? "dropped" : "cancelled"](nameOf(id), cellText(id)));
    },
  });

  /** A press on a card, or on its bar (`grip`), which a finger drags at once. */
  const startDrag = (id: string, grip: boolean) => (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (pull.current || (!grip && target.closest("[data-panel-control]"))) return;
    drag.press(event, id, { ready: selectedRef.current === id, grip });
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

  /** Lets go of the corner. `at` is when the hand did, which a busy phone may tell late. */
  const stopPull = (put: "here" | "back", at?: number) => {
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
    landing.current = {
      shell: current.shell,
      from: current.shell.getBoundingClientRect(),
      speed: current.speed.read(at),
    };
    finish(next, current.origin);
    if (put === "back") setSaid(t.announce.cancelled(nameOf(current.id), cellText(current.id)));
  };

  /**
   * Pull a card bigger or smaller by its corner. The card follows the pointer from the first
   * pixel, giving way past its smallest and largest size; the grid snaps to the size whose frame
   * is closest (a short buzz each time), and the card settles into it when let go.
   */
  const startPull = (id: string) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || drag.busy() || pull.current) return;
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
    // As it is drawn: taken again while it settles, it goes on from there.
    const rect = shell.getBoundingClientRect();
    halt(shell);
    halt(node);
    const allowed = kernel.sizesOf(id);
    const boxes = allowed.map((size) => pixelsOf(size, at));
    const smallest = {
      w: Math.min(...boxes.map((f) => f.w)),
      h: Math.min(...boxes.map((f) => f.h)),
    };
    const largest = {
      w: Math.max(...boxes.map((f) => f.w)),
      h: Math.max(...boxes.map((f) => f.h)),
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
      speed: speedometer(),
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
        current.speed.add(current.frame.w, current.frame.h, move.timeStamp);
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
        stopPull(end.type === "pointercancel" ? "back" : "here", end.timeStamp);
      },
    };
    pull.current = current;
    current.speed.add(rect.width, rect.height, event.timeStamp);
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
    if (drag.busy() || pull.current) return;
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
    if (selectedRef.current === id && !drag.busy() && !pull.current) select(null);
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
    if (pull.current || drag.busy()) return;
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

  // Escape puts back a corner being pulled; then what the keys did; then it lets go of the card. A
  // card in hand is `useDrag`'s to put back, and in a dialog it is the dialog's.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (pull.current) stopPull("back");
    else if (keys.current) stopKeys("back");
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

  const leave = useEffectEvent(() => {
    stopPull("back");
    const current = keys.current;
    if (!current) return;
    window.clearTimeout(current.timer);
    keys.current = null;
    // Leaving the screen with a move from the keyboard half saved: save it.
    if (!samePlaces(placesRef.current, knownRef.current))
      void edit([{ op: "layout.arrange", places: placesRef.current }], day);
  });
  useEffect(() => () => leave(), []);

  // The screen changed under a card in hand (by voice, or on another device): it is put back.
  const drop = useEffectEvent(() => {
    const going = hand.current?.origin ?? pull.current?.origin ?? keys.current?.first;
    if (!going || samePlaces(going, known)) return;
    drag.cancel();
    stopPull("back");
    if (keys.current) window.clearTimeout(keys.current.timer);
    keys.current = null;
  });
  useLayoutEffect(() => {
    knownRef.current = known;
    drop();
  }, [known]);

  // After the screen changes, or the order of the page does, every other card glides from where it
  // is drawn to its new place and, if it has another size, to its new frame.
  useLayoutEffect(() => {
    placesRef.current = places;
    drag.settle(pull.current?.id);
    const width = grid.current?.offsetWidth ?? 0;
    const known = sizes.current.width === width ? sizes.current.of : new Map<string, Size>();
    const of = new Map<string, Size>();
    const { shell: landed, from, speed } = landing.current ?? {};
    landing.current = null;
    for (const [id, node] of tiles.current) {
      const now = { w: node.offsetWidth, h: node.offsetHeight };
      of.set(id, now);
      const was = known.get(id);
      const shell = node.firstElementChild;
      if (!was || sameSize(was, now) || !(shell instanceof HTMLElement)) continue;
      if (id === pull.current?.id || shell === landed) continue;
      const [left = STILL, top = STILL, w = STILL, h = STILL] = whereabouts(shell) ?? [];
      stretch(shell, [
        left,
        top,
        { at: was.w - now.w + w.at, speed: w.speed },
        { at: was.h - now.h + h.at, speed: h.speed },
      ]);
    }
    sizes.current = { width, of };

    if (pull.current) placeShell(pull.current);
    if (landed && from && speed) land(landed, from, speed);
    if (keys.current) drag.reveal(keys.current.id);
  }, [places, order, drag]);

  // A generated card may be several screens below the voice dock. Reveal it once
  // on the device that created it without moving focus out of the editor.
  const revealed = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!receipt || revealed.current === receipt.id) return;
    const change = receipt.changes.find((c) => c.module === "app" && c.data?.created);
    if (!change) return;
    const node = tiles.current.get(change.label);
    if (!node) return;
    revealed.current = receipt.id;
    node.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [receipt, order]);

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
                onClick={(event) => {
                  if (onItself(event)) select(id);
                }}
                onDoubleClick={(event) => {
                  if (onItself(event)) open(id);
                }}
                onBlur={onCardBlur(id)}
                className={`group/card relative min-h-0 min-w-0 ${lifted ? "cursor-grabbing" : ""}`}
              >
                {/* What rises in the hand (`useDrag`), and stretches from its corner. */}
                <div
                  className={`@container relative h-full rounded-[14px] transition-shadow duration-(--duration-quick) ${
                    pulling === id ? "shadow-float" : ""
                  }`}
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
        onCreate={() => setBuilding(true)}
        onClose={() => setAdding(false)}
      />
      {building && (
        <Builder
          ports={catalog(doc)}
          dispatch={edit}
          close={() => setBuilding(false)}
          taken={(name) => !!kernel.find(name, doc)}
        />
      )}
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

/** A card whose corner is let go of glides from that frame into its place, at the hand's speed. */
function land(shell: HTMLElement, from: DOMRect, speed: { x: number; y: number }) {
  for (const key of ["position", "left", "top", "width", "height"] as const) shell.style[key] = "";
  const to = shell.parentElement?.getBoundingClientRect();
  if (!to) return;
  stretch(shell, [
    { at: from.left - to.left, speed: 0 },
    { at: from.top - to.top, speed: 0 },
    { at: from.width - to.width, speed: speed.x * 1000 },
    { at: from.height - to.height, speed: speed.y * 1000 },
  ]);
}

/**
 * Takes a card from another frame to its place's: how far from it its left and top edges, its
 * width and its height are, and how fast each one goes.
 */
function stretch(shell: HTMLElement, from: readonly Swing[]) {
  const place = shell.parentElement?.getBoundingClientRect();
  if (!place) return;
  halt(shell);
  shell.style.position = "absolute";
  glide(
    shell,
    "bouncy",
    from,
    ([left = 0, top = 0, wider = 0, taller = 0]) => ({
      left: `${left}px`,
      top: `${top}px`,
      width: `${place.width + wider}px`,
      height: `${place.height + taller}px`,
    }),
    () => {
      shell.style.position = "";
    },
  );
}

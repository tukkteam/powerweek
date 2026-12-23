"use client";

import { ChevronDown, Check, Pencil, Plus } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, type ReactNode } from "react";
import { MoreRow } from "@/components/app/fit-list";
import { useLocale } from "@/components/i18n/locale-provider";
import { buzz } from "@/lib/haptics";
import { useJustDone } from "@/lib/use-just-done";
import type { FuelMessages } from "./messages";
import type { Meal, MealOption, MealSlot, SlotPlan } from "./module";
import { INSET, useMealMotion } from "./motion";
import {
  BOARD_GAP,
  BUBBLE_GAP,
  BUBBLES_TOP,
  CAPSULE,
  GAP,
  GAP_LOW,
  HERO,
  LOW,
  STACK_BELOW,
  STACKED,
  type DayPlan,
  type SlotFacts,
  type SlotForm,
} from "./plan";

/** One slot of the day with everything the card draws of it. */
export interface MealState {
  slot: MealSlot;
  plan: SlotPlan;
  /** The option chosen for the day, if the slot offers some. */
  option: MealOption | null;
  eaten: boolean;
  /** When it is eaten, if someone said so. */
  time: string | undefined;
  facts: SlotFacts;
}

export interface DayActions {
  /** Show a slot's options, or put them away; opens the whole module where they do not fit. */
  toggle(slot: MealSlot): void;
  pick(slot: MealSlot, option: string | null): void;
  eat(slot: MealSlot, eaten: boolean): void;
  add(slot: MealSlot): void;
  edit(meal: Meal): void;
  editOptions(slot: MealSlot): void;
}

/**
 * The day's meals, each in a capsule of its own: its name, its dish and its tick, in the same
 * three columns all the way down. The one that is next is the one lit up, a little taller; eat
 * it and the light goes on to the one after. While it has options and none is chosen, the light
 * is an empty outline that asks, and the options hang under it as bubbles: choosing one makes it
 * the light. A meal with nothing planned is a faint outline to fill in.
 */
export function MealsDay({
  meals,
  plan,
  open,
  width,
  day,
  ticks,
  t,
  actions,
}: {
  meals: readonly MealState[];
  plan: DayPlan;
  open: MealSlot | null;
  /** The room it was planned for, in pixels. */
  width: number;
  day: string;
  /** Whether meals can be ticked off: not on a day to come. */
  ticks: boolean;
  t: FuelMessages;
  actions: DayActions;
}) {
  const root = useRef<HTMLDivElement>(null);
  const state = JSON.stringify([
    plan.layout,
    plan.shown,
    plan.inPlace && open,
    plan.bubbles,
    meals.map((meal) => [meal.option?.id, meal.eaten, meal.time, meal.facts.titles]),
  ]);
  const capture = useMealMotion(root, { state, day });

  // What was pressed may be gone after the change (an option, a tick that moved): the keyboard
  // goes on from the same meal.
  const follow = useRef<{ slot: MealSlot; to: "title" | "tick" } | null>(null);
  useLayoutEffect(() => {
    const target = follow.current;
    follow.current = null;
    if (!target || !root.current) return;
    if (root.current.contains(document.activeElement)) return;
    root.current
      .querySelector<HTMLElement>(`[data-slot="${target.slot}"] [data-focus="${target.to}"]`)
      ?.focus({ preventScroll: true });
  }, [state]);
  const act = useCallback(
    (slot: MealSlot, to: "title" | "tick", change: () => void) => {
      capture();
      follow.current = { slot, to };
      change();
    },
    [capture],
  );

  const board = plan.layout === "board";
  const low = plan.shown.some(({ form }) => form === "line");
  const shown = plan.shown.map(({ slot, form }) => ({
    form,
    meal: meals.find((meal) => meal.slot === slot)!,
  }));
  return (
    <div ref={root} className="relative shrink-0">
      <ol
        aria-label={t.name}
        className={board ? "grid auto-cols-fr grid-flow-col items-start" : "flex flex-col"}
        style={{ gap: board ? BOARD_GAP : low ? GAP_LOW : GAP }}
      >
        {shown.map(({ meal, form }) => (
          <li
            key={meal.slot}
            data-slot={meal.slot}
            data-chosen={meal.option?.id}
            // The lit one is under the others: on its way the light passes behind their words.
            className={`relative min-w-0 ${form === "hero" ? "" : "z-[1]"}`}
          >
            <Capsule
              meal={meal}
              form={form}
              open={form === "hero" && plan.inPlace && open === meal.slot}
              stacked={board || width < STACK_BELOW}
              low={low}
              t={t}
              ticks={ticks && !(low && width < TICKLESS)}
              plan={plan}
              actions={actions}
              act={act}
            />
          </li>
        ))}
        {plan.more > 0 && plan.tells ? (
          <li style={{ height: 36, marginTop: -(low ? GAP_LOW : GAP) }}>
            <MoreRow count={plan.more} />
          </li>
        ) : null}
      </ol>
      <div data-fx="" aria-hidden="true" className="pointer-events-none absolute inset-0 z-10" />
    </div>
  );
}

interface Parts {
  meal: MealState;
  t: FuelMessages;
  ticks: boolean;
  plan: DayPlan;
  actions: DayActions;
  act: (slot: MealSlot, to: "title" | "tick", change: () => void) => void;
}

const CLAMP = {
  1: "line-clamp-1",
  2: "line-clamp-2",
  3: "line-clamp-3",
  5: "line-clamp-5",
} as const;

/** Narrower than this, in pixels, a low capsule has no room for its tick: the dish matters more. */
const TICKLESS = 230;

/** How each state looks when it is not lit. */
const QUIET = {
  empty: "border-[1.5px] border-dashed border-tone/20",
  choose: "bg-tone/10",
  set: "bg-tone/10",
  eaten: "bg-tone/5",
} as const;

/** One meal: its name, its dish (or what it asks) and its tick; and its options, while open. */
function Capsule({
  meal,
  form,
  open,
  stacked,
  low,
  t,
  ticks,
  plan,
  actions,
  act,
}: Parts & {
  form: SlotForm;
  open: boolean;
  /** Its name above the dish instead of beside it. */
  stacked: boolean;
  /** Among low capsules: less room above and below, and no times. */
  low: boolean;
}) {
  const { dict } = useLocale();
  const { slot, facts, eaten } = meal;
  const lit = form === "hero";
  const line = form === "line";
  /** The light at full, with a dish in it, rather than an outline that asks. */
  const full = lit && facts.state === "set" && !open;
  const above = stacked && !line;
  const size = HERO[above ? "small" : "large"];
  const clamp = lit
    ? CLAMP[plan.lines]
    : line
      ? "line-clamp-1"
      : plan.layout === "board"
        ? "line-clamp-3"
        : "line-clamp-2";
  const type = lit
    ? `font-bold [font-stretch:106%] ${above ? "text-[1.03rem] leading-[20px]" : "text-[1.125rem] leading-[22px]"}`
    : `leading-[20px] ${line ? "text-[0.875rem]" : "text-[0.9375rem]"} ${eaten ? "text-ink-muted" : ""}`;
  const text = (words: string, main: boolean) => (
    <span
      data-part={main ? "title" : undefined}
      className={`w-fit max-w-full origin-top-left ${clamp} ${type}`}
    >
      {words}
    </span>
  );
  const note =
    full && facts.note && plan.note ? (
      <span className="type-caption block truncate leading-[20px] opacity-80">{facts.note}</span>
    ) : null;
  /** Everything beside the tick answers to a tap. */
  const press = `flex min-w-0 flex-1 items-center gap-2 self-stretch text-left ${
    lit ? "" : "transition-colors hover:text-tone"
  }`;

  let body: ReactNode;
  if (facts.state === "empty")
    body = (
      <button
        type="button"
        data-focus="title"
        onClick={() => actions.add(slot)}
        aria-label={t.addSlot(t.slots[slot])}
        className={`${press} text-ink-muted`}
      >
        {lit ? <span className="min-w-0 flex-1">{text(facts.asks, true)}</span> : null}
        <Plus
          size={lit ? 20 : 16}
          strokeWidth={2.2}
          aria-hidden="true"
          className={lit ? "mr-1 shrink-0" : "shrink-0"}
        />
      </button>
    );
  else if (facts.state === "choose" && !lit)
    body = (
      <button
        type="button"
        data-focus="title"
        onClick={() => act(slot, "title", () => actions.toggle(slot))}
        aria-label={`${t.slots[slot]}: ${t.options(facts.options.length)}`}
        className={press}
      >
        <span className="flex shrink-0 gap-[5px]" aria-hidden="true">
          {facts.options.map((option, index) => (
            <span
              key={index}
              data-dot=""
              className="size-2.5 rounded-full border-[1.5px] border-tone"
            />
          ))}
        </span>
        <span className="truncate text-[0.875rem] text-ink-muted">{t.toChoose}</span>
      </button>
    );
  else if (meal.plan.kind === "fixed")
    body = (
      <span
        className={`flex min-w-0 flex-1 self-stretch ${line ? "gap-2" : `flex-col justify-center ${lit ? "gap-1.5" : "gap-1"}`}`}
      >
        {meal.plan.meals.map((one, index) => (
          <button
            key={one.id}
            type="button"
            data-focus={index === 0 ? "title" : undefined}
            onClick={() => actions.edit(one)}
            aria-label={dict.app.editItem(one.title)}
            className={`min-w-0 text-left ${lit ? "" : "transition-colors hover:text-tone"} ${
              meal.facts.titles.length === 1 ? "flex flex-1 flex-col justify-center" : ""
            }`}
          >
            {text(one.title, index === 0)}
            {index === 0 ? note : null}
          </button>
        ))}
      </span>
    );
  else
    body = (
      <button
        type="button"
        data-focus="title"
        aria-expanded={lit && plan.inPlace ? open : undefined}
        onClick={() => act(slot, "title", () => actions.toggle(slot))}
        aria-label={`${t.slots[slot]}: ${
          facts.state === "set" && !open ? facts.titles.join(", ") : t.options(facts.options.length)
        }`}
        className={`${press} ${lit && !full ? "text-ink-muted" : ""}`}
      >
        <span className="min-w-0 flex-1">
          {text(!lit || full ? facts.titles.join(", ") : facts.asks, true)}
          {note}
        </span>
        {lit ? (
          <ChevronDown
            data-late="light"
            size={16}
            strokeWidth={2.6}
            aria-hidden="true"
            className={`shrink-0 transition-transform duration-(--duration-quick) ${
              open ? "rotate-180" : ""
            }`}
          />
        ) : null}
      </button>
    );

  const name = <MealLabel meal={meal} t={t} lit={lit} full={full} beside={!above} short={low} />;
  const edges = above ? STACKED : CAPSULE;
  const tight = line && stacked;
  return (
    <>
      <div
        className={`relative isolate flex items-center rounded-[22px] ${full ? "text-bg" : ""} ${
          lit ? "" : QUIET[eaten ? "eaten" : facts.state]
        }`}
        style={{
          gap: CAPSULE.gap,
          paddingLeft: tight ? 11 : edges.start,
          paddingRight: edges.end,
          paddingBlock: line ? 0 : lit ? size.pad : edges.pad,
          minHeight: plan.tile ?? (line ? LOW : lit ? (low ? undefined : size.least) : edges.least),
          height: line ? LOW : undefined,
        }}
      >
        {lit ? (
          <span
            data-part="light"
            aria-hidden="true"
            className={`absolute inset-0 -z-10 rounded-[22px] ${
              full ? "bg-tone" : "border-[1.5px] border-dashed border-tone/60 bg-tone/5"
            }`}
          />
        ) : null}
        {above ? (
          <span className="flex min-w-0 flex-1 flex-col" style={{ gap: STACKED.under }}>
            {name}
            <span className="flex min-h-5 min-w-0">{body}</span>
          </span>
        ) : (
          <>
            <span className="shrink-0" style={{ width: tight ? 62 : CAPSULE.name }}>
              {name}
            </span>
            {body}
          </>
        )}
        {facts.state === "set" && !open && ticks ? (
          <Tick meal={meal} act={act} actions={actions} lit={lit} low={low} />
        ) : null}
      </div>
      {open ? <Bubbles meal={meal} t={t} plan={plan} actions={actions} act={act} /> : null}
    </>
  );
}

/** A slot's options, to choose one for the day; then, quietly, edit them or take a choice back. */
function Bubbles({ meal, t, plan, actions, act }: Omit<Parts, "ticks">) {
  const { slot, option: chosen, facts } = meal;
  if (meal.plan.kind !== "options") return null;
  const tool =
    "inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-semibold text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink";
  return (
    <div style={{ paddingTop: BUBBLES_TOP }}>
      <div
        role="radiogroup"
        aria-label={t.slots[slot]}
        className={`flex items-start ${plan.bubbles === "stack" ? "flex-col" : "flex-wrap"}`}
        style={{ gap: BUBBLE_GAP }}
      >
        {meal.plan.options.map((option) => {
          const on = option.id === chosen?.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t.pickLabel(option.title)}
              title={option.note}
              data-bubble={option.id}
              onClick={() => act(slot, "title", () => actions.pick(slot, option.id))}
              className={`min-h-[42px] max-w-full rounded-[26px] border-[1.5px] text-left text-[0.9375rem] leading-[20px] transition-colors ${
                on
                  ? "border-tone bg-tone font-semibold text-bg"
                  : "border-tone/45 bg-tone/5 hover:border-tone hover:bg-tone/15"
              }`}
              style={{ paddingInline: INSET.x - 1.5, paddingBlock: INSET.y - 2 }}
            >
              <span className="line-clamp-2">{option.title}</span>
            </button>
          );
        })}
      </div>
      <div
        data-late="options"
        className="-ml-1 flex items-center"
        style={{ marginTop: BUBBLE_GAP }}
      >
        <button type="button" onClick={() => actions.editOptions(slot)} className={tool}>
          <Pencil size={14} strokeWidth={2} aria-hidden="true" />
          {t.editOptions}
        </button>
        {facts.chosen ? (
          <button
            type="button"
            onClick={() => act(slot, "title", () => actions.pick(slot, null))}
            className={tool}
          >
            {t.unpick}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A meal's name, and its time only when someone gave it one. */
function MealLabel({
  meal,
  t,
  lit,
  full,
  beside,
  short,
}: {
  meal: MealState;
  t: FuelMessages;
  lit: boolean;
  full: boolean;
  /** In its own column: the time goes under the name rather than after it. */
  beside: boolean;
  /** No room for the time. */
  short: boolean;
}) {
  return (
    <span
      data-part="label"
      className={`type-label flex min-w-0 ${beside ? "flex-col gap-y-0.5" : "h-4 items-center gap-x-1.5"} ${
        full ? "text-bg/80" : lit ? "text-tone" : "text-ink-muted"
      }`}
    >
      <span className="truncate">{t.slots[meal.slot]}</span>
      {meal.time && !short ? (
        <span className="tracking-normal tabular-nums opacity-80">{meal.time}</span>
      ) : null}
    </span>
  );
}

/** Eaten, or not yet. The same size and the same column in every capsule. */
function Tick({
  meal,
  actions,
  act,
  lit,
  low,
}: Pick<Parts, "meal" | "actions" | "act"> & { lit: boolean; low: boolean }) {
  const { dict } = useLocale();
  const { slot, eaten, facts } = meal;
  const just = useJustDone(eaten);
  const name = facts.titles.join(", ");
  return (
    <button
      type="button"
      role="checkbox"
      data-focus="tick"
      data-late="light"
      aria-checked={eaten}
      aria-label={eaten ? dict.app.markUndone(name) : dict.app.markDone(name)}
      onClick={() => {
        if (!eaten) buzz("done");
        act(slot, "tick", () => actions.eat(slot, !eaten));
      }}
      // A finger's worth of button around a small circle.
      className={`relative flex shrink-0 items-center justify-center self-center before:absolute before:-inset-x-2 before:content-[''] ${
        low ? "h-[30px] before:inset-y-0" : "h-8 before:-inset-y-1.5"
      }`}
      style={{ width: CAPSULE.tick }}
    >
      <span
        className={`flex items-center justify-center rounded-full border-2 transition-colors ${
          low ? "size-5" : "size-6"
        } ${
          lit
            ? eaten
              ? "border-bg bg-bg text-tone"
              : "border-bg/65 text-bg"
            : eaten
              ? "border-tone bg-tone text-bg"
              : "border-tone/55"
        }`}
      >
        {eaten ? (
          <Check
            size={low ? 12 : 14}
            strokeWidth={3}
            aria-hidden="true"
            className={just ? "pw-pop" : undefined}
          />
        ) : null}
      </span>
    </button>
  );
}

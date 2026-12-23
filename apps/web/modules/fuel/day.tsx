"use client";

import { ChevronDown, Check, Pencil, Plus } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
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
  boardColumns,
  gapAfter,
  HERO,
  LABEL,
  STACK_BELOW,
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
 * The day's meals. The one that is next is large, its dish inside the bar; while it has options
 * and none is chosen, the bar is an empty outline that asks, and the options hang under it as
 * bubbles. Choosing one makes it the bar. Every other meal is a quiet row under a thin bar:
 * dashed with nothing decided, faint once decided, full once eaten.
 */
export function MealsDay({
  meals,
  plan,
  hero,
  open,
  width,
  day,
  ticks,
  t,
  actions,
}: {
  meals: readonly MealState[];
  plan: DayPlan;
  hero: MealSlot | null;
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

  const columns = plan.layout === "board" ? boardColumns(width, hero) : null;
  const shown = plan.shown.map(({ slot, form }) => ({
    form,
    meal: meals.find((meal) => meal.slot === slot)!,
  }));
  const parts = { t, ticks, plan, actions, act };
  return (
    <div ref={root} className="relative shrink-0">
      <ol
        aria-label={t.name}
        className={columns ? "grid items-start" : "flex flex-col"}
        style={
          columns
            ? {
                columnGap: BOARD_GAP,
                gridTemplateColumns: shown.map(({ meal }) => `${columns[meal.slot]}px`).join(" "),
              }
            : undefined
        }
      >
        {shown.map(({ meal, form }, index) => (
          <li
            key={meal.slot}
            data-slot={meal.slot}
            data-chosen={meal.option?.id}
            className="relative min-w-0"
            style={
              !columns && index > 0
                ? { marginTop: gapAfter(shown[index - 1]!.form, form) }
                : undefined
            }
          >
            {form === "hero" ? (
              <Hero {...parts} meal={meal} open={plan.inPlace && open === meal.slot} />
            ) : (
              <Quiet
                {...parts}
                meal={meal}
                form={form}
                stacked={Boolean(columns) || width < STACK_BELOW}
                narrow={width < TICKLESS}
              />
            )}
          </li>
        ))}
        {plan.more > 0 && plan.tells ? (
          <li style={{ height: 36, marginTop: shown.at(-1)?.form === "hero" ? BUBBLE_GAP : 0 }}>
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

/** The meal that is next (or open): its name, the bar with its dish in it, and its options. */
function Hero({ meal, open, t, ticks, plan, actions, act }: Parts & { open: boolean }) {
  const { dict } = useLocale();
  const { slot, facts } = meal;
  const full = facts.state === "set" && !open;
  const size = HERO[plan.size];
  const dish =
    plan.size === "large" ? "text-[1.5625rem] leading-[28px]" : "text-[1.125rem] leading-[22px]";
  const title = `[font-stretch:112%] font-extrabold tracking-[-0.01em] ${dish}`;
  const text = (words: string, main: boolean) => (
    <span
      data-part={main ? "title" : undefined}
      className={`w-fit origin-top-left ${CLAMP[plan.lines]} ${title}`}
    >
      {words}
    </span>
  );
  return (
    <>
      <MealLabel meal={meal} t={t} tone className="flex items-start" style={{ height: LABEL }} />
      <div
        className="relative flex items-center gap-1 rounded-[26px]"
        style={{ minHeight: size.least, paddingLeft: size.side - 10 }}
      >
        <span
          data-part="fill"
          aria-hidden="true"
          className={`absolute inset-0 rounded-[26px] ${
            full ? "bg-tone" : "border-[1.5px] border-dashed border-tone/60 bg-tone/5"
          }`}
        />
        {facts.state === "set" && meal.plan.kind === "fixed" ? (
          <span
            className="relative flex min-w-0 flex-1 flex-col gap-1.5 text-bg"
            style={{ paddingBlock: size.pad }}
          >
            {meal.plan.meals.map((one, index) => (
              <button
                key={one.id}
                type="button"
                data-focus={index === 0 ? "title" : undefined}
                onClick={() => actions.edit(one)}
                aria-label={dict.app.editItem(one.title)}
                className="min-w-0 text-left"
              >
                {text(one.title, index === 0)}
                {index === 0 && facts.note && plan.note ? (
                  <span className="type-caption block truncate leading-[20px] opacity-80">
                    {facts.note}
                  </span>
                ) : null}
              </button>
            ))}
          </span>
        ) : (
          <button
            type="button"
            data-focus="title"
            aria-expanded={facts.options.length > 0 && plan.inPlace ? open : undefined}
            onClick={() =>
              facts.state === "empty"
                ? actions.add(slot)
                : act(slot, "title", () => actions.toggle(slot))
            }
            aria-label={
              facts.state === "empty"
                ? t.addSlot(t.slots[slot])
                : `${t.slots[slot]}: ${full ? facts.titles.join(", ") : t.options(facts.options.length)}`
            }
            className={`relative flex min-w-0 flex-1 items-center gap-2 text-left ${full ? "text-bg" : "text-ink-muted"}`}
            style={{ paddingBlock: size.pad, minHeight: size.least }}
          >
            <span className="min-w-0 flex-1">
              {text(full ? facts.titles.join(", ") : facts.asks, true)}
              {full && facts.note && plan.note ? (
                <span className="type-caption block truncate leading-[20px] opacity-80">
                  {facts.note}
                </span>
              ) : null}
            </span>
            {facts.state === "empty" ? (
              <Plus size={20} strokeWidth={2.4} className="mr-3 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown
                data-late="bar"
                size={16}
                strokeWidth={2.6}
                aria-hidden="true"
                className={`shrink-0 transition-transform duration-(--duration-quick) ${
                  open ? "rotate-180" : ""
                } ${full && ticks ? "" : "mr-4"}`}
              />
            )}
          </button>
        )}
        {full && ticks ? (
          <Tick meal={meal} act={act} actions={actions} onTone small={plan.size === "small"} />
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
    <div className="pt-3">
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

/** Narrower than this, in pixels, a line has no room for its tick: the dish matters more. */
const TICKLESS = 230;

/** Any other meal: a thin bar that says how far it has got, its name, its dish and its tick. */
function Quiet({
  meal,
  form,
  stacked,
  narrow,
  t,
  ticks,
  plan,
  actions,
  act,
}: Parts & { form: SlotForm; stacked: boolean; narrow: boolean }) {
  const { dict } = useLocale();
  const { slot, facts, eaten } = meal;
  const line = form === "line";
  const clamp = line ? "truncate" : plan.layout === "board" ? "line-clamp-3" : "line-clamp-2";
  const words = `w-fit max-w-full origin-top-left text-[0.9375rem] leading-[21px] ${clamp} ${
    eaten ? "text-ink-muted" : ""
  }`;
  const press = "min-w-0 rounded-[8px] text-left hover:text-tone transition-colors";
  let body: ReactNode;
  if (facts.state === "empty")
    body = (
      <button
        type="button"
        onClick={() => actions.add(slot)}
        aria-label={t.addSlot(t.slots[slot])}
        className={`${press} flex h-[30px] items-center text-ink-muted ${line ? "flex-1" : ""}`}
      >
        <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
      </button>
    );
  else if (facts.state === "choose")
    body = (
      <button
        type="button"
        data-focus="title"
        onClick={() => act(slot, "title", () => actions.toggle(slot))}
        aria-label={`${t.slots[slot]}: ${t.options(facts.options.length)}`}
        className={`${press} flex h-[30px] flex-1 items-center gap-2`}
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
      <span className={`flex min-w-0 flex-1 ${line ? "gap-2" : "flex-col gap-1"}`}>
        {meal.plan.meals.map((one, index) => (
          <button
            key={one.id}
            type="button"
            data-focus={index === 0 ? "title" : undefined}
            onClick={() => actions.edit(one)}
            aria-label={dict.app.editItem(one.title)}
            className={press}
          >
            <span data-part={index === 0 ? "title" : undefined} className={`${words} block`}>
              {one.title}
            </span>
          </button>
        ))}
      </span>
    );
  else
    body = (
      <button
        type="button"
        data-focus="title"
        onClick={() => act(slot, "title", () => actions.toggle(slot))}
        aria-label={`${t.slots[slot]}: ${facts.titles.join(", ")}`}
        className={`${press} flex-1`}
      >
        <span data-part="title" className={`${words} block`}>
          {facts.titles.join(", ")}
        </span>
      </button>
    );
  const tick =
    facts.state === "set" && ticks ? <Tick meal={meal} act={act} actions={actions} small /> : null;
  const fill = (
    <span
      data-part="fill"
      aria-hidden="true"
      className={`absolute inset-0 rounded-full ${
        facts.state === "set"
          ? eaten
            ? "bg-tone"
            : "bg-tone/45"
          : line
            ? "bg-tone/20"
            : `bg-[repeating-linear-gradient(90deg,var(--tone)_0_5px,transparent_5px_10px)] ${
                facts.state === "choose" ? "opacity-50" : "opacity-25"
              }`
      }`}
    />
  );
  if (line)
    return (
      <div className="flex h-9 items-center gap-2.5">
        <span className="relative block h-4 w-[3px] shrink-0">{fill}</span>
        <MealLabel
          meal={meal}
          t={t}
          className={`shrink-0 truncate ${narrow ? "w-16" : "w-[76px]"}`}
          short
        />
        {body}
        {narrow ? null : tick}
      </div>
    );
  return (
    <>
      <span className="relative mb-[9px] block h-1">{fill}</span>
      {stacked ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1">
          <MealLabel meal={meal} t={t} className="flex h-[18px] items-start" />
          <span className="row-span-2 -mt-2 -mr-2 min-w-0">{tick}</span>
          <span className="col-start-1 flex min-w-0">{body}</span>
        </div>
      ) : (
        <div className="flex min-h-[30px] items-center gap-2">
          <MealLabel meal={meal} t={t} className="w-[104px] shrink-0" under />
          {body}
          <span className="-my-1.5 -mr-1.5 shrink-0">{tick}</span>
        </div>
      )}
    </>
  );
}

/** A meal's name, and its time only when someone gave it one. */
function MealLabel({
  meal,
  t,
  tone = false,
  under = false,
  short = false,
  className = "",
  style,
}: {
  meal: MealState;
  t: FuelMessages;
  /** In the module's colour: the meal that is next. */
  tone?: boolean;
  /** The time below the name rather than after it. */
  under?: boolean;
  /** No room for the time. */
  short?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={className} style={style}>
      <span
        data-part="label"
        className={`type-label max-w-full gap-x-1.5 truncate ${under ? "flex flex-col gap-y-1" : "flex"} ${
          tone ? "text-tone" : "text-ink-muted"
        }`}
      >
        <span className="truncate">{t.slots[meal.slot]}</span>
        {meal.time && !short ? (
          <span className="tracking-normal tabular-nums opacity-80">{meal.time}</span>
        ) : null}
      </span>
    </div>
  );
}

/** Eaten, or not yet. */
function Tick({
  meal,
  actions,
  act,
  onTone = false,
  small,
}: Pick<Parts, "meal" | "actions" | "act"> & { onTone?: boolean; small: boolean }) {
  const { dict } = useLocale();
  const { slot, eaten, facts } = meal;
  const just = useJustDone(eaten);
  const name = facts.titles.join(", ");
  return (
    <button
      type="button"
      role="checkbox"
      data-focus="tick"
      data-late="bar"
      aria-checked={eaten}
      aria-label={eaten ? dict.app.markUndone(name) : dict.app.markDone(name)}
      onClick={() => {
        if (!eaten) buzz("done");
        act(slot, "tick", () => actions.eat(slot, !eaten));
      }}
      className={`relative flex shrink-0 items-center justify-center ${small ? "size-10" : "mr-1 size-11"}`}
    >
      <span
        className={`flex items-center justify-center rounded-full border-2 transition-colors ${
          onTone ? (small ? "size-6" : "size-7") : "size-[22px]"
        } ${
          onTone
            ? eaten
              ? "border-bg bg-bg text-tone"
              : "border-bg/70 text-bg"
            : eaten
              ? "border-tone bg-tone text-bg"
              : "border-tone/50"
        }`}
      >
        {eaten ? (
          <Check
            size={onTone && !small ? 16 : 13}
            strokeWidth={3}
            aria-hidden="true"
            className={just ? "pw-pop" : undefined}
          />
        ) : null}
      </span>
    </button>
  );
}

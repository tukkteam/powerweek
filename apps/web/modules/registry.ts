import {
  MAX_LAYOUT,
  bottomOf,
  newId,
  type ApplyOptions,
  type ApplyResult,
  type Doc,
  type Json,
  type Kernel,
  type Operation,
  type RejectionReason,
  type SystemOperationSpec,
} from "@tukkteam/modules";
import { DAY_KEYS, type AnyWeekModule, type DayKey } from "@tukkteam/modules/week";
import { locales } from "@/lib/i18n/config";
import {
  Create,
  isCustom,
  MAX_CUSTOM,
  PREFIX,
  StateSchema,
  type Definition,
  type State,
} from "./custom/definition";
import { customModule } from "./custom/module";
import { emptyFeed, type Feed } from "./custom/program";
import { mealSlots, MEAL_SLOTS, pickKey } from "./fuel/module";
import { agenda, createAppKernel, fuel, kernel, train } from "./index";
import { upgradeV1 } from "./legacy/plan-v1";

type ReadPick = (day: DayKey, key: string) => Json | undefined;

/** Host-owned, read-only adapters. No module can import or mutate another module. */
export function sourceFeed(doc: Doc, source: State["source"], pick?: ReadPick): Feed {
  const events: Feed["events"] = [];
  const pending: DayKey[] = [];
  if (source === "meals") {
    const meals = kernel.state(doc, fuel);
    for (const day of DAY_KEYS) {
      const slots = mealSlots(meals, day);
      for (const slot of MEAL_SLOTS) {
        const plan = slots[slot];
        if (plan.kind === "fixed") for (const { title } of plan.meals) events.push({ day, title });
        if (plan.kind === "options") {
          const chosen = plan.options.find((o) => o.id === pick?.(day, pickKey(slot)));
          if (chosen) events.push({ day, title: chosen.title });
          else pending.push(day);
        }
      }
    }
  } else if (source === "agenda") {
    const eventsByDay = kernel.state(doc, agenda).days;
    for (const day of DAY_KEYS)
      for (const { title } of eventsByDay[day]) events.push({ day, title });
  } else if (source === "training") {
    const workouts = kernel.state(doc, train).days;
    for (const day of DAY_KEYS) {
      const workout = workouts[day];
      if (workout) events.push({ day, title: workout.title });
    }
  }
  return { events, pending };
}

type Registry = Kernel<AnyWeekModule>;
const cache = new WeakMap<Doc["modules"], Registry>();
export const canCreate = (doc: Doc) =>
  Object.keys(doc.modules).filter(isCustom).length < MAX_CUSTOM;

/** Bind only this person's own definitions. Other versions and broken definitions are
 * preserved as unknown modules. Panel projections share the same frozen modules object. */
export function kernelFor(doc?: Doc, pick?: ReadPick): Registry {
  if (!doc?.modules) return kernel;
  const cached = cache.get(doc.modules);
  if (cached && !pick) return cached;
  const extra: AnyWeekModule[] = [];
  for (const [id, entry] of Object.entries(doc.modules)) {
    if (!isCustom(id) || entry.v !== 1) continue;
    if (extra.length === MAX_CUSTOM) break;
    const parsed = StateSchema.safeParse(entry.data);
    if (!parsed.success) continue;
    const data = parsed.data;
    const feed = data.source ? sourceFeed(doc, data.source, pick) : emptyFeed;
    extra.push(customModule(id, data, feed));
  }
  const registry = extra.length
    ? createAppKernel<AnyWeekModule>({
        modules: [...kernel.modules, ...extra],
        locales,
        upgrade: upgradeV1,
      })
    : kernel;
  if (!pick && Object.isFrozen(doc.modules)) cache.set(doc.modules, registry);
  return registry;
}

/** A create is exactly one operation and one revision. Pre-register a candidate only for this
 * application so the kernel owns opening, validating, placing and rolling back its data. */
export function applyPlan(
  doc: Doc,
  operations: readonly Operation[],
  options: ApplyOptions = {},
): ApplyResult {
  const current = kernelFor(doc);
  const op = "modules.create";
  if (!operations.some((o) => o.op === op)) return current.apply(doc, operations, options);
  const reject = (reason: RejectionReason): ApplyResult => ({
    doc,
    changes: [],
    rejected: [{ index: 0, op, reason }],
  });
  const parsed = Create.safeParse(operations[0]);
  if (operations.length !== 1 || !parsed.success) return reject("invalid");
  const { definition } = parsed.data;
  if (!canCreate(doc)) return reject("limit");
  if (Object.values(definition.name).some((name) => current.find(name, doc)))
    return reject("conflict");
  const make = options.newId ?? newId;
  const id = PREFIX + make();
  if (!isCustom(id) || doc.modules[id] || doc.looks?.[id]) return reject("conflict");
  const initial = StateSchema.safeParse({
    ...definition,
    items: definition.items.map((item) => ({ ...item, id: make() })),
  });
  if (!initial.success) return reject("invalid");
  const candidate = customModule(id, initial.data);
  const create: SystemOperationSpec<AnyWeekModule, { definition: Definition }> = {
    input: Create.omit({ op: true }),
    examples: [{ fields: { definition } }],
    apply(plan, _, ctx) {
      const panels = [plan.layout, ...Object.values(plan.layouts ?? {})];
      if (panels.some((p) => p.length >= MAX_LAYOUT)) return "limit";
      if (panels.some((p) => p.some((box) => box.module === id))) return "conflict";
      if (!ctx.open(id)) return "invalid";
      for (const panel of panels)
        panel.push({ module: id, x: 0, y: bottomOf(panel), ...ctx.sizeOf(id) });
      ctx.change({ kind: "add", scope: "app", module: "app", label: id, data: { created: true } });
    },
  };
  return createAppKernel<AnyWeekModule>({
    modules: [...current.modules, candidate],
    locales,
    system: { [op]: create },
  }).apply(doc, operations, options);
}

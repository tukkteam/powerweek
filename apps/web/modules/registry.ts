import {
  MAX_LAYOUT,
  bottomOf,
  newId,
  type ApplyOptions,
  type ApplyResult,
  type Doc,
  type Kernel,
  type Operation,
  type RejectionReason,
  type SystemOperationSpec,
} from "@tukkteam/modules";
import { type AnyWeekModule } from "@tukkteam/modules/week";
import { locales } from "@/lib/i18n/config";
import {
  Create,
  Start,
  isCustom,
  MAX_CUSTOM,
  PREFIX,
  StateSchema,
  type Definition,
} from "./custom/definition";
import { customModule } from "./custom/module";
import { bindFeeds, definitions, graph, type ReadFact } from "./connections";
import { createAppKernel, kernel } from "./index";
import { upgradeV1 } from "./legacy/plan-v1";
export { sourceFeed } from "./connections";

type Registry = Kernel<AnyWeekModule>;
const cache = new WeakMap<Doc, Registry>();
export const canCreate = (doc: Doc) =>
  Object.keys(doc.modules).filter(isCustom).length < MAX_CUSTOM;

/** Bind only this person's own definitions. Other versions and broken definitions are
 * preserved as unknown modules. Live projections are never shared across snapshots. */
export function kernelFor(doc?: Doc, read?: ReadFact): Registry {
  if (!doc?.modules) return kernel;
  const cached = cache.get(doc);
  if (cached && !read) return cached;
  const defs = definitions(doc);
  if (!defs.size) return kernel;
  const feeds = bindFeeds(doc, read, defs);
  const extra = [...defs].map(([id, data]) => customModule(id, data, feeds.get(id)));
  const registry = createAppKernel<AnyWeekModule>({
    modules: [...kernel.modules, ...extra],
    locales,
    upgrade: upgradeV1,
  });
  if (!read && Object.isFrozen(doc)) cache.set(doc, registry);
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
  const op = operations.find((o) => o.op === "modules.create" || o.op === "modules.start")?.op;
  if (!op) {
    const result = current.apply(doc, operations, options);
    if (result.doc === doc || !operations.some((o) => isCustom(o.op.split(".")[0]!))) return result;
    if (result.rejected.some((r) => r.reason !== "noop"))
      return {
        doc,
        changes: [],
        rejected: operations.map(
          ({ op }, index) =>
            result.rejected.find((r) => r.index === index) ?? {
              index,
              op,
              reason: "conflict" as const,
            },
        ),
      };
    const after = graph(result.doc).errors;
    if (!after.size) return result;
    const before = graph(doc).errors;
    for (const [id, rows] of after) {
      if ([...rows].some((row) => !before.get(id)?.has(row))) {
        // Reject the whole edit when it would create a cycle or orphan a pinned input.
        return {
          doc,
          changes: [],
          rejected: operations.map(({ op }, index) => ({ index, op, reason: "conflict" as const })),
        };
      }
    }
    return result;
  }
  const reject = (reason: RejectionReason): ApplyResult => ({
    doc,
    changes: [],
    rejected: [{ index: 0, op, reason }],
  });
  const schema = op === "modules.start" ? Start : Create;
  const parsed = schema.safeParse(operations[0]);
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
  const defs = definitions(doc);
  defs.set(id, initial.data);
  if (graph(doc, defs).errors.has(id)) return reject("not_found");
  const candidate = customModule(id, initial.data);
  const create: SystemOperationSpec<AnyWeekModule, { definition: Definition }> = {
    input: schema.omit({ op: true }),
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

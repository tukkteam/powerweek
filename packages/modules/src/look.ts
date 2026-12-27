import { z } from "zod";
import { MAX_NAME, type Doc } from "./doc";
import { sameText } from "./fields";
import type { SystemContext, SystemOperationSpec } from "./kernel";
import type { AnyInput, AnyModule, ModuleId, ModuleMessages, PromptExample } from "./module";

/**
 * How a person sees a module: its name, its icon, its colour and what its card has behind it. A
 * module comes with the first three (`messages.name`, `icon`, `tone`) and a plain card; a person
 * can change any of them for their plan, and the module's definition stays as it is. Hosts draw a
 * module from its look, never from its definition, so a change shows everywhere at once.
 */
export interface Look {
  name: string;
  /** Icon name from the host icon set. */
  icon: string;
  /** Tone name from the host palette. */
  tone: string;
  /** Name of a background from the host palette; null for a plain card, as every module comes. */
  background: string | null;
}

/** What a person changed of a module's look. What is left out is as the module comes. */
export type OwnLook = Partial<Record<keyof Look, string>>;

/** What a look can be made of: the names of the host's tones, icons and backgrounds. */
export interface Palette {
  tones: readonly string[];
  icons: readonly string[];
  backgrounds: readonly string[];
}

const PARTS = ["name", "tone", "icon", "background"] as const;

/** What the person changed of a module, never something inherited from Object. */
export function ownLook(doc: Pick<Doc, "looks"> | undefined, id: ModuleId): OwnLook {
  return doc?.looks && Object.hasOwn(doc.looks, id) ? doc.looks[id]! : {};
}

/**
 * Whether a name is another module's. What a module comes with (its id, its name in every
 * language) stays its own while it goes by another one: it can always go back, and a name never
 * means two modules. One the person gave is not free either, even to a module this build does
 * not have.
 */
function taken<M extends AnyModule>(
  doc: Doc,
  id: ModuleId,
  name: string,
  ctx: SystemContext<M>,
): boolean {
  const come = ctx.modules
    .filter((other) => other.id !== id)
    .flatMap((other) => [
      other.id,
      ...Object.values(other.messages as Record<string, ModuleMessages>).map((t) => t.name),
    ]);
  const given = Object.entries(doc.looks ?? {})
    .filter(([other]) => other !== id)
    .flatMap(([other, look]) => [other, look.name ?? other]);
  return [...come, ...given].some((theirs) => sameText(name, theirs));
}

const reference = z.string().trim().min(1).max(64);

/** Blank means "as it comes", like null; spaces and line breaks inside are one space. */
const name = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  return value.replace(/\s+/g, " ").trim() || null;
}, z.string().min(1).max(MAX_NAME).nullable().optional());

/** One of the host's names; null means "as it comes". */
const oneOf = (names: readonly string[]) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toLowerCase() || null : value),
    z
      .string()
      .refine((value) => names.includes(value))
      .nullable()
      .optional(),
  );

/**
 * Operations on how a person sees a module. Like the screen, it is part of the document: changed
 * by hand or by voice, with a line in the receipt and undone like anything else. A module does
 * not need to be on screen, and changing how it looks does not put it there.
 */
export function lookOperations<M extends AnyModule>(
  palette: Palette,
): Record<string, SystemOperationSpec<M, AnyInput>> {
  /** Leave a module with this look, if it is another one, and say so in the receipt. */
  const wear = (doc: Doc, module: M, next: OwnLook, ctx: SystemContext<M>) => {
    const { name } = next;
    if (name !== undefined && name !== ownLook(doc, module.id).name)
      if (taken(doc, module.id, name, ctx)) return "conflict";
    const was = ctx.look(module.id);
    const looks = { ...doc.looks };
    if (Object.keys(next).length > 0) looks[module.id] = next;
    else delete looks[module.id];
    if (Object.keys(looks).length > 0) doc.looks = looks;
    else delete doc.looks;
    const is = ctx.look(module.id);
    const changed = PARTS.filter((part) => was[part] !== is[part]);
    // Nothing anyone would see is no change: the name it comes with in this language, which it
    // had been given in another.
    if (changed.length === 0) return "noop";
    const only = (look: Look) => Object.fromEntries(changed.map((part) => [part, look[part]]));
    ctx.change({
      kind: "update",
      module: "app",
      scope: "app",
      label: module.id,
      // Both sides, so the line stays true whatever is changed after it.
      data: { look: only(is), was: only(was), plain: Object.keys(next).length === 0 },
    });
  };

  const { tones, icons, backgrounds } = palette;
  const examples: PromptExample[] = [
    {
      fields: { module: "<module id>", name: "Gym" },
      hint: `the user's own name for a module, at most ${MAX_NAME} characters; null gives it back the one it came with`,
    },
  ];
  if (tones.length > 0)
    examples.push({
      fields: { module: "<module id>", tone: tones[0] },
      hint: `its colour: one of ${tones.join(", ")}`,
    });
  if (icons.length > 0)
    examples.push({
      fields: { module: "<module id>", icon: icons[0] },
      hint: `its icon: one of ${icons.join(", ")}`,
    });
  if (backgrounds.length > 0)
    examples.push({
      fields: { module: "<module id>", background: backgrounds[0] },
      hint: `what its card has behind it: one of ${backgrounds.join(", ")}; null for none`,
    });

  const set: SystemOperationSpec<M, { module: string } & { [part in keyof Look]?: string | null }> =
    {
      input: z.object({
        module: reference,
        name,
        tone: oneOf(tones),
        icon: oneOf(icons),
        background: oneOf(backgrounds),
      }),
      examples,
      apply(doc, input, ctx) {
        const module = ctx.find(input.module);
        if (!module) return "not_found";
        if (PARTS.every((part) => input[part] === undefined)) return "invalid";
        const comes: Look = {
          name: ctx.messages(module).name,
          tone: module.tone,
          icon: module.icon,
          background: null,
        };
        const next: OwnLook = { ...ownLook(doc, module.id) };
        for (const part of PARTS) {
          const wanted = input[part];
          if (wanted === undefined) continue;
          // As it comes is nothing to keep.
          if (wanted === null || wanted === comes[part]) delete next[part];
          else next[part] = wanted;
        }
        return wear(doc, module, next, ctx);
      },
    };

  const reset: SystemOperationSpec<M, { module: string }> = {
    input: z.object({ module: reference }),
    examples: [
      {
        fields: { module: "<module id>" },
        hint: `back to the name, colour and icon the module came with${
          backgrounds.length > 0 ? ", and no background" : ""
        }`,
      },
    ],
    apply(doc, input, ctx) {
      const module = ctx.find(input.module);
      if (!module) return "not_found";
      return wear(doc, module, {}, ctx);
    },
  };

  return { "look.set": set, "look.reset": reset };
}

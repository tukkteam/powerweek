import { describe, expect, it } from "vitest";
import {
  MAX_NAME,
  isOnScreen,
  layoutIds,
  systemPrompt,
  userPrompt,
  type Doc,
  type Operation,
} from "../src";
import { checkModule } from "../src/testing";
import { createWeekKernel } from "../src/week";
import { note, tasks } from "./toy";

const locales = ["es", "en"] as const;
const palette = {
  tones: ["blue", "rose", "sand"],
  icons: ["list", "file", "leaf"],
  backgrounds: ["dots", "waves"],
};
const kernel = createWeekKernel({ modules: [tasks, note], locales, palette });
const start = kernel.empty(["tasks", "note"]);

const run = (doc: Doc, ...operations: Operation[]) => kernel.apply(doc, operations, { lang: "es" });
/** Why an operation was refused; undefined when it applied. */
const refused = (doc: Doc, operation: Operation) => run(doc, operation).rejected[0]?.reason;

describe("how a person sees a module", () => {
  it("is how the module comes until they change it", () => {
    expect(kernel.look("tasks", start, "es")).toEqual({
      name: "Tareas",
      tone: "blue",
      icon: "list",
      background: null,
    });
    expect(kernel.look("tasks", start, "en").name).toBe("Tasks");
    expect(start.looks).toBeUndefined();
    // Nobody's module: its id, and nothing to draw it with.
    expect(kernel.look("gone", start, "es")).toEqual({
      name: "gone",
      tone: "",
      icon: "",
      background: null,
    });
  });

  it("keeps the name, the colour and the icon they choose, in every language", () => {
    const { doc, changes, rejected } = run(
      start,
      { op: "look.set", module: "tasks", name: "  Cosas   de casa " },
      { op: "look.set", module: "Nota", tone: "Rose", icon: "leaf" },
    );
    expect(rejected).toEqual([]);
    expect(doc.looks).toEqual({
      tasks: { name: "Cosas de casa" },
      note: { tone: "rose", icon: "leaf" },
    });
    expect(kernel.look("tasks", doc, "es").name).toBe("Cosas de casa");
    expect(kernel.look("tasks", doc, "en").name).toBe("Cosas de casa");
    expect(kernel.look("note", doc, "en")).toMatchObject({ tone: "rose", icon: "leaf" });
    // One line for each, with both sides of what changed and nothing else.
    expect(changes).toEqual([
      {
        kind: "update",
        module: "app",
        scope: "app",
        label: "tasks",
        data: { look: { name: "Cosas de casa" }, was: { name: "Tareas" }, plain: false },
      },
      {
        kind: "update",
        module: "app",
        scope: "app",
        label: "note",
        data: {
          look: { tone: "rose", icon: "leaf" },
          was: { tone: note.tone, icon: note.icon },
          plain: false,
        },
      },
    ]);
  });

  it("keeps the background they choose, and null takes it away", () => {
    const dots = run(start, { op: "look.set", module: "tasks", background: "Dots" });
    expect(dots.doc.looks).toEqual({ tasks: { background: "dots" } });
    expect(kernel.look("tasks", dots.doc, "es").background).toBe("dots");
    // A module comes without one, and the line in the receipt says so.
    expect(dots.changes[0]!.data).toEqual({
      look: { background: "dots" },
      was: { background: null },
      plain: false,
    });
    const pink = run(dots.doc, { op: "look.set", module: "tasks", tone: "rose" }).doc;
    expect(pink.looks).toEqual({ tasks: { background: "dots", tone: "rose" } });
    const none = run(pink, { op: "look.set", module: "tasks", background: null });
    expect(none.doc.looks).toEqual({ tasks: { tone: "rose" } });
    expect(none.changes[0]!.data).toMatchObject({ look: { background: null }, plain: false });
    expect(refused(none.doc, { op: "look.set", module: "tasks", background: null })).toBe("noop");
    // Back to how it came takes it away as well.
    expect(run(dots.doc, { op: "look.reset", module: "tasks" }).doc).toEqual(start);
  });

  it("survives being stored, and a document without it is as valid as before", () => {
    const { doc } = run(start, { op: "look.set", module: "tasks", tone: "sand" });
    expect(kernel.read(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    expect(kernel.read(JSON.parse(JSON.stringify(start)))).toEqual(start);
  });

  it("changes one thing without touching the others, and null gives one back", () => {
    const all = run(start, {
      op: "look.set",
      module: "tasks",
      name: "Casa",
      tone: "rose",
      icon: "leaf",
    }).doc;
    const icon = run(all, { op: "look.set", module: "tasks", icon: "file" }).doc;
    expect(icon.looks).toEqual({ tasks: { name: "Casa", tone: "rose", icon: "file" } });
    const name = run(icon, { op: "look.set", module: "tasks", name: null }).doc;
    expect(name.looks).toEqual({ tasks: { tone: "rose", icon: "file" } });
    // What it came with, asked for by name, is nothing to keep either. Nor is a blank.
    const tone = run(name, { op: "look.set", module: "tasks", tone: "blue", icon: " " });
    expect(tone.doc).toEqual(start);
    expect(tone.changes[0]!.data).toEqual({
      look: { tone: "blue", icon: "list" },
      was: { tone: "rose", icon: "file" },
      plain: true,
    });
  });

  it("goes back to how the module came, all at once", () => {
    const { doc } = run(
      start,
      { op: "look.set", module: "tasks", name: "Casa", tone: "rose" },
      { op: "look.set", module: "note", tone: "blue" },
    );
    const back = run(doc, { op: "look.reset", module: "Casa" });
    expect(back.doc.looks).toEqual({ note: { tone: "blue" } });
    expect(back.changes).toHaveLength(1);
    expect(refused(back.doc, { op: "look.reset", module: "tasks" })).toBe("noop");
  });

  it("is refused when it is not something a module can look like", () => {
    const set = (fields: Record<string, unknown>) =>
      refused(start, { op: "look.set", module: "tasks", ...fields });
    expect(set({ tone: "red" })).toBe("invalid");
    expect(set({ tone: "#ff0000" })).toBe("invalid");
    expect(set({ icon: "skull" })).toBe("invalid");
    expect(set({ background: "photo" })).toBe("invalid");
    expect(set({ background: "https://example.com/a.jpg" })).toBe("invalid");
    expect(set({ name: "x".repeat(MAX_NAME + 1) })).toBe("invalid");
    expect(set({ name: "x".repeat(MAX_NAME) })).toBeUndefined();
    expect(set({ name: 7 })).toBe("invalid");
    // Nothing asked for, nothing that would change, and no such module.
    expect(set({})).toBe("invalid");
    expect(set({ name: "Tareas", tone: "blue" })).toBe("noop");
    expect(refused(start, { op: "look.set", module: "gone", tone: "rose" })).toBe("not_found");
    expect(refused(start, { op: "look.reset", module: "gone" })).toBe("not_found");
  });

  it("never leaves two modules with one name", () => {
    // The id of this one is none of its names.
    const memo = createWeekKernel({ modules: [tasks, { ...note, id: "memo" }], locales, palette });
    const blank = memo.empty(["tasks", "memo"]);
    const ask = (doc: Doc, ...operations: Operation[]) =>
      memo.apply(doc, operations, { lang: "es" });
    const set = (doc: Doc, module: string, name: string) =>
      ask(doc, { op: "look.set", module, name }).rejected[0]?.reason;
    // Another module's name, in any language and however it is written, or its id.
    for (const name of ["Nota", "NOTE", "memo"])
      expect(set(blank, "tasks", name), name).toBe("conflict");
    // All of them stay its own while it goes by another one, which is its own as well…
    const renamed = ask(blank, { op: "look.set", module: "memo", name: "Diario" }).doc;
    for (const name of ["diario", "Nota", "NOTE", "memo"])
      expect(set(renamed, "tasks", name), name).toBe("conflict");
    // …so it can always go back, whatever the others are called by then.
    const back = ask(
      renamed,
      { op: "look.set", module: "tasks", name: "Casa" },
      { op: "look.set", module: "memo", name: null },
      { op: "look.reset", module: "tasks" },
    );
    expect(back.rejected).toEqual([]);
    expect(back.doc).toEqual(blank);
    // Nor is a name free that a newer build's module has.
    const newer: Doc = { ...blank, looks: { later: { name: "Gym" }, sooner: { tone: "rose" } } };
    expect(set(newer, "tasks", "gym")).toBe("conflict");
    expect(set(newer, "tasks", "Sooner")).toBe("conflict");
  });

  it("is no change when nobody would see one", () => {
    // Given in English the name it comes with in Spanish.
    const { doc } = kernel.apply(
      start,
      [{ op: "look.set", module: "tasks", name: "Tareas", tone: "rose" }],
      { lang: "en" },
    );
    expect(doc.looks).toEqual({ tasks: { name: "Tareas", tone: "rose" } });
    const same = run(doc, { op: "look.set", module: "tasks", name: "Tareas" });
    expect(same.rejected[0]?.reason).toBe("noop");
    expect(same.doc).toBe(doc);
    // Asked together with something that does show, the line says only that.
    const { changes } = run(doc, { op: "look.set", module: "tasks", name: "Tareas", tone: "sand" });
    expect(changes[0]!.data).toMatchObject({ look: { tone: "sand" }, was: { tone: "rose" } });
    expect(changes[0]!.data!.look).not.toHaveProperty("name");
  });

  it("does not put a module on screen, nor take its look away when it leaves", () => {
    const off = kernel.empty(["note"]);
    const { doc } = run(off, { op: "look.set", module: "tasks", tone: "rose" });
    expect(isOnScreen(doc, "tasks")).toBe(false);
    expect(kernel.look("tasks", doc).tone).toBe("rose");
    const { doc: gone } = run(doc, { op: "layout.remove", module: "note" });
    expect(gone.looks).toEqual({ tasks: { tone: "rose" } });
  });
});

describe("a module's own name, by voice", () => {
  const { doc } = run(start, { op: "look.set", module: "note", name: "Diario" });

  it("finds it in every operation that names a module, next to the names it came with", () => {
    expect(kernel.find("diario", doc)?.id).toBe("note");
    expect(kernel.find("Nota", doc)?.id).toBe("note");
    expect(kernel.find("diario")).toBeUndefined();
    expect(
      layoutIds(run(doc, { op: "layout.move", module: "Diario", position: 1 }).doc)[0],
    ).toEqual("note");
    // In the same request as the one that names it.
    const both = run(
      start,
      { op: "look.set", module: "note", name: "Diario" },
      { op: "layout.remove", module: "Diario" },
    );
    expect(layoutIds(both.doc)).toEqual(["tasks"]);
  });

  it("means the module they gave the name to, also once a later build has another called so", () => {
    const stored: Doc = { ...start, looks: { tasks: { name: "Nota" } } };
    expect(kernel.find("Nota", stored)?.id).toBe("tasks");
  });

  it("is what the model is told, with what the module came as", () => {
    const host = { intro: "You edit a plan.", rules: [] };
    const system = systemPrompt(kernel, host, { onScreen: ["note"], lang: "es", doc });
    expect(system).toContain('- note (the user calls it "Diario", their own name for "Nota"): ');
    expect(system).toContain('- tasks (the user calls it "Tareas"): ');
    expect(system).toContain('{"op":"look.set","module":"<module id>","name":"Gym"}');
    expect(system).toContain("its colour: one of blue, rose, sand");
    expect(system).toContain("its icon: one of list, file, leaf");
    expect(system).toContain("what its card has behind it: one of dots, waves; null for none");
    const { doc: pink } = run(
      doc,
      { op: "look.set", module: "note", tone: "rose" },
      { op: "look.set", module: "tasks", background: "waves" },
    );
    expect(userPrompt(kernel, { doc: pink, input: "hola" })).toContain(
      `How each module looks: tasks blue, list, waves background; note rose, ${note.icon}, no background (it came ${note.tone}, ${note.icon}).`,
    );
  });
});

describe("what this build does not have", () => {
  it("keeps what a newer build chose from, and its modules, and shows what it can", () => {
    const newer = { tone: "mint", icon: "rocket", background: "stars" };
    const stored = {
      ...JSON.parse(JSON.stringify(start)),
      looks: { tasks: { ...newer, name: "Casa" }, later: { tone: "mint" } },
    };
    const doc = kernel.read(stored)!;
    expect(kernel.look("tasks", doc, "es")).toEqual({
      name: "Casa",
      tone: "blue",
      icon: "list",
      background: null,
    });
    const { doc: next } = run(doc, { op: "look.set", module: "tasks", name: "Hogar" });
    expect(next.looks).toEqual({ tasks: { ...newer, name: "Hogar" }, later: { tone: "mint" } });
  });

  it("does not guess at a look that does not validate", () => {
    const with_ = (look: unknown) => ({
      ...JSON.parse(JSON.stringify(start)),
      looks: { tasks: look },
    });
    expect(kernel.read(with_({ name: "Casa" }))).not.toBeNull();
    expect(kernel.read(with_({ name: "" }))).toBeNull();
    expect(kernel.read(with_({ shadow: "deep" }))).toBeNull();
    expect(kernel.read(with_({ tone: "Not A Tone" }))).toBeNull();
    expect(kernel.read(with_({ background: "url(//example.com)" }))).toBeNull();
  });
});

describe("a host's own operation", () => {
  it("cannot leave a look a document cannot hold, nor half a change", () => {
    const loose = createWeekKernel({
      modules: [tasks, note],
      locales,
      palette,
      system: {
        "paint.all": {
          input: note.operations.set!.input,
          examples: [],
          apply(doc, _input, ctx) {
            doc.looks = { tasks: { tone: "NOT A TONE" } };
            ctx.change({ kind: "update", module: "app", scope: "app", label: "tasks" });
          },
        },
      },
    });
    const before = loose.apply(start, [{ op: "look.set", module: "tasks", tone: "rose" }]).doc;
    const { doc, rejected } = loose.apply(before, [{ op: "paint.all", text: "x" }]);
    expect(rejected[0]?.reason).toBe("invalid");
    expect(doc).toBe(before);
  });
});

describe("a host without a palette", () => {
  it("lets a person name their modules, and nothing else", () => {
    const plain = createWeekKernel({ modules: [tasks, note], locales });
    const set = (fields: Record<string, unknown>) =>
      plain.apply(start, [{ op: "look.set", module: "tasks", ...fields }]);
    expect(set({ name: "Casa" }).doc.looks).toEqual({ tasks: { name: "Casa" } });
    expect(set({ tone: "rose" }).rejected[0]?.reason).toBe("invalid");
    expect(set({ background: "dots" }).rejected[0]?.reason).toBe("invalid");
    expect(userPrompt(plain, { doc: start, input: "x" })).not.toContain("How each module looks");
  });

  it("offers only what it has: a palette with no backgrounds says nothing of them", () => {
    const { tones, icons } = palette;
    const some = createWeekKernel({ modules: [tasks, note], locales, palette: { tones, icons } });
    expect(some.palette.backgrounds).toEqual([]);
    const host = { intro: "You edit a plan.", rules: [] };
    const said =
      systemPrompt(some, host, { onScreen: [] }) + userPrompt(some, { doc: start, input: "x" });
    expect(said).toContain("tasks blue, list;");
    expect(said).not.toMatch(/background: one of|no background/);
  });
});

describe("the conformance check", () => {
  it("finds a module that comes with a colour or an icon the host does not have", () => {
    const check = (module: typeof note) =>
      checkModule(module, {
        locales,
        kernel: (config) => createWeekKernel({ ...config, palette } as never) as never,
      });
    expect(check({ ...note, tone: "blue", icon: "file" })).toEqual([]);
    expect(check({ ...note, tone: "mint", icon: "rocket" })).toEqual([
      'tone "mint" is not one of the host\'s: blue, rose, sand',
      'icon "rocket" is not one of the host\'s',
    ]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getDictionary } from "@/lib/i18n";
import { allModules, dayTimeline, shownModules, summaries, wearing } from "./board";
import { kernel } from "./index";
import { BACKGROUNDS, ICONS, TONES } from "./palette";

const start = kernel.apply(kernel.empty(["agenda", "train"]), [
  { op: "agenda.add", day: "mon", title: "Trabajo", time: "09:00", endTime: "18:00" },
  { op: "look.set", module: "agenda", name: "Mi día", tone: "rose", icon: "briefcase" },
  { op: "look.set", module: "agenda", background: "dots" },
]);

describe("the look a person gives a module", () => {
  it("reaches everything the screens draw", () => {
    expect(start.rejected).toEqual([]);
    const shown = shownModules(start.doc, "es");
    const [agenda, train] = shown;
    expect(agenda?.look).toEqual({
      name: "Mi día",
      tone: "rose",
      icon: "briefcase",
      background: "dots",
    });
    expect(agenda?.t.name).toBe("Mi día");
    // The other strings are still the module's.
    expect(agenda?.t.description).toBe(kernel.messages(kernel.get("agenda")!, "es").description);
    expect(train?.look).toEqual({
      name: "Entreno",
      tone: "volt",
      icon: "dumbbell",
      background: null,
    });
    expect(summaries(shown, "mon")[0]).toMatchObject({ id: "agenda", tone: "rose" });
    const { spans } = dayTimeline(shown, "mon", "es", () => undefined);
    expect(spans[0]).toMatchObject({ module: "agenda", tone: "rose", glyph: "briefcase" });
    // A module's own name follows the language; the person's does not.
    expect(shownModules(start.doc, "en").map((entry) => entry.t.name)).toEqual([
      "Mi día",
      "Training",
    ]);
  });

  it("is kept for a module that is not on screen, and is there when it is added again", () => {
    const { doc } = kernel.apply(start.doc, [{ op: "layout.remove", module: "mi día" }]);
    const named = allModules(doc, "es").find((entry) => entry.module.id === "agenda");
    expect(named?.t.name).toBe("Mi día");
    const back = kernel.apply(doc, [{ op: "layout.add", module: "Mi día" }]);
    expect(shownModules(back.doc, "es").at(-1)?.look.name).toBe("Mi día");
  });

  it("can be tried on without touching the plan", () => {
    const [agenda] = shownModules(start.doc, "es");
    const look = { name: "Oficina", tone: "teal", icon: "laptop", background: "waves" };
    const tried = wearing(agenda!, look);
    expect(tried.t.name).toBe("Oficina");
    expect(tried.look).toEqual(look);
    expect(agenda?.t.name).toBe("Mi día");
  });
});

describe("what there is to choose from", () => {
  it("has a name in every language, one per colour, icon and background", () => {
    for (const lang of ["es", "en"] as const) {
      const { tones, icons, backgrounds } = getDictionary(lang).modules.look;
      expect(Object.keys(tones).sort()).toEqual([...TONES].sort());
      expect(Object.keys(icons).sort()).toEqual([...ICONS].sort());
      expect(Object.keys(backgrounds).sort()).toEqual(["none", ...BACKGROUNDS].sort());
      // Two choices that read the same could not be told apart without seeing them.
      expect(new Set(Object.values(tones)).size).toBe(TONES.length);
      expect(new Set(Object.values(icons)).size).toBe(ICONS.length);
      expect(new Set(Object.values(backgrounds)).size).toBe(BACKGROUNDS.length + 1);
    }
  });
});

describe("the app", () => {
  /**
   * A module's definition says how it comes, not how the person sees it. A view that took its
   * icon or its colour from there would ignore their choice, and nothing would look broken until
   * someone changed it. The kernel's `look` is the only way to either.
   */
  it("never draws a module from its definition", () => {
    const app = fileURLToPath(new URL("..", import.meta.url));
    const ids = kernel.modules.map((module) => module.id).join("|");
    const own = new RegExp(
      `(?:\\b(?:module|picked|known|${ids})|kernel\\.get\\([^)]*\\))[?!]?\\.(?:tone|icon)\\b`,
    );
    for (const seen of ["module.tone", "train.icon", "kernel.get(change.module)?.tone"])
      expect(seen).toMatch(own);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".tsx"))
          readFileSync(path, "utf8")
            .split("\n")
            .forEach((line, index) => {
              if (own.test(line)) offenders.push(`${relative(app, path)}:${index + 1}  ${line}`);
            });
      }
    };
    walk(join(app, "components"));
    walk(join(app, "modules"));
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});

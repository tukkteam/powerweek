import { describe, expect, it } from "vitest";
import { kernel } from "@/modules";
import { BACKGROUNDS, ICONS, TONES } from "@/modules/palette";
import { buildMessages } from "./prompt";

const blank = kernel.empty(["agenda", "fuel", "train"]);
const at = { todayIso: "2026-11-13", todayKey: "fri" } as const;

describe("assistant prompt", () => {
  it("mentions json in the user message (the gateway requires it for JSON mode)", () => {
    const [system, user] = buildMessages({ ...at, lang: "es", doc: blank }, "hola");
    expect(system?.role).toBe("system");
    expect(user?.content).toMatch(/json/);
    expect(user?.content).toContain('"hola"');
    expect(user?.content).toContain("Today is Friday (fri), 2026-11-13.");
    expect(system?.content).toContain("Today is fri; tomorrow is sat");
  });

  it("keeps short personal labels and longer instructions separate in the model example", () => {
    const [system] = buildMessages({ ...at, lang: "es", doc: blank }, "crea un módulo");
    expect(system?.content).toContain('"title":"Escalas","detail":"Grupos de 2, 3 y 4"');
    expect(system?.content).toContain('"title":"BPM max","propertyOf":"Escalas"');
    expect(system?.content).toContain("Preserve explicit names and existing titles");
    expect(system?.content).toContain('"item":"FIELD_ID","day":"mon","value":112');
  });

  it("includes each applicable capability guide just once, without embedding a request in the system rules", () => {
    const prompt = (input: string) =>
      buildMessages({ ...at, lang: "es", doc: blank }, input)[0]!.content;
    const agenda = prompt("Cambia la hora del martes");
    expect(agenda).toContain("modules.create");
    expect(agenda).not.toContain("difference=absolute|percent");
    expect(agenda).not.toContain('"mode":"each"');
    const custom = prompt("Crea un módulo con propiedades y compáralas. TOKEN_AJENO");
    expect(custom).not.toContain("TOKEN_AJENO");
    expect(custom.match(/difference=absolute\|percent/g)?.length).toBe(1);
    expect(custom).toContain('"mode":"each"');
    expect(prompt("¿Cómo comparo mi progreso?")).toContain("difference=absolute|percent");
  });

  it("asks for replies in the interface language and names modules as the user sees them", () => {
    const [es] = buildMessages({ ...at, lang: "es", doc: blank }, "x");
    const [en] = buildMessages({ ...at, lang: "en", doc: blank }, "x");
    expect(es?.content).toContain("Spanish");
    expect(es?.content).toContain('- fuel (the user calls it "Comidas")');
    expect(en?.content).toContain("in English");
    expect(en?.content).toContain('- fuel (the user calls it "Meals")');
  });

  it("tells the model what is on screen and how to change it", () => {
    const [system, user] = buildMessages(
      { ...at, lang: "es", doc: kernel.empty(["agenda"]) },
      "quita la agenda",
    );
    const others = kernel.modules.map((module) => module.id).filter((id) => id !== "agenda");
    expect(user?.content).toContain(
      `Modules on screen, in reading order, on a grid of 4 columns: agenda (column 1, row 1, 4×3; any size from 1×1 to 4×8). Not on screen: ${others.join(", ")}.`,
    );
    expect(system?.content).toContain('{"op":"layout.remove","module":"<module id>"}');
    expect(system?.content).toContain("layout.remove (everything in it is kept)");
  });

  it("tells the model how the person made each module look, and what there is to choose", () => {
    const { doc } = kernel.apply(blank, [
      { op: "look.set", module: "train", name: "Gym", tone: "rose" },
      { op: "look.set", module: "fuel", icon: "salad", background: "waves" },
    ]);
    const [system, user] = buildMessages({ ...at, lang: "es", doc }, "pon el gym en azul");
    expect(system?.content).toContain(
      '- train (the user calls it "Gym", their own name for "Entreno")',
    );
    expect(system?.content).toContain('- fuel (the user calls it "Comidas")');
    // What there is to choose from, and nothing else.
    expect(system?.content).toContain('{"op":"look.set","module":"<module id>","name":"Gym"}');
    expect(system?.content).toContain(`its colour: one of ${TONES.join(", ")}`);
    expect(system?.content).toContain(`its icon: one of ${ICONS.join(", ")}`);
    expect(system?.content).toContain(`one of ${BACKGROUNDS.join(", ")}`);
    // How each one is and, where the person changed it, how it came: to be able to go back.
    expect(user?.content).toContain("agenda blue, calendar-clock, no background; ");
    expect(user?.content).toContain(
      "train rose, dumbbell, no background (it came volt, dumbbell); ",
    );
    expect(user?.content).toContain(
      "fuel orange, salad, waves background (it came orange, utensils); ",
    );
  });

  it("says in plain words what every tone and background is, so that a request finds it", () => {
    const [system] = buildMessages({ ...at, lang: "es", doc: blank }, "x");
    const rule = system!.content.split("\n").find((line) => line.includes("How a module looks"));
    for (const name of [...TONES, ...BACKGROUNDS])
      expect(rule).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it("sends the move library only while Training is on screen", () => {
    const [withTraining] = buildMessages({ ...at, lang: "es", doc: blank }, "x");
    const [without] = buildMessages({ ...at, lang: "es", doc: kernel.empty(["agenda"]) }, "x");
    expect(withTraining?.content).toContain("hammer-curl");
    expect(without?.content).not.toContain("hammer-curl");
    // Its operations stay listed, so "los lunes hago pierna" can bring the module back.
    expect(without?.content).toContain('{"op":"train.workout.set"');
  });
});

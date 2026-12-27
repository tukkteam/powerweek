import { contrast, over, resolve, themes, tint } from "@powerweek/design-tokens/colour";
import type { CSSProperties } from "react";
import { describe, expect, it } from "vitest";
import { Background, glows } from "./background";
import { BACKGROUNDS, TONES, type Tone } from "./palette";

const styleOf = (name: string | null, tone = "rose"): CSSProperties | undefined =>
  Background({ name, tone })?.props.style;

describe("what a card has behind it", () => {
  it("is drawn for every name, each its own way, and nothing for none or for one it has not", () => {
    const styles = BACKGROUNDS.map((name) => {
      const { background, mask } = styleOf(name)!;
      return `${background} ${mask}`;
    });
    expect(new Set(styles).size).toBe(BACKGROUNDS.length);
    expect(styleOf(null)).toBeUndefined();
    expect(styleOf("lava")).toBeUndefined();
  });

  it("has the module's colour and no other, and downloads nothing", () => {
    for (const name of BACKGROUNDS) {
      const { background = "", mask = "" } = styleOf(name)!;
      // A colour of its own would not be the module's, nor right by Day and by Night. (In a mask,
      // black only means what is kept.)
      expect(String(background), name).not.toMatch(/#[0-9a-f]{3}|\b(?:rgb|hsl|oklch|oklab)\(/i);
      const outside = `${background} ${mask}`.replace(/url\("data:[^"]*"\)/g, "");
      expect(outside, name).not.toContain("url(");
    }
    // The wash is the module's: the most of its tone a card can carry (a token the build checks).
    expect(styleOf("tint", "blue")).toMatchObject({
      "--wash": "color-mix(in srgb, var(--tone-blue) var(--wash-blue), transparent)",
    });
  });

  it("an aurora leaves the card readable wherever its three glows meet", () => {
    /** What is under the text at a point of the card, from 0 to 1 across and down. */
    const under = (tone: Tone, theme: string, x: number, y: number): string =>
      glows(tone).reduceRight(
        (ground, { of, share, corner, reach }) => {
          const [right, down] = [100 * x - corner[0], 100 * y - corner[1]];
          const near = Math.max(0, 1 - Math.hypot(right / reach[0], down / reach[1]));
          const strength = tint(`wash-${of}`, theme) * (share / 100) * near;
          return over(resolve(`tone-${of}`, theme), ground, strength);
        },
        resolve("surface", theme),
      );
    const steps = Array.from({ length: 21 }, (_, i) => i / 20);
    for (const theme of themes)
      for (const tone of TONES) {
        const own = resolve(`tone-${tone}`, theme);
        const grounds = steps.flatMap((x) => steps.map((y) => under(tone, theme, x, y)));
        const worst = (colour: (ground: string) => string) =>
          Math.min(...grounds.map((ground) => contrast(colour(ground), ground)));
        for (const text of ["ink", "ink-muted", `tone-${tone}`])
          expect(
            worst(() => resolve(text, theme)),
            `${text} on ${tone}, ${theme}`,
          ).toBeGreaterThanOrEqual(4.5);
        // The ring of a tick.
        expect(
          worst((ground) => over(own, ground, tint("tint-mark", theme))),
          `ring on ${tone}, ${theme}`,
        ).toBeGreaterThanOrEqual(3);
      }
  });
});

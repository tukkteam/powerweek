import { describe, expect, it } from "vitest";
import { pull } from "./motion";
import { leaves, resist, strain } from "./pull";

describe("whether a dialog leaves", () => {
  it("goes by how far it was pulled, against its own height", () => {
    const short = 200;
    expect(leaves(short * pull.leave - 1, 0, short)).toBe(false);
    expect(leaves(short * pull.leave + 1, 0, short)).toBe(true);
    // A tall one asks for no more than `most`.
    expect(leaves(pull.most + 1, 0, 2000)).toBe(true);
    expect(leaves(pull.most - 1, 0, 2000)).toBe(false);
  });

  it("leaves with a flick, however short the pull", () => {
    expect(leaves(24, 0.1, 700)).toBe(false);
    expect(leaves(24, 1.2, 700)).toBe(true);
  });

  it("comes back when it is flicked back up, however far it was", () => {
    expect(leaves(300, 0, 700)).toBe(true);
    expect(leaves(300, -1.5, 700)).toBe(false);
  });

  it("never leaves upwards", () => {
    expect(leaves(0, 5, 700)).toBe(false);
    expect(leaves(-40, 5, 700)).toBe(false);
  });
});

describe("one that will not leave", () => {
  it("starts with the finger, then gives way less and less, within a limit", () => {
    const steps = [0, 20, 60, 120, 240, 480].map(resist);
    expect(steps[0]).toBe(0);
    expect(steps[1]).toBeGreaterThan(8);
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    expect(resist(1e6)).toBeLessThan(pull.stretch);
    expect(resist(-60)).toBeCloseTo(-resist(60));
  });

  it("can be caught where it is: the pull that would have left it there", () => {
    for (const distance of [-200, -5, 0, 8, 90, 600])
      expect(strain(resist(distance))).toBeCloseTo(distance);
    // Even past its limit, as a spring may leave it for a frame.
    expect(strain(pull.stretch + 5)).toBeGreaterThan(0);
    expect(Number.isFinite(strain(pull.stretch))).toBe(true);
  });
});

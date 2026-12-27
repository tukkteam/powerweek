import { describe, expect, it } from "vitest";
import { speedometer } from "./speedometer";

describe("the speed of a finger", () => {
  it("is that of its last moments, in pixels per millisecond", () => {
    const speed = speedometer();
    // Slow for a while, then fast: only the end counts.
    for (let i = 0; i <= 10; i += 1) speed.add(0, i, i * 16);
    for (let i = 1; i <= 6; i += 1) speed.add(-i * 16, 10 + i * 32, 160 + i * 16);
    expect(speed.read(256).y).toBeCloseTo(2, 1);
    expect(speed.read(256).x).toBeCloseTo(-1, 0);
  });

  it("is there with only two places, far apart in time", () => {
    const speed = speedometer();
    speed.add(0, 100, 0);
    speed.add(60, 220, 120);
    expect(speed.read(130)).toEqual({ x: 0.5, y: 1 });
  });

  it("is negative on the way up and to the left", () => {
    const speed = speedometer();
    speed.add(40, 300, 0);
    speed.add(8, 284, 16);
    expect(speed.read(16)).toEqual({ x: -2, y: -1 });
  });

  it("is nothing for one place, or once the finger has rested", () => {
    const speed = speedometer();
    expect(speed.read(0)).toEqual({ x: 0, y: 0 });
    speed.add(5, 100, 0);
    expect(speed.read(0)).toEqual({ x: 0, y: 0 });
    speed.add(5, 160, 16);
    expect(speed.read(16).y).toBeGreaterThan(3);
    expect(speed.read(400)).toEqual({ x: 0, y: 0 });
  });
});

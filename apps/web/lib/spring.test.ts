import { describe, expect, it } from "vitest";
import { springs, type SpringName } from "./motion";
import { isHome, journey, swing } from "./spring";

const NAMES = Object.keys(springs) as SpringName[];

describe("a spring in numbers", () => {
  it("is the one CSS plays, for something let go of at rest", () => {
    for (const name of NAMES) {
      const points = springs[name].easing.slice("linear(".length, -1).split(",").map(Number);
      const home = swing(name, { at: 200, speed: 0 });
      // The CSS curve has a point every 20 ms, from where it was (0) to home (1).
      points.slice(0, -1).forEach((point, i) => {
        expect(1 - home(i * 0.02).at / 200, `${name}, ${i * 20} ms`).toBeCloseTo(point, 2);
      });
    }
  });

  it("starts where it is and at the speed it has, and its speed is that of its movement", () => {
    for (const name of NAMES) {
      const home = swing(name, { at: -80, speed: 1500 });
      expect(home(0).at).toBeCloseTo(-80);
      expect(home(0).speed).toBeCloseTo(1500);
      for (const t of [0.01, 0.05, 0.12, 0.3]) {
        const moved = (home(t + 1e-5).at - home(t - 1e-5).at) / 2e-5;
        expect(home(t).speed, `${name}, ${t} s`).toBeCloseTo(moved, 1);
      }
    }
  });

  it("thrown on, goes on before it comes back", () => {
    const thrown = swing("bouncy", { at: 40, speed: 1200 });
    expect(thrown(0.02).at).toBeGreaterThan(50);
    const { frames } = journey("bouncy", [{ at: 40, speed: 1200 }]);
    expect(Math.max(...frames.map(([at]) => at!))).toBeGreaterThan(60);
    expect(frames.at(-1)).toEqual([0]);
  });

  it("caught on the way and let go again, is the same journey", () => {
    const whole = swing("bouncy", { at: 300, speed: -200 });
    const rest = swing("bouncy", whole(0.1));
    for (const t of [0, 0.05, 0.2]) {
      expect(rest(t).at).toBeCloseTo(whole(0.1 + t).at, 6);
      expect(rest(t).speed).toBeCloseTo(whole(0.1 + t).speed, 4);
    }
  });
});

describe("a journey home", () => {
  it("lasts until the last of its numbers is home, and ends exactly there", () => {
    const near = journey("bouncy", [{ at: 10, speed: 0 }]);
    const both = journey("bouncy", [
      { at: 10, speed: 0 },
      { at: 600, speed: 0 },
    ]);
    expect(both.seconds).toBeGreaterThan(near.seconds);
    expect(both.seconds).toBeLessThan(1);
    expect(both.frames.every((frame) => frame.length === 2)).toBe(true);
    expect(both.frames.at(-1)).toEqual([0, 0]);
    // The step from the last frame to home is too small to be seen.
    expect(both.frames.at(-2)!.every((at) => Math.abs(at) < 0.2)).toBe(true);
    expect((both.frames.length - 1) / both.seconds).toBeCloseTo(120);
  });

  it("is over at once at home, and always ends, whatever it is given", () => {
    expect(isHome({ at: 0, speed: 0 })).toBe(true);
    expect(isHome({ at: 0, speed: 900 })).toBe(false);
    expect(journey("bouncy", [{ at: 0, speed: 0 }]).seconds).toBeLessThan(0.05);
    expect(journey("bouncy", [{ at: Number.NaN, speed: 0 }]).seconds).toBeLessThan(4);
  });
});

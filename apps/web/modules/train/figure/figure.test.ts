import { describe, expect, it } from "vitest";
import { ease } from "@/lib/motion";
import { MOVE_ROWS } from "../moves-data";
import { limb } from "./canvas";
import { problems } from "./checks";
import { anchored } from "./gear";
import { EXERCISES, FAMILIES, hasFigure, poseAt, viewOf } from "./library";
import {
  BODY,
  bendTo,
  blendPose,
  cross,
  mix,
  size,
  skeleton,
  sub,
  type Pose,
  type Vec,
} from "./rig";
import { CANVAS, draw, frame, nearer, project } from "./scene";

const far = (a: Vec, b: Vec) => size(sub(a, b));
const sway = ease("sway");

describe("the skeleton", () => {
  it("stands 100 tall, on the floor, the same on both sides", () => {
    const s = skeleton({});
    expect(s.head[1] + BODY.head).toBeCloseTo(100, 0);
    expect(s.ankleL[1]).toBeCloseTo(BODY.leg, 5);
    expect(s.ankleR[1]).toBeCloseTo(BODY.leg, 5);
    expect(s.shoulderL[0]).toBeCloseTo(-s.shoulderR[0], 5);
    expect(s.wristL[1]).toBeCloseTo(s.wristR[1], 5);
    // Ankles either side of the origin.
    expect(s.ankleL[0] + s.ankleR[0]).toBeCloseTo(0, 5);
    expect(s.ankleL[2]).toBeCloseTo(0, 5);
  });

  it("moves joints the way their angles say", () => {
    // Arms raised forward to shoulder height: hands ahead, level with the shoulders.
    const ahead = skeleton({ arms: { flex: 90 } });
    expect(ahead.wristR[2] - ahead.shoulderR[2]).toBeCloseTo(BODY.upperArm + BODY.forearm, 4);
    expect(ahead.wristR[1]).toBeCloseTo(ahead.shoulderR[1], 4);
    // Out to the side: each hand on its own side.
    const out = skeleton({ arms: { abduct: 90 } });
    expect(out.wristR[0]).toBeGreaterThan(out.shoulderR[0] + 30);
    expect(out.wristL[0]).toBeLessThan(out.shoulderL[0] - 30);
    // An elbow bent to a right angle brings the forearm forward.
    const bent = skeleton({ arms: { bend: 90 } });
    expect(bent.wristR[2] - bent.elbowR[2]).toBeCloseTo(BODY.forearm, 4);
    // Sitting: thighs level, shins hanging.
    const sat = skeleton({ at: [0, 40, 0], legs: { flex: 90, bend: 90 } });
    expect(sat.kneeR[1]).toBeCloseTo(40, 4);
    expect(sat.kneeR[2]).toBeCloseTo(BODY.thigh, 4);
    expect(sat.ankleR[1]).toBeCloseTo(40 - BODY.shin, 4);
    // Leaning forward takes the head forward and down.
    const lean = skeleton({ lean: 45 });
    expect(lean.head[2]).toBeGreaterThan(20);
    expect(lean.head[1]).toBeLessThan(skeleton({}).head[1]);
  });

  it("lies down and hangs: the body goes where it is put", () => {
    const supine = skeleton({ at: [0, 30, 0], pitch: -90 });
    expect(supine.chest[1]).toBeCloseTo(30, 4);
    expect(supine.chest[2]).toBeCloseTo(-BODY.spine, 4);
    const pinned = skeleton({
      pitch: 70,
      pin: { what: "toes", to: [0, 2, -50] },
      legs: { point: 60 },
    });
    expect((pinned.toeL[2] + pinned.toeR[2]) / 2).toBeCloseTo(-50, 4);
    expect((pinned.toeL[1] + pinned.toeR[1]) / 2).toBeCloseTo(2, 4);
  });

  it("bends a limb to reach a point, keeping its bones their length", () => {
    const { middle, end } = bendTo([0, 0, 0], [20, 0, 0], 16, 15, [0, -1, 0]);
    expect(far(end, [20, 0, 0])).toBeLessThan(1e-6);
    expect(far(middle, [0, 0, 0])).toBeCloseTo(16, 5);
    expect(far(middle, end)).toBeCloseTo(15, 5);
    expect(middle[1]).toBeLessThan(0); // the elbow points the way it was told
    // Out of reach: it stretches towards the point and stops.
    const short = bendTo([0, 0, 0], [100, 0, 0], 16, 15, [0, -1, 0]);
    expect(short.end[0]).toBeCloseTo(31, 1);

    const s = skeleton({ arms: { reach: [14, 60, 20] }, armL: { reach: [-14, 60, 20] } });
    expect(far(s.handR, [14, 60, 20])).toBeLessThan(1e-6);
    expect(far(s.handL, [-14, 60, 20])).toBeLessThan(1e-6);
    expect(far(s.shoulderR, s.elbowR)).toBeCloseTo(BODY.upperArm, 5);
    expect(far(s.elbowR, s.wristR)).toBeCloseTo(BODY.forearm, 5);
  });

  it("swings the grip about the wrist in the forearm's frame", () => {
    const low: Pose = { face: 90, arms: { bend: 90, wrist: -60 } };
    const high: Pose = { face: 90, arms: { bend: 90, wrist: 60 } };
    const mid = skeleton(blendPose(low, high, 0.5));
    expect(mid.handR[0] - mid.wristR[0]).toBeCloseTo(BODY.hand, 5);
    expect(mid.handR[1]).toBeCloseTo(mid.wristR[1], 5);
    const split = skeleton({ ...low, armL: { wrist: 60 } });
    expect(split.handL[1]).toBeGreaterThan(split.wristL[1]);
    expect(split.handR[1]).toBeLessThan(split.wristR[1]);
    const plain = skeleton({});
    expect(plain.handR).toEqual(plain.wristR);
  });

  it("blends poses by angle, so a limb swings instead of shrinking", () => {
    const down: Pose = { arms: { flex: 0 } };
    const up: Pose = { arms: { flex: 180 } };
    const half = skeleton(blendPose(down, up, 0.5));
    // Halfway from hanging to overhead is straight ahead, at full length.
    expect(far(half.shoulderR, half.wristR)).toBeCloseTo(BODY.upperArm + BODY.forearm, 4);
    expect(half.wristR[2] - half.shoulderR[2]).toBeCloseTo(BODY.upperArm + BODY.forearm, 4);
    expect(blendPose(down, up, 0).armL?.flex).toBe(0);
    expect(blendPose(down, up, 1).armR?.flex).toBe(180);
  });

  it("blends each limb whole, however a pose says it", () => {
    // One key speaks of both legs, the next of each: the left leg must not pass through zero.
    const both: Pose = { legs: { flex: 60, bend: 80 } };
    const each: Pose = { legL: { flex: 60, bend: 80 }, legR: { flex: 10, bend: 0 } };
    const half = blendPose(both, each, 0.5);
    expect(half.legL).toEqual({ flex: 60, bend: 80 });
    expect(half.legR).toEqual({ flex: 35, bend: 40 });
  });
});

describe("the view", () => {
  it("shows the figure face on, from its side, or anywhere between", () => {
    const right: Vec = [10, 50, 0];
    const ahead: Vec = [0, 50, 10];
    // Face on: the figure's right is on our left; what is ahead of it is nearer us.
    expect(project(right, { yaw: 0 })[0]).toBeLessThan(CANVAS / 2);
    expect(project(ahead, { yaw: 0 })[2]).toBeGreaterThan(0);
    // From its right side: it faces right, and its right side is nearer us.
    expect(project(ahead, { yaw: 90 })[0]).toBeGreaterThan(CANVAS / 2);
    expect(project(right, { yaw: 90 })[2]).toBeGreaterThan(0);
    // Higher is further up the canvas.
    expect(project([0, 80, 0], { yaw: 40 })[1]).toBeLessThan(project([0, 10, 0], { yaw: 40 })[1]);
  });

  it("frames a scene so everything fits, whatever the pose", () => {
    const poses: Pose[] = [{}, { arms: { flex: 180 } }, { at: [0, 8, 0], pitch: 90 }];
    const view = frame(poses, [], { yaw: 70 });
    for (const pose of poses)
      for (const joint of Object.values(skeleton(pose))) {
        const [x, y] = project(joint, view);
        expect(x).toBeGreaterThan(4);
        expect(x).toBeLessThan(CANVAS - 4);
        expect(y).toBeGreaterThan(4);
        expect(y).toBeLessThan(CANVAS - 4);
      }
  });
});

describe("the exercises", () => {
  const all = Object.entries(EXERCISES);

  it("are moves in the catalogue", () => {
    expect(all.length).toBeGreaterThanOrEqual(12);
    for (const [slug] of all) {
      expect(
        MOVE_ROWS.some(([s]) => s === slug),
        slug,
      ).toBe(true);
      expect(hasFigure(slug)).toBe(true);
    }
    expect(hasFigure("not-a-move")).toBe(false);
    expect(hasFigure(undefined)).toBe(false);
  });

  it("keep the figure whole and on the canvas all the way through the loop", () => {
    for (const [slug, exercise] of all) {
      for (let phase = 0; phase < 1; phase += 0.05) {
        const s = skeleton(poseAt(exercise, phase, sway));
        // Bones never change length: nothing stretches as it moves.
        for (const side of ["L", "R"] as const) {
          expect(far(s[`shoulder${side}`], s[`elbow${side}`]), `${slug} upper arm`).toBeCloseTo(
            BODY.upperArm,
            3,
          );
          expect(far(s[`elbow${side}`], s[`wrist${side}`]), `${slug} forearm`).toBeCloseTo(
            BODY.forearm,
            3,
          );
          expect(far(s[`hip${side}`], s[`knee${side}`]), `${slug} thigh`).toBeCloseTo(
            BODY.thigh,
            3,
          );
          expect(far(s[`knee${side}`], s[`ankle${side}`]), `${slug} shin`).toBeCloseTo(
            BODY.shin,
            3,
          );
        }
      }
      // Nothing through the floor or off the canvas, every limb posed one way in every key.
      expect(problems(exercise, sway), slug).toEqual([]);
    }
  });

  it.each([
    ["calf-raise", 0],
    ["single-leg-calf-raise", 0],
    ["standing-calf-raise", 10],
    ["donkey-calf-raise", 10],
    ["seated-calf-raise", 6],
  ] as const)("%s pivots around a visible, fixed forefoot", (slug, height) => {
    const ex = EXERCISES[slug]!;
    const start = skeleton(ex.keys[0]);
    const end = skeleton(ex.keys.at(-1)!);
    expect(start.ankleR[1] - BODY.leg).toBeLessThanOrEqual(height + 0.01);
    expect(end.ankleR[1] - BODY.leg).toBeGreaterThan(height + 3);
    for (let k = 0; k <= 32; k++) {
      const pose = poseAt(ex, k / 32, sway);
      const s = skeleton(pose);
      for (const side of ["R", "L"] as const) {
        if (side === "L" && slug === "single-leg-calf-raise") continue;
        const toe = s[`toe${side}`];
        expect(toe[1]).toBeCloseTo(height + 2.5, 5);
        expect(far(toe, start[`toe${side}`])).toBeLessThan(1e-6);
        expect(far(toe, s[`ankle${side}`])).toBeCloseTo(BODY.foot, 5);
      }
    }
  });

  it("draws the foot and its mask as part of the working leg only", () => {
    const ex = EXERCISES["single-leg-calf-raise"]!;
    const view = viewOf(ex);
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const pose = poseAt(ex, phase, sway);
      const s = skeleton(pose);
      for (const side of ["R", "L"] as const) {
        const zoom = view.zoom ?? 1;
        const foot = limb(
          project(s[`ankle${side}`], view),
          project(s[`toe${side}`], view),
          BODY.leg * zoom,
          BODY.forefoot * zoom,
        );
        const legs = draw(pose, [], view).parts.filter(
          (p) => p.shape.includes(foot) && p.halo.includes(foot),
        );
        expect(legs).toHaveLength(side === "R" ? 1 : 0);
      }
    }
  });

  it("blends shoulder clearance without moving the shoulders", () => {
    const mid = skeleton(blendPose({}, { clearance: 4 }, 0.5));
    const base = skeleton({});
    expect(mid.head[1] - base.head[1]).toBeCloseTo(2);
    expect(mid.shoulderR).toEqual(base.shoulderR);
  });

  it("keeps the standing raise under the shoulder pad with the handle in reach", () => {
    const ex = EXERCISES["standing-calf-raise"]!;
    const lever = ex.gear!.find((item) => item.kind === "lever")!;
    const step = ex.gear!.find((item) => item.kind === "box")!;
    expect(step.contact).toBe(true);
    expect(step.place).toBe("front");
    for (let k = 0; k <= 32; k++) {
      const s = skeleton(poseAt(ex, k / 32, sway));
      const [x, y, z] = s.shoulderR;
      const pad = anchored(lever.to, s);
      expect(pad).toEqual([x, y + 5.75, z]);
      expect(lever.pivot[1]).toBeGreaterThan(pad[1]);
      expect(lever.pivot[2]).toBeGreaterThan(s.handR[2]);
      expect(Math.abs(far(pad, lever.pivot) - 48)).toBeLessThan(0.1);
      expect(s.ankleR[2]).toBeLessThan(step.at[2] - step.deep! / 2);
      expect(s.toeR[1] - BODY.forefoot).toBeCloseTo(step.high, 5);
      expect(far(s.handR, [x, y - 2, z + 16])).toBeLessThan(0.01);
      expect(s.head[1] - BODY.head).toBeGreaterThan(y + 8.1);
    }
  });

  it("keeps the donkey raise lever centred on the pad along the lower back", () => {
    const ex = EXERCISES["donkey-calf-raise"]!;
    const rail = ex.gear!.find((item) => item.kind === "rail")!;
    const pad = ex
      .gear!.filter((item) => item.kind === "pad")
      .find((item) => item.place === "front")!;
    expect(pad).toBeDefined();
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const s = skeleton(poseAt(ex, phase, sway));
      const from = anchored(pad.from, s);
      const to = anchored(pad.to, s);
      const end = anchored(rail.points.at(-1)!, s);
      expect(far(mix(from, to, 0.5), end)).toBeLessThan(1e-6);
      expect(from[2]).toBeGreaterThan(s.pelvis[2]);
      expect(to[2]).toBeLessThan((s.pelvis[2] + s.chest[2]) / 2);
      expect(end[1] - s.pelvis[1]).toBeGreaterThan(BODY.leg);
      expect((to[1] - from[1]) / (to[2] - from[2])).toBeCloseTo(
        (s.chest[1] - s.pelvis[1]) / (s.chest[2] - s.pelvis[2]),
        2,
      );
    }
  });

  it("pushes the calf sled with the feet while the knees stay still", () => {
    const ex = EXERCISES["leg-press-calf-raise"]!;
    const start = skeleton(ex.keys[0]);
    const end = skeleton(ex.keys.at(-1)!);
    expect(far(start.kneeR, end.kneeR)).toBeLessThan(1e-6);
    expect(far(start.ankleR, end.ankleR)).toBeLessThan(1e-6);
    expect(end.toeR[1]).toBeGreaterThan(start.toeR[1] + 2);
    expect(end.toeR[2]).toBeGreaterThan(start.toeR[2] + 2);
  });

  it("keeps the original grip on the reverse curl", () => {
    for (const phase of [0, 0.25, 0.5]) {
      const s = skeleton(poseAt(EXERCISES["reverse-curl"]!, phase, sway));
      expect(s.handL).toEqual(s.wristL);
      expect(s.handR).toEqual(s.wristR);
    }
  });

  it.each(["wrist-curl", "wrist-extension"])(
    "%s draws both grips as part of the arm all the way to the weight",
    (slug) => {
      const exercise = EXERCISES[slug]!;
      const view = viewOf(exercise);
      for (const phase of [0, 0.25, 0.5, 0.75]) {
        const pose = poseAt(exercise, phase, sway);
        const arms = (p: Pose) => draw(p, [], view).parts.filter((part) => part.shape);
        // Same elbows and wrists. The only two moving silhouettes must be the arms.
        const still = arms({
          ...pose,
          armL: { ...pose.armL, wrist: undefined },
          armR: { ...pose.armR, wrist: undefined },
        });
        const changed = arms(pose).filter((part, i) => part.shape !== still[i]!.shape);
        expect(changed).toHaveLength(2);
        for (const arm of changed) expect(arm.halo).toBe(arm.shape);
      }
    },
  );

  it.each(["wrist-curl", "wrist-extension"])(
    "%s lifts the weights while both forearms stay still",
    (slug) => {
      const exercise = EXERCISES[slug]!;
      const at = (phase: number) => skeleton(poseAt(exercise, phase, sway));
      const start = at(0);
      for (const side of ["L", "R"] as const) {
        const hand = `hand${side}` as const;
        const wrist = `wrist${side}` as const;
        expect(start[hand][1]).toBeLessThan(start[wrist][1]);
        expect(at(0.5)[hand][1]).toBeGreaterThan(start[wrist][1]);
        for (let frame = 0; frame < 60; frame++) {
          const s = at(frame / 60);
          expect(far(s[wrist], start[wrist])).toBeLessThan(1e-6);
          expect(far(s[`elbow${side}`], start[`elbow${side}`])).toBeLessThan(1e-6);
          expect(far(s[hand], s[wrist])).toBeCloseTo(BODY.hand, 5);
          // Keep the arc shallow, especially below the horizontal forearm.
          const grip = sub(s[hand], s[wrist]);
          const angle = (Math.atan2(grip[1], grip[2]) * 180) / Math.PI;
          expect(angle).toBeGreaterThanOrEqual(-30);
          expect(angle).toBeLessThanOrEqual(50);
        }
      }
    },
  );

  it.each(["burpee", "half-burpee", "squat-thrust", "sprawl"])(
    "%s keeps both knees bending forward and clear of the floor throughout the kick",
    (slug) => {
      const exercise = EXERCISES[slug]!;
      const view = viewOf(exercise);
      const frames = 156; // One 2.6 s loop at 60 fps, including both directions.
      for (let frame = 0; frame <= frames; frame++) {
        const s = skeleton(poseAt(exercise, frame / frames, sway));
        for (const side of ["L", "R"] as const) {
          const knee = s[`knee${side}`];
          const at = `${slug} ${side} at frame ${frame}`;
          // Seen from the right, the thigh turns clockwise into the shin (screen y goes down).
          const hip = project(s[`hip${side}`], view);
          const joint = project(knee, view);
          const ankle = project(s[`ankle${side}`], view);
          const turn = cross(sub(joint, hip), sub(ankle, joint));
          expect(turn[2], at).toBeGreaterThanOrEqual(0);
          expect(knee[1], at).toBeGreaterThanOrEqual(BODY.leg);
        }
      }
    },
  );

  it("are each laid out in one family", () => {
    const slugs = Object.values(FAMILIES).flatMap((family) => Object.keys(family));
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(["cycling", "assault-bike", "elliptical"])(
    "%s pedals forward through both halves of a turn",
    (slug) => {
      const exercise = EXERCISES[slug]!;
      const at = (phase: number) => skeleton(poseAt(exercise, phase, sway));
      const centre = mix(at(0).ankleR, at(0).ankleL, 0.5);
      for (let i = 0; i < 64; i++) {
        const current = at(i / 64);
        const a = sub(current.ankleR, centre);
        const b = sub(at((i + 1) / 64).ankleR, centre);
        expect(cross(a, b)[0]).toBeGreaterThan(0);
        expect(far(mix(current.ankleR, current.ankleL, 0.5), centre)).toBeLessThan(0.01);
        if (slug !== "elliptical") expect(Math.abs(Math.hypot(a[1], a[2]) - 8)).toBeLessThan(0.1);
      }
      expect(far(at(1).ankleR, at(0).ankleR)).toBeLessThan(1e-6);
    },
  );

  it("start and end on the first pose and reach the last key before returning", () => {
    for (const [, exercise] of all) {
      const first = skeleton(exercise.keys[0]);
      const last = skeleton(exercise.keys.at(-1)!);
      expect(far(skeleton(poseAt(exercise, 0, sway)).handR, first.handR)).toBeLessThan(1e-6);
      const lastPhase = exercise.loop === "cycle" ? 1 - 1 / exercise.keys.length : 0.5;
      expect(far(skeleton(poseAt(exercise, lastPhase, sway)).handR, last.handR)).toBeLessThan(1e-6);
      expect(far(skeleton(poseAt(exercise, 0.999, sway)).handR, first.handR)).toBeLessThan(0.5);
    }
  });

  it("draw as paths with nothing left undefined", () => {
    for (const [slug, exercise] of all) {
      const drawing = draw(poseAt(exercise, 0.3, sway), exercise.gear ?? [], viewOf(exercise));
      const texts = [
        drawing.floor,
        ...drawing.parts.flatMap((part) => [part.shape, part.lines, part.halo]),
      ];
      for (const text of texts) expect(text, slug).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("set every part of the figure off from what is behind it, all the way round the loop", () => {
    for (const [slug, exercise] of all) {
      for (let phase = 0; phase < 1; phase += 0.1) {
        const drawn = draw(poseAt(exercise, phase, sway), exercise.gear ?? [], viewOf(exercise));
        // Always seven of the figure, so the picture keeps its structure while it moves. One
        // paints nothing: it clears the gap round the near legs where they join the trunk.
        const figure = drawn.parts.filter((part) => part.tone !== "gear");
        expect(figure, slug).toHaveLength(7);
        const parts = figure.filter((part) => part.shape);
        // Head, trunk, two arms, two legs: each with a shape and something to clear behind it.
        expect(parts, slug).toHaveLength(6);
        for (const part of parts) {
          expect(part.shape.length, slug).toBeGreaterThan(20);
          expect(part.halo.length, slug).toBeGreaterThan(20);
        }
        // Back to front: limbs on the far side, the trunk (the one part with an edge), the
        // head, limbs on the near side.
        const trunkAt = parts.findIndex((part) => part.edge > 0);
        expect(
          parts.filter((part) => part.edge > 0),
          slug,
        ).toHaveLength(1);
        expect(
          parts.slice(0, trunkAt).every((part) => part.tone === "far"),
          slug,
        ).toBe(true);
        expect(
          parts.slice(trunkAt).every((part) => part.tone === "body"),
          slug,
        ).toBe(true);
        expect(parts.length - trunkAt, slug).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("the gear", () => {
  it("draws the nearer of two weights larger, and two that are level alike", () => {
    expect(nearer(0)).toBe(1);
    for (const depth of [5, 15, 30, 45]) {
      expect(nearer(depth), String(depth)).toBeGreaterThan(1);
      expect(nearer(-depth), String(depth)).toBeLessThan(1);
      // As much larger on this side as smaller on that one.
      expect(nearer(depth) + nearer(-depth)).toBeCloseTo(2);
      expect(nearer(depth)).toBeGreaterThan(nearer(depth - 5));
    }
    // A barbell seen from its end; the same barbell seen nearly from the front.
    expect(nearer(29)).toBeGreaterThan(1.08);
    expect(nearer(9)).toBeLessThan(1.03);
  });

  it("is drawn at its size, with nothing added round it, in the same parts all the way round", () => {
    for (const [slug, exercise] of Object.entries(EXERCISES)) {
      const at = (phase: number) =>
        draw(poseAt(exercise, phase, sway), exercise.gear ?? [], viewOf(exercise)).parts;
      const count = at(0).length;
      for (let phase = 0; phase < 1; phase += 0.1) {
        const parts = at(phase);
        expect(parts, slug).toHaveLength(count);
        for (const part of parts.filter((one) => one.tone === "gear")) {
          expect(part.edge, slug).toBe(0);
          expect(part.halo, slug).toBe(part.shape);
        }
      }
    }
  });

  it("puts one plate of a barbell seen from its end beyond the figure and one this side", () => {
    const { parts } = draw(
      poseAt(EXERCISES.squat!, 0, sway),
      EXERCISES.squat!.gear ?? [],
      viewOf(EXERCISES.squat!),
    );
    const tones = parts.filter((part) => part.shape || part.lines).map((part) => part.tone);
    expect(tones[0]).toBe("gear");
    expect(tones.at(-1)).toBe("gear");
    expect(tones.filter((tone) => tone === "gear")).toHaveLength(2);
  });

  it.each([
    ["wrist-curl", 1, 3],
    ["wrist-extension", 2, 2],
  ] as const)("%s puts the weights in front and leaves the grips visible", (slug, count, spans) => {
    const exercise = EXERCISES[slug]!;
    for (let frame = 0; frame < 32; frame++) {
      const pose = poseAt(exercise, frame / 32, sway);
      const { parts } = draw(pose, exercise.gear ?? [], viewOf(exercise));
      // The bench remains behind the body. Only the weights are in the foreground.
      const lastBody = parts.findLastIndex((part) => part.tone !== "gear");
      const weights = parts.slice(lastBody + 1);
      expect(weights).toHaveLength(count);
      for (const weight of weights) {
        expect(weight.shape).not.toBe("");
        // One break per grip, even when the bar overlaps the elbows or thighs.
        expect(weight.lines.match(/M/g)).toHaveLength(spans);
      }
    }
  });

  it("keeps a dumbbell with the arm that holds it", () => {
    const curl = EXERCISES["bicep-curl"]!;
    for (const phase of [0, 0.25, 0.5]) {
      const { parts } = draw(poseAt(curl, phase, sway), curl.gear ?? [], viewOf(curl));
      const gear = parts.flatMap((part, k) => (part.tone === "gear" && part.shape ? [k] : []));
      // Two dumbbells, each next to an arm: one of them with the arm on the far side.
      expect(gear).toHaveLength(2);
      for (const k of gear) expect(parts[k - 1]!.tone).not.toBe("gear");
      expect(parts[gear[0]! - 1]!.tone).toBe("far");
      expect(parts[gear[1]! - 1]!.tone).toBe("body");
    }
  });
});

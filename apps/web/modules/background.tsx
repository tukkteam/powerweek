import type { CSSProperties } from "react";
import { BACKGROUNDS, TONES, type BackgroundName, type Tone } from "./palette";

/**
 * What a card can have behind it (docs/design-system.md, "Card backgrounds"). Each is drawn in the
 * module's own tone and never stronger than the tone's wash: how much of it a card can carry and
 * keep its text readable, a token the build checks. So a new one only has to be cut out of the
 * wash, with gradients or a mask, to be right in every tone, by Day and by Night. The browser
 * draws them all from a few lines: nothing is downloaded.
 */

const WASH = "var(--wash)";
/** Part of a wash, in percent. */
const part = (percent: number, wash = WASH) =>
  `color-mix(in srgb, ${wash} ${percent}%, transparent)`;

/** How each one is cut out of the wash. Without a `background`, all of it, through the mask. */
const DRAWN: Record<BackgroundName, (tone: Tone) => CSSProperties> = {
  /** Light on the whole card, a little less at the foot. */
  tint: () => ({ background: `linear-gradient(160deg, ${WASH}, ${part(55)})` }),
  /** A glow from the corner where the name is. */
  halo: () => ({
    background: `radial-gradient(82% 108% at 0 0, ${WASH}, ${part(78)} 26%, ${part(30)} 62%, transparent)`,
  }),
  /** Three glows, of its tone and the two next to it. */
  aurora: (tone) => ({
    background: glows(tone)
      .map(({ of, share, corner, reach }) => {
        const [size, place] = [reach, corner].map((pair) => pair.map((n) => `${n}%`).join(" "));
        return `radial-gradient(${size} at ${place}, ${part(share, washOf(of))}, transparent)`;
      })
      .join(", "),
  }),
  /** The light over the edge of a planet, at the foot. */
  horizon: () => ({
    background: `radial-gradient(150% 150% at 50% 195%, transparent calc(80% - 1px), ${WASH} 80%, ${part(45)} 88%, transparent)`,
  }),
  /** Three bands across, each narrower, as on a sports shirt. */
  stripes: () => ({ background: `linear-gradient(116deg, ${bands(STRIPES)})` }),
  /** Dots that grow towards the far corner. */
  dots: () => ({ mask: `${dots()} 100% 100% no-repeat` }),
  /** Squared paper, fainter away from the top corner. */
  grid: () => ({
    mask: [
      "radial-gradient(135% 150% at 100% 0, #000 25%, #0000 88%) intersect",
      "linear-gradient(#000 1.2px, #0000 1.2px) 0 -1px / 23px 23px add",
      "linear-gradient(90deg, #000 1.2px, #0000 1.2px) -1px 0 / 23px 23px",
    ].join(", "),
  }),
  /** The Week Pulse, at the foot. */
  capsules: () => ({ mask: `${capsules()} 50% 100% repeat-x` }),
  /** The lanes of a running track, taking the bend. */
  track: () => {
    const lanes = LANES.join(", ");
    const straight = `calc(100% - ${BEND}px)`;
    return {
      mask: [
        `radial-gradient(circle at 0 0, ${lanes}) 100% 100% / ${BEND}px ${BEND}px no-repeat`,
        `linear-gradient(90deg, ${lanes}) 100% 0 / ${BEND}px ${straight} no-repeat`,
        `linear-gradient(${lanes}) 0 100% / ${straight} ${BEND}px no-repeat`,
      ].join(", "),
    };
  },
  /** The contour lines of a hilly map, clearer towards the far corner. */
  relief: () => ({
    mask: `${relief()} 100% 100% intersect, linear-gradient(315deg, #000 30%, #0003 95%)`,
  }),
  /** Three waves, one over another, at the foot. */
  waves: () => ({ mask: `${waves()} 0 100% repeat-x` }),
};

/** The two tones next to each on the wheel, and how much of their wash they give it, in percent. */
const NEAR: Record<Tone, readonly [Tone, Tone, number]> = {
  rose: ["orange", "violet", 64],
  orange: ["rose", "sand", 64],
  sand: ["orange", "rose", 64],
  volt: ["teal", "sand", 64],
  teal: ["blue", "volt", 64],
  blue: ["violet", "teal", 64],
  violet: ["rose", "blue", 56],
};

/**
 * The glows of an aurora, the first on top: each from a corner of the card and as far as it
 * reaches, in percent of the card, with a share of its own tone's wash. A tone is only known to
 * read on its own wash, so the other two give less of theirs, and `background.test.ts` checks every
 * point of the three together.
 */
export function glows(tone: Tone) {
  const [one, other, share] = NEAR[tone];
  return [
    { of: one, share, corner: [100, 0], reach: [78, 105] },
    { of: other, share, corner: [0, 100], reach: [85, 110] },
    { of: tone, share: 80, corner: [0, 0], reach: [70, 90] },
  ] as const;
}

const known = <T extends string>(names: readonly T[], name: string | null): name is T =>
  (names as readonly (string | null)[]).includes(name);

const washOf = (tone: Tone) =>
  `color-mix(in srgb, var(--tone-${tone}) var(--wash-${tone}), transparent)`;

/**
 * A background by its name, in a tone by its name; nothing for a name this build does not have. It
 * goes in an element that is `relative isolate`, behind everything in it.
 */
export function Background({ name, tone }: { name: string | null; tone: string }) {
  if (!known(BACKGROUNDS, name)) return null;
  // As `toneStyle` does with a tone it does not know.
  const own = known(TONES, tone) ? tone : "volt";
  return (
    <span
      aria-hidden="true"
      data-drawn={name}
      className="pw-background"
      style={{ "--wash": washOf(own), ...DRAWN[name](own) } as CSSProperties}
    />
  );
}

// ── The drawings ────────────────────────────────────────────────────────────────────────────

/** Where the bands of `stripes` start and end, in pixels from the far corner. */
const STRIPES = [
  [176, 120],
  [107, 73],
  [60, 43],
] as const;

/** Bands of the wash with a pixel of edge on either side, as the stops of a gradient. */
function bands(list: readonly (readonly [number, number])[]): string {
  const from = (pixels: number) => `calc(100% - ${pixels}px)`;
  return list
    .flatMap(([start, end]) => [
      `transparent ${from(start)}`,
      `${WASH} ${from(start - 1)} ${from(end + 1)}`,
      `transparent ${from(end)}`,
    ])
    .join(", ");
}

/** The square a track's bend takes, in pixels; all its lanes turn round the same corner of it. */
const BEND = 181;
/** Six lanes from the outside in, 19 px apart: a wide faint one, a thin one, and so on. */
const LANES = Array.from({ length: 6 }, (_, i) => {
  const [middle, half, colour] = i % 2 ? [172 - i * 19, 0.8, "#000"] : [172 - i * 19, 5.5, "#0008"];
  const [near, far] = [middle - half, middle + half];
  return `#0000 ${near - 0.5}px, ${colour} ${near + 0.5}px ${far - 0.5}px, #0000 ${far + 0.5}px`;
}).reverse();

/** Something that takes a moment to work out, worked out the first time it is needed. */
function once(make: () => string): () => string {
  let made: string | undefined;
  return () => (made ??= make());
}
const tenth = (n: number) => Math.round(n * 10) / 10;
const svg = (width: number, height: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`,
  )}")`;

const dots = once(() => {
  const [gap, columns, rows, largest] = [13, 45, 33, 5.1];
  // A dot is a line of no length with round ends, so all those of one size are one path.
  const bySize = new Map<number, string>();
  for (let up = 0; up < rows; up += 1)
    for (let left = 0; left < columns; left += 1) {
      // They get smaller away from the corner until there are none, however big the card is.
      const near = 0.94 - 0.62 * (left / 30 + up / 22);
      if (near <= 0.05) continue;
      const size = tenth(2 * Math.min(largest, near * 5.6));
      const [x, y] = [(columns - 1 - left) * gap, (rows - 1 - up) * gap];
      bySize.set(size, `${bySize.get(size) ?? ""}M${x} ${y}h.01`);
    }
  const paths = [...bySize].map(([size, d]) => `<path stroke-width="${size}" d="${d}"/>`).join("");
  return svg(
    columns * gap,
    rows * gap,
    `<g transform="translate(${gap / 2} ${gap / 2})" stroke="#000" stroke-linecap="round">${paths}</g>`,
  );
});

const capsules = once(() => {
  const [width, gap, height] = [20, 12, 150];
  const bars = [62, 104, 78, 138, 92, 118, 50].map(
    (tall, i) =>
      `<rect x="${i * (width + gap) + gap / 2}" y="${height - tall}" width="${width}" height="${tall + 30}" rx="${width / 2}" fill="url(#f)"/>`,
  );
  return svg(
    7 * (width + gap),
    height,
    `<defs><linearGradient id="f" x2="0" y2="1"><stop/><stop offset="1" stop-opacity=".28"/></linearGradient></defs>${bars.join("")}`,
  );
});

const waves = once(() => {
  const [width, height, turn] = [330, 150, 2 * Math.PI];
  // A whole number of turns across, so that each copy goes on where the last one ends.
  const wave = (middle: number, tall: number, turns: number, start: number, opacity: number) => {
    const at = (x: number) => {
      const angle = start + (turns * turn * x) / width;
      return tenth(middle + tall * (Math.sin(angle) + 0.35 * Math.sin(2 * angle)));
    };
    let d = `M0 ${height}V${at(0)}`;
    for (let x = 6; x <= width; x += 6) d += `L${x} ${at(x)}`;
    return `<path fill-opacity="${opacity}" d="${d}V${height}Z"/>`;
  };
  return svg(
    width,
    height,
    wave(42, 17, 1, 0.4, 0.3) + wave(72, 14, 2, 2.1, 0.42) + wave(108, 10, 1, 3.9, 1),
  );
});

const relief = once(() => {
  const [size, cells, turn] = [384, 64, 2 * Math.PI];
  // Hills that go on past every edge: each is a whole number of turns across and down.
  const hills = [
    [1, 0, 1, 0.3],
    [0, 1, 0.9, 1.9],
    [1, 1, 0.75, 4.1],
    [2, -1, 0.5, 0.8],
    [-1, 2, 0.55, 2.6],
    [2, 2, 0.28, 5.2],
    [3, 1, 0.2, 1.1],
  ] as const;
  const height = (x: number, y: number) =>
    hills.reduce(
      (sum, [across, down, tall, start]) =>
        sum + tall * Math.sin((turn * (across * x + down * y)) / cells + start),
      0,
    );
  // Where a line of one height crosses the sides of each cell, joined up (marching squares).
  let d = "";
  for (let level = -2.6; level <= 2.8; level += 0.42)
    for (let y = 0; y < cells; y += 1)
      for (let x = 0; x < cells; x += 1) {
        const corners = [
          [x, y],
          [x + 1, y],
          [x + 1, y + 1],
          [x, y + 1],
        ].map(([a, b]) => ({ a: a!, b: b!, over: height(a!, b!) - level }));
        const crossings = corners.flatMap((from, i) => {
          const to = corners[(i + 1) % 4]!;
          if (from.over < 0 === to.over < 0) return [];
          const along = from.over / (from.over - to.over);
          return [[from.a + along * (to.a - from.a), from.b + along * (to.b - from.b)]];
        });
        for (let i = 0; i + 1 < crossings.length; i += 2) {
          const [from, to] = [crossings[i]!, crossings[i + 1]!].map(([a, b]) =>
            [a!, b!].map((n) => tenth((n * size) / cells)).join(" "),
          );
          d += `M${from}L${to}`;
        }
      }
  return svg(
    size,
    size,
    `<path d="${d}" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>`,
  );
});

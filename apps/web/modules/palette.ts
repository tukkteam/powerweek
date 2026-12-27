/**
 * What a module can be drawn with, by name: its colours, its icons and what its card can have
 * behind it. Plain data, shared by the kernel (which lets a person choose among them, by hand or
 * by voice), the assistant and the views. How each one is drawn is in `look.tsx` and
 * `background.tsx`; what people call it, in the dictionaries.
 */

/**
 * Tone names, in the order a person chooses from: round the colour wheel. Each is a pair of
 * colours (Night, Day) in the tokens. There are seven on purpose: every pair must stay apart for
 * people with red-green colour blindness, and `packages/design-tokens/scripts/tones.mjs` fails
 * the build when a new one does not.
 */
export const TONES = ["rose", "orange", "sand", "volt", "teal", "blue", "violet"] as const;
export type Tone = (typeof TONES)[number];

/** Icon names, grouped by what they are about: time, body, food, care, work, home, fun. */
export const ICONS = [
  "calendar-clock",
  "calendar-days",
  "alarm-clock",
  "list-checks",
  "sticky-note",
  "pencil",
  "bookmark",
  "flag",
  "target",
  "repeat",
  "chart-column",
  "dumbbell",
  "bike",
  "footprints",
  "trophy",
  "flame",
  "zap",
  "mountain",
  "waves",
  "utensils",
  "salad",
  "apple",
  "coffee",
  "cooking-pot",
  "droplets",
  "shopping-cart",
  "heart",
  "heart-pulse",
  "pill",
  "moon",
  "sun",
  "shower-head",
  "sprout",
  "smile",
  "brain",
  "sparkles",
  "briefcase",
  "laptop",
  "book-open",
  "graduation-cap",
  "lightbulb",
  "house",
  "wallet",
  "piggy-bank",
  "paw-print",
  "baby",
  "users",
  "car",
  "plane",
  "gift",
  "music",
  "gamepad-2",
  "palette",
  "camera",
  "star",
  "clapperboard",
] as const;
export type IconName = (typeof ICONS)[number];

/**
 * What a card can have behind it, from the plainest to the most drawn: light first, then shapes.
 * They take the module's colour, so there is one of each and not one per colour. A plain card has
 * none.
 */
export const BACKGROUNDS = [
  "tint",
  "halo",
  "aurora",
  "horizon",
  "stripes",
  "dots",
  "grid",
  "capsules",
  "track",
  "relief",
  "waves",
] as const;
export type BackgroundName = (typeof BACKGROUNDS)[number];

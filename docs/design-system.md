# Design system

PowerWeek looks like an athletic scoreboard: a dark ground, one electric colour (**volt**, `#d4ff3a`), wide uppercase type and a week that pulses. Night (dark) is the primary theme; Day (light) mirrors it.

The system was designed with Claude's design tools and is published as a Claude Design System artifact. The **same `tokens.json`** lives in this repo at [`packages/design-tokens/tokens.json`](../packages/design-tokens/tokens.json), so design and code share one source.

## Tokens to CSS to Tailwind

```
packages/design-tokens/tokens.json   (edit here, or in the design artifact and copy back)
        │  pnpm tokens  (scripts/build.mjs; CI runs it with --check)
        ▼
packages/design-tokens/tokens.css    :root / [data-theme="dark|light|system"] custom properties
packages/design-tokens/motion.ts     the motion tokens for TypeScript (@powerweek/design-tokens/motion)
        │  @import in apps/web/app/globals.css; motion.ts through apps/web/lib/motion.ts
        ▼
Tailwind utilities                   bg-surface, text-ink-muted, border-line, ease-standard, …
```

Themes switch by setting `data-theme` on `<html>` (`dark`, `light` or `system`); the choice is stored in `localStorage` and applied before first paint.

## Colour rules

| Token                             | Use                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `bg`, `surface`, `surface-raised` | Page ground, cards, things that float (dock, receipt, dialogs)                                      |
| `ink`, `ink-muted`                | Primary and secondary text (≥ 6:1 on every ground, both themes)                                     |
| `line`, `line-strong`             | Hairlines; control borders (≥ 3:1)                                                                  |
| `volt` + `on-volt`                | The only loud fill: primary buttons, the microphone orb. Text on it is `on-volt`                    |
| `volt-ink`                        | Volt as text, thin marks or small fills on light grounds (olive in the Day theme so it stays ≥ 5:1) |
| `agenda`, `train`, `fuel`         | Category colours, always paired with an icon or a label                                             |
| `danger`                          | Errors and destructive actions, always with an icon and a word                                      |
| `focus`                           | 2 px solid focus ring, offset 2 px                                                                  |

Every text pair passes WCAG AA in both themes; the palette was checked with a contrast script before it was published.

## Type

- **Archivo** (variable, self-hosted with `next/font`): display styles at `font-stretch: 125%`, weight 900, uppercase (`type-display-xl`, `type-display`); `type-title` at 112%; UI text at normal width (`type-heading`, `type-body`, `type-caption`).
- **Geist Mono** for data: `type-numeric` (times, sets × reps, tabular figures) and `type-label` (uppercase tags, letter-spacing 0.12em).

## Signature components

| Component      | Where                                                       | Notes                                                                                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Week Pulse     | `components/app/week-pulse.tsx`                             | Seven capsules, Monday first, length = day load; today in volt; pulses while listening. Phones: a row above the day. Desktop: a column beside the Day Bar, same height, so tall days stay balanced                                            |
| Week Stack     | `components/app/week-stack.tsx`                             | The Week Pulse split by module: what each module on screen plans, stacked in each capsule in its tone                                                                                                                                         |
| Day Bar        | `components/app/day-bar.tsx`                                | The day as one progress bar (06:00–24:00): a volt rail fills with the clock; any module places blocks and markers on it                                                                                                                       |
| Agenda bars    | `modules/agenda/views.tsx`                                  | Timed items are progress bars from start to end with a status (Ahora, En 2 h, Hecho); untimed items keep a round tick                                                                                                                         |
| Meal capsules  | `modules/fuel/day.tsx`                                      | Every meal is the same capsule, its name, dish and tick in the same columns. The next one is lit in the full tone; ticked, its light travels to the one after. Dashed: nothing decided                                                        |
| Training board | `modules/train/views.tsx`, `exercise-sheet.tsx`             | Muscle map + one illustrated tile per exercise, sets drawn as volt pills, one "workout done" button. No per-exercise ticks                                                                                                                    |
| Move art       | `modules/train/move-art.tsx`                                | Exercise line drawings used as CSS masks, so they paint in the current colour. Animated: frames 1 → 2 → 3 → 2 with cross-fades                                                                                                                |
| Muscle map     | `modules/train/muscle-map.tsx`                              | Low-poly front and back figures; muscles glow in four steps of volt by training volume                                                                                                                                                        |
| Week board     | `components/app/week-view.tsx`                              | Reading wraps cards into rows. Overview shows a short fact per module. Hover, focus or press and hold to peek                                                                                                                                 |
| Panel          | `components/app/panel.tsx`                                  | The cards, always live and always in reach. A click on an empty part selects one: its edge lights up, with a bar (open, look, take off) and a corner to pull. Drag to move; each change saves itself                                          |
| Module desk    | `components/app/module-desk.tsx`                            | The welcome for a blank screen: tiles that tremble, tap to add, move by hand or with the keys, "Start" saves                                                                                                                                  |
| Module look    | `components/app/look-dialog.tsx`                            | A module's name, one of seven colours, one of eleven backgrounds or none, and one of 56 icons, with its real card above, wearing every choice as it is made. Saved as one change                                                              |
| Module card    | `components/app/module-card.tsx`, `module-slot.tsx`         | The chrome module cards share, and the slot that gives a module its tone and contains its failures                                                                                                                                            |
| Card surface   | `components/app/card-surface.tsx`, `modules/background.tsx` | What every card stands on: its ground, its edge and what its person put behind it                                                                                                                                                             |
| Voice Dock     | `components/app/voice-dock.tsx`                             | Mic on the left, growing text field, send arrow on the right once there is text. Hold on mobile or click twice on desktop to record. Review by default. Enter sends, Shift+Enter adds a line. On phones the keyboard waits for a tap to edit. |
| Change Receipt | `components/app/change-receipt.tsx`                         | `+` added, `~` changed, `→` moved, `−` removed; Undo; auto-dismiss unless hovered or focused                                                                                                                                                  |

### Voice Dock

Long dictation and drafts use the full width above the controls. The number of visible lines follows the visual viewport, leaving room for the header, notices, keyboard and safe area. Collapse a draft to check the plan and expand it to return to the same place. Scrolling over the dock stays inside it, including at the first and last line.

The speech bubble opens the optional conversation panel. **Keep chatting** starts at the receipt that was just shown. The dialog sits at the right on desktop and fills a phone screen. Its history and new-conversation buttons never change the plan. See [the assistant](assistant.md#quick-messages-and-optional-conversations) for retention and privacy.

### Module tones

Every module keeps one colour everywhere. A module names a **tone** and the host sets it on the element that wraps the module (`toneStyle` in [`modules/look.tsx`](../apps/web/modules/look.tsx)); inside, views never name a colour: they write `text-tone`, `bg-tone`, `bg-tone/15`. That is what lets a new module, or a person, pick a colour without touching a view. The tone a module names is only the one it comes with: each person can choose another of the seven, another icon and another name ([ADR 0019](adr/0019-a-module-wears-the-look-its-person-gives-it.md)), and something behind its card ([Card backgrounds](#card-backgrounds)).

There are seven tones: `blue` (Agenda), `volt` (Training, the brand colour), `orange` (Meals), `sand` (Notes), `teal` (Habits), `violet` and `rose`. Each is a pair of colours, Night and Day. A box with text in it is a tint of the tone (`bg-box`, `bg-box-soft`), the ring of a tick most of it (`border-mark`), and bars and fills the full tone; how much each takes is in the `tint` tokens.

A tone has four jobs, and [`scripts/tones.mjs`](../packages/design-tokens/scripts/tones.mjs) checks them all on every build:

- **Text:** at least 4.5:1 on `bg`, `surface` and `surface-raised`.
- **Fill:** at least 4.5:1 under text in the `bg` colour.
- **Next to another tone:** every pair stays apart for people with red-green colour blindness (OKLab ΔE×100 of 8 or more under simulated protanopia and deuteranopia) and for full colour vision (15 or more). That is why there are seven tones and not more: the four added to the brand's three were computed, not picked by eye, and a tone that sits too close to another fails the build.
- **Behind a card:** with all of its wash there, every text at 4.5:1 or more and the ring of a tick at 3:1 or more, and the same in a box and on a plain card.

One pair is a known exception: by Day, Training (`volt`) and Meals (`orange`) are hard to tell apart with red-green colour blindness (4.6). Both colours predate the check, and changing either is a brand decision. Tones are never the only cue: every module also has an icon and a name.

### Reading the week

The date opens the day in both modes. Reading gives cards room to wrap and uses the same surface, name, icon and tone as Today. A tap opens the day. Overview fits the days into short rows with each module’s glance. At phone widths the rows replace the chart and keep just the icon and the figure. Tap a filled cell to inspect it without leaving the week. The browser remembers the mode locally in `pw-week-view`.

The mode selector uses the same sliding highlight as Today and Week. Hover or focus for a preview, Escape to dismiss. The gap above or below the card belongs to the preview so you can move into it and scroll without moving the week. Space or a long press opens the scrollable detail sheet, with an action to open the day. Days with nothing planned keep a single free-day button. The chart jumps to each date and respects reduced motion.

### Daily panels

After moving, resizing, adding or hiding a card, the receipt offers the group and the selected weekday. A dot marks days with their own panel in the pulse. Press the panel heading to include or remove weekdays, or the reset arrow to go back to the default. The week board follows each grid in reading order. Both themes use the same controls.

### Card backgrounds

A card can have one of eleven backgrounds, or none, which is how every module comes ([ADR 0020](adr/0020-card-backgrounds.md)). The browser draws them in the module's own tone, from a few lines each in [`modules/background.tsx`](../apps/web/modules/background.tsx): nothing is downloaded and nothing moves.

| Name       | In the app         | What it is                                                 |
| ---------- | ------------------ | ---------------------------------------------------------- |
| `tint`     | Tinte, Tint        | The plain colour, a little less at the foot                |
| `halo`     | Halo               | A glow from the corner where the name is                   |
| `aurora`   | Aurora             | Three glows, of its tone and the two next to it            |
| `horizon`  | Horizonte, Horizon | The light over the edge of a planet, at the foot           |
| `stripes`  | Franjas, Stripes   | Three bands across, each narrower, as on a sports shirt    |
| `dots`     | Puntos, Dots       | Dots that grow towards the far corner                      |
| `grid`     | Cuadrícula, Grid   | Squared paper, fainter away from the top corner            |
| `capsules` | Cápsulas, Capsules | The Week Pulse, at the foot                                |
| `track`    | Pista, Track       | The lanes of a running track, taking the bend              |
| `relief`   | Relieve, Contours  | The contour lines of a map, clearer towards the far corner |
| `waves`    | Ondas, Waves       | Three waves, one over another, at the foot                 |

**The rule: a background is a shape cut out of the wash.** The wash of a tone is the most of it that can be behind a card and leave its text readable: a token per tone and theme (`wash-*` in `tokens.json`), checked on every build. A drawing takes its colour from `var(--wash)`, all of it or part, and never another colour, so it is right in seven tones, by Night and by Day, without checking each one. Only `aurora` takes two more tones, and `background.test.ts` checks every point of it.

To add one:

1. Its name goes in `BACKGROUNDS` ([`modules/palette.ts`](../apps/web/modules/palette.ts)), and what people read, in both dictionaries (`modules.look.backgrounds`). The types ask for them all.
2. Its drawing goes in `DRAWN`: a `background` of gradients of the wash, or a `mask` that says which part of it to keep. Measure it in pixels from the foot or a corner, so that it stays the same size while a card is resized, and end it well at any size: repeat it, or let it fade before it runs out.
3. A few words in the assistant's rule about looks ([`lib/assistant/prompt.ts`](../apps/web/lib/assistant/prompt.ts)) say what it looks like, so that "the map with lines" finds it.
4. Look at it on the smallest card and on one as wide as a desktop, in both themes: `/es/dev/cards?background=<name>&tone=<tone>` (`pnpm dev`).

It needs no migration: the database checks only that it is shaped like a name.

**What sits on a card.** A box with text in it is `bg-box` (`bg-box-soft` when what it says is over or undecided) and the ring of a tick is `border-mark`. On a card with a background those boxes are opaque, so that no drawing runs through the text. Unlit meal capsules use a neutral ground (`quiet-meal`) with a fine edge in the tone to keep them distinct even on a solid wash. Empty slots keep their dashed edge. Never make text fainter with `opacity`: what is checked is `ink`, `ink-muted` and the tone as they are. [`e2e/app/backgrounds.spec.ts`](../apps/web/e2e/app/backgrounds.spec.ts) measures every text, icon and tick of the five cards against the pixels under it, in both themes.

**More contrast.** For someone who asks their system for more contrast, or uses forced colours, there is no drawing, and the edge of the card takes the whole tone.

### Bars all the way down

The Week Pulse is the model for the whole interface: quantities are drawn as bars that grow. The week grows by load (Week Pulse, Week Stack), the day fills with the clock (Day Bar), each appointment fills from its start to its end, a meal's capsule goes from dashed to faint to lit and the sets of an exercise are pills. Prefer a bar to a number, and a number to a sentence.

### Meal options

A meal slot can hold a range of options ("abanico") instead of one dish, shared by the week or for one day. While the next meal has nothing chosen, its capsule is an empty dashed outline that asks ("¿Qué te apetece?") and the options hang under it as bubbles. Tapping one makes it grow into the capsule, carrying its text and lighting it; the others fade and the meals below close up. Tapping the capsule opens them again. A meal that is not next shows a small ring per option, and the bubbles come out of those rings. Its marker on the Day Bar, if it has a time, is dashed until you choose ([ADR 0017](adr/0017-meals-next-first.md)).

### Training without ticks

At the gym nobody wants to tick boxes between sets. Exercises are tiles you glance at: the movement drawn, the sets as pills, reps and load in mono. Opening a tile shows the animated movement, its three phases and the muscles it works. The session is marked done once, with one button.

### Exercise illustrations

> **Deprecated.** The drawn frames below are superseded by the mannequin (next section, [ADR 0013](adr/0013-mannequin.md)), which draws every move in the catalogue. They are kept only as a fallback for a move with no figure yet, and are due to be removed ([#35](https://github.com/tukkteam/powerweek/issues/35)). Do not build on them.

Drawings come from the move library (see [ADR 0008](adr/0008-move-library.md)): 302 exercises with three frames each, served from `apps/web/public/moves/<slug>/<frame>.svg`. They are masks, never `<img>`, so the brand colour drives them; frame 1 is the still image, and animation only runs on hover, focus or in the exercise sheet (and never with reduced motion). Credits: Workout Guide by Bryl Lim, based on Everkinetic, CC BY-SA 4.0.

Upstream, the three frames of an exercise are three separate drawings: hair-thin lines in one, marker-thick in the next, at slightly different sizes and places, so played in a row they flickered and jumped. `pnpm moves` therefore redraws the whole library with one pen (`scripts/moves/art.mjs`):

- **One line weight.** Each frame is reduced to the line down the middle of every stroke and drawn again as a stroked path. Every frame of every exercise has the same `stroke-width` (`PEN.weight`, in units of the 512 canvas), round ends and round joins. To make the whole library bolder or finer, change that one number and run `pnpm moves`.
- **Figures, not anatomy.** Seen at the size of a card, the marks inside a figure (muscles, creases, the plates of a weight stack) crowd it. They are taken out and the outline, the limbs, the head, the clothes and the machine stay. A line is kept when it is the edge of something (it has a different area on each side) and dropped when it is drawn on something (the same area on both sides); when the drawing leaves that unclear, the line stays. `PEN.mark` sets how long a mark may be and still be dropped; 0 keeps every line.
- **Frames that sit on each other.** The frames of an exercise are moved and scaled (never bent) until what stays still lies in the same place: the floor for nearly everything, the bar where the body hangs from one (`anchorOf`). Where nothing stays still (jumps, dips) upstream's placement is kept.
- **The same fit.** Every exercise fills the canvas up to the same margin, so cards look alike.
- **In-between poses, where they hold together.** Upstream draws three key poses. Between each pair, `scripts/moves/tween.mjs` draws a pose halfway: it matches the silhouette of one key to the next, point by point, and bends the first drawing until every point is halfway there (`1-2.svg`, `2-3.svg`). Two drawings of a figure that differ a lot cannot be matched reliably, and a wrong match tears the figure, so each in-between is checked against itself (drawn from either key, it must be the same pose) and kept only if it passes (`PEN.tween`). 218 of the 604 possible in-betweens pass today; `MOVE_BETWEENS` in `moves-data.ts` lists which moves have them.
- **A rhythm like a repetition.** Every loop has the same eight steps, there and back through five poses (`moveLoop` in `modules/train/move-art.tsx`): it rests on the first and last key and moves through the in-betweens and the middle key. Where a move has no in-between, the middle key holds that step. Each change is a short overlap, so the drawing never dims (`pw-frame-*` in `app/globals.css`).

The key poses are upstream's. An in-between is an interpolation, not a drawing of the real movement: it is right for the eye at a fifth of a second, and it is why a move whose keys are too different to interpolate has none. `modules/train/move-art.test.ts` checks the committed files (one weight, inside the canvas, no empty frame), and `scripts/moves/moves.test.mjs` the pipeline. `pnpm moves --report FILE` writes what was done to each move. To look at the whole library playing at once, run `pnpm dev` and open `/es/dev/moves` (development only).

### The mannequin

Instead of drawings, a jointed figure performs the exercise ([ADR 0013](adr/0013-mannequin.md)). `MoveArt` uses the mannequin for every move it knows and the drawn frames for any it does not. See them at `/es/dev/figure` (`pnpm dev`), or draw some to a PNG with `pnpm figure`.

- **The figure** is the one on safety signs, road signs and the doors of public toilets, a language made to be read small and at a glance. It is built on the unit system of the standard pictorial figure (ISO 3864-3, Annex A, as set out in the AEM pictorial guidelines): 12 units tall; a trunk 2 units wide; a round head 1.75 units across that does not touch the body; limbs 1 unit wide ending in half circles, normally without hands or feet; pivots at shoulder, elbow, hand, hip, knee and foot, and proportions that never change as it moves. Two legs side by side are exactly as wide as the trunk, so the trunk carries on into the legs with no step, and the arms are bars beside the trunk rather than part of it. `BODY` in `rig.ts` holds the measurements; ours differ only in limbs a little under a unit wide, which leaves a hairline between the legs.
- **Depth**, which a flat sign does not need and an exercise does: limbs on the far side are dimmer and gear is dimmer than the figure, so the eye finds the person first. Every part of the picture (the head, the trunk, each arm, each leg, each piece of gear) is set off by the same thin gap from whatever lies behind it, so the outline is whole wherever two things overlap. A leg on the near side joins the trunk without a gap. A step or footplate with `contact: true` also meets the foot without a gap. `GAP` in `scene.ts` is its width.
- **A pose** is joint angles in a trainer's words (`modules/train/figure/rig.ts`): `{ lean: 40, legs: { flex: 100, bend: 112 } }` is the bottom of a squat. A limb can instead be told what to hold: `reach` (a point in space), `grip` (a point on the body, such as a bar across the shoulders) or `plant` (where a foot stands). The figure stands 100 units tall; x is to its right, y up from the floor, z the way it faces.
- **Wrist movements** use `arms: { bend: 90, wrist: 45 }` to swing a weight around the wrist with the forearm held still. Positive angles bend in the same direction as the elbow. Set `wrist: 0` for a straight grip. Use the angle in every key of that arm or leave it out throughout. Without it, or with a fixed target (`reach` or `grip`), the hand anchor stays at the wrist. Only the seated wrist curl and wrist extension use this angle. A short rounded end bends with the grip, so the bar or dumbbell stays visibly connected to the forearm. The elevated view keeps the grip visible between the weights. These two lifts use `place: "front"` on the weight so that the plates and exposed shaft overlap the arms. The shaft stops at each grip and resumes on the other side.
- **Calf raises** extend the working leg to a short rounded foot. Set `sole` in each key to the vector from the ball of the foot to its tip along the support. Use `SOLE` on a horizontal surface. With this field, `point` measures the heel angle from that surface and `plant` targets the ball of the foot. The standing raises pin the forefoot, the seated raise plants it and the leg press moves the sled with it. Only the standing machine needs extra head `clearance` for its shoulder pad. A loaded `lever` carries a plate partway from its fixed pivot to the pad.
- **Gear** is a set of parts drawn in space (`Gear` in `gear.ts`): weights (`barbell`, `landmine`, `dumbbells`, `kettlebell`, `plate`, `ball`), things to rest on (`bench`, `pad`, `box`), and lines (`bar`, `rail`, `handle`, `cable`, `rope`). A part can be fixed to a joint of the figure instead of a point, so a cable follows a hand and a roller pad an ankle. A machine is a few parts: a seat pad, a back, a post, a weight stack and the one lever the body moves; `library/kit.ts` has the usual combinations. A new part is one more case in `drawGear` and `reachOf`. The rules that keep gear from looking improvised:
  - **One set of sizes.** A plate, a dumbbell and a kettlebell measure the same in every exercise (`BARBELL`, `DUMBBELL`, `KETTLEBELL` in `gear.ts`), and a shape is drawn at its size, with no edge added round it.
  - **Round weights are short cylinders** seen from wherever the view is: a disc end on, a bar with soft ends edge on, and the outline of the two rims in between.
  - **The nearer of two is larger.** Of the two plates of a barbell or two dumbbells, the one nearer the viewer is drawn larger and the other smaller, by how far apart in depth they are (`nearer`); a pair that is nearly level, as in a view from the front, is drawn all but alike. The two heads of one dumbbell always match.
  - **Each piece has its place among the parts of the figure.** A barbell seen from its end has one plate beyond the figure and one this side of it; seen across, it is one thing behind the figure, whose hands close round the bar. A dumbbell goes with the arm that holds it, the hand between its heads. A kettlebell hangs the way the arms point, a gap short of the hands, and is drawn facing the viewer from any side: a ball with a loop is what says kettlebell. The lines of a machine (rails, posts, cables) are one piece, so they join.
  - `/es/dev/figure` shows every piece held or used, seen from four sides. Look there after changing one.
- **An exercise** is a layout: a view (`yaw`: 0 face on, 90 from the side), its gear and two or more key poses. Zoom and position are worked out so everything fits. Exercises live by family in `figure/library/` (`barbell.ts`, `machine.ts`, `core.ts`…), built from `library/kit.ts`: the usual views, the usual places a body is put (on a bench, on the floor, on a seat, hanging) and gear in several pieces.
- **To add or change one**, copy the exercise most like it, change the numbers, and look: `pnpm figure <slug>` draws three stills to `tmp/figure.png` (`--turn` shows one pose from eight sides, `--family cable` a whole file, `--missing` what the catalogue still lacks) and prints what the tests would find wrong. Three things to know: a limb is posed the same way in every key (by angles in all of them, or by `reach`, `grip` or `plant` in all of them), since poses are blended field by field; whatever rests on the floor rests on it, neither sunk nor floating; and variants of one movement share their numbers, so they differ only in what makes them different.
- **Movement** is computed as it plays: poses are blended by angle, so limbs swing round their joints, and the loop rests at either end of a repetition. For continuous motion, `loop: "cycle"` visits equally spaced keys at a steady pace and blends the last into the first. See `/es/dev/figure/cycling` in development. Bikes and the elliptical use a full turn with opposite pedals attached to the ankles. Nothing is stored per frame. `figure.test.ts` checks every exercise all the way round its loop (`checks.ts`): bones keep their length, nothing goes through the floor or off the canvas, every limb is posed one way.

## Voice and copy

Spanish first (tú), English second, same tone: imperative, short and warm. "Dile a tu semana qué hacer." / "Talk your week into shape." Sentence case except display styles and labels. Times in 24 h, `4 × 8` with the multiplication sign, `80 kg` with a space. Empty states quote a real command. No emoji in the interface.

## Motion and accessibility

Motion has its own guide: **[docs/motion.md](motion.md)**. It covers the tokens (including `tempo`, the one dial for the whole app's pace), the recipes to use for dialogs, screens and the rest, the six principles, reduced motion and what the build checks.

### Moving things by hand

Dragging feels the same wherever it happens, because one piece of code does it: `useDrag` (`components/app/use-drag.ts`). The panel's cards and the welcome desk's tiles use it, and so should anything new that is moved by hand.

- **It rises** as it is picked up: a little bigger, with the `shadow-float` of things that float, and a light buzz on phones that can.
- **It stays under the finger**, pixel for pixel, and the page scrolls under it near the top and the bottom of the window.
- **The others make room** on a spring as it passes, and turn round without stopping if it goes back.
- **It lands on the same spring** at the speed of the hand, so it can be thrown a little. On its way it can be caught again. Escape puts everything back.
- **A finger rests on a thing to lift it** and scrolls the page otherwise. A handle is dragged at once.
- **The keyboard does the same**: Space or Enter picks it up and lets it go, the arrow keys, Home and End move it, Escape puts it back. Each step is announced in a live region, in the interface language.
- **With reduced motion** nothing rises or glides; it still goes with the hand.

How to use it, step by step: [Moving things by hand](motion.md#moving-things-by-hand) in the motion guide.

### Accessibility

Hover details appear after 320 ms and never take the pointer; on touch screens a 450 ms press opens the same detail as a bottom sheet, and a normal tap always opens the day. Touch targets are at least 44 px, icon-only buttons have labels, dialogs use the native `<dialog>` element and say their name as they open, and the receipt and notices are live regions. A dialog closes with its button, with Escape, with a press outside it and, on a touch screen, by pulling it down; the last two never take away something written in it ([Motion](motion.md#pulling-a-dialog-away)). The focus goes back to what opened it.

Arranging the panel works with a mouse, a finger and a keyboard, and there is no mode to enter ([ADR 0018](adr/0018-select-in-place.md)). A click on an empty part of a card selects it: its edge lights up in its tone, and over it comes a small bar to drag it by, open it whole, change how it looks or take it off. A mouse also drags a card from anywhere on it, and pulls the corner that shows when it passes over; a finger lifts a card by resting on it, so the page still scrolls. What has an action of its own keeps it: a tick ticks, and only a drag of 10 px or more takes the card instead. Each card has a frame to focus: Space or Enter selects it, the arrow keys move it a cell at a time (Home and End to either end) and, with Shift, resize it; Escape goes back one step, and each step is announced in a live region, in the interface language. A change is saved as the card is let go, or once the keys rest, and a small receipt offers to undo it; the next change dismisses it, so on a phone it never covers the cards. The grid's cells show only while a card is in hand. How a card feels in the hand is the same everywhere ([above](#moving-things-by-hand)). Held near the top or bottom of the window it scrolls the page as far as the page goes; a card picked up there waits until it moves towards that edge (`edgeScroll` in `lib/arrange.ts`), and one moved with the keys is kept in sight. How it is done is said once, over the panel, until a card is first selected. Cells, columns and sizes are never shown: they are how the screen is stored, not how anyone thinks of it.

The welcome desk's tiles are put in order the same three ways: dragged, picked up by their grip with the keyboard, or a place at a time with the two buttons on each tile, which need no dragging at all. All of them say the place a module ends up in ("Meals, position 2 of 3").

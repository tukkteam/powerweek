# Motion

PowerWeek should move like a well-made Apple app, and move the same way everywhere. That rests on three things, each in one place:

1. **The dial**: every speed, curve and spring is a token in [`packages/design-tokens/tokens.json`](../packages/design-tokens/tokens.json), under `motion`. Change a value there and the whole app moves differently.
2. **The recipes**: shared pieces of code for each kind of motion (a dialog, a screen change, a moving highlight, a list arriving). A new feature picks a recipe and gets the motion for free.
3. **The checks**: the build fails when an easing or a duration is typed in by hand, when a dialog skips its recipe, or when a screen forgets to slide.

If you're adding something that moves, read [Recipes](#recipes-what-to-use-for-what) and the [checklist](#checklist-for-a-pull-request-with-motion). If you want the app to feel different, read [The dial](#the-dial-change-how-the-whole-app-moves).

## The dial: change how the whole app moves

`tokens.json` → `motion` holds four groups. `pnpm tokens` turns them into CSS variables (`tokens.css`) and a TypeScript module (`motion.ts`, imported through `apps/web/lib/motion.ts`). Both are generated: never edit them by hand.

### Tempo

`motion.tempo` is a single number that multiplies every duration, every spring's response and the stagger step at build time. It's the knob for "everything a bit calmer" or "everything a bit snappier":

| `tempo` | Feel                                    |
| ------- | --------------------------------------- |
| `0.9`   | A tenth quicker everywhere.             |
| `1`     | The design as drawn (the default).      |
| `1.15`  | Calmer, more fluid: 15 % slower.        |
| `1.3`   | Noticeably slow; good for a demo video. |

It accepts 0.5 to 2. Loops (the wobble of the welcome desk's tiles, the listening bars) keep their own rhythm.

### Springs

Movement uses springs, described as in SwiftUI: `response` is how long one swing takes without damping, in seconds (smaller is faster); `damping` is how quickly it stops swinging (1 never overshoots, lower values bounce more). The build simulates each spring and writes it two ways: a CSS `linear()` curve with the time it takes to settle (`--spring-bouncy`, `--spring-bouncy-duration`), and the stiffness and damping the `motion` library takes (`physics("bouncy")`). CSS and `motion` therefore play exactly the same spring.

| Token           | Response | Damping | Settles in | Use it for                                                                 |
| --------------- | -------- | ------- | ---------- | -------------------------------------------------------------------------- |
| `spring-snappy` | 0.28 s   | 0.85    | 400 ms     | Presses, toggles, a dialog closing: quick, almost no bounce.               |
| `spring-smooth` | 0.4 s    | 1       | 600 ms     | Moving between screens, one dialog turning into another: no bounce at all. |
| `spring-bouncy` | 0.38 s   | 0.72    | 620 ms     | A dialog opening, a pill sliding, a card dropped: about 4 % overshoot.     |

### Durations and easings

For fades, colour and anything that isn't movement.

| Token               | Value                               | Use it for                                                                      |
| ------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| `duration-instant`  | 150 ms                              | Press feedback, hover colour, and the longest fade allowed with reduced motion. |
| `duration-quick`    | 200 ms                              | Fades, colour, borders, shadows.                                                |
| `duration-base`     | 260 ms                              | Small movements: a bar growing, a card rising in.                               |
| `duration-slow`     | 440 ms                              | Larger movements: the Day Bar resizing, blocks gliding, content arriving.       |
| `duration-glide`    | 700 ms                              | Progress: fills and numbers moving to a new value slowly enough to follow.      |
| `duration-stagger`  | 40 ms                               | The step between things arriving one after another.                             |
| `easing-standard`   | `cubic-bezier(0.2, 0.8, 0.2, 1)`    | The default: arriving, gliding, fading. Starts fast, lands softly.              |
| `easing-emphasized` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Small things that grow or pop in. Overshoots.                                   |
| `easing-exit`       | `cubic-bezier(0.3, 0, 1, 1)`        | Things leaving. Starts slow and gets out of the way.                            |
| `easing-sway`       | `cubic-bezier(0.42, 0, 0.58, 1)`    | Loops that go back and forth.                                                   |

### Changing a value

1. Edit `tokens.json` (the `usage` text says what each token is for; keep it true).
2. Run `pnpm tokens`.
3. Run `pnpm dev` and open **`/es/dev/motion`**: every spring, easing and duration side by side, and the recipes (a dialog, a hand-over, a cascade) to try. Each track can be sent back mid-flight to feel how the motion turns round.
4. Commit `tokens.json` with the generated `tokens.css` and `motion.ts`. CI fails if they disagree.

Want a new kind of motion that no token expresses? Add a token rather than a one-off value, with a `usage` line, and use it.

### Where the tokens are read

- **CSS**: `var(--easing-standard)`, `var(--duration-quick)`, `var(--spring-bouncy)` with `var(--spring-bouncy-duration)`.
- **Tailwind**: `ease-standard`, `ease-emphasized`, `ease-exit`, `ease-sway`; `duration-(--duration-quick)`. Tailwind's own `ease-in`, `ease-out` and `ease-in-out` are removed. A bare `transition` or `transition-colors` uses `duration-instant` and `easing-standard`.
- **TypeScript** (`@/lib/motion`): `durations`, `easings`, `bezier`, `springs` and `tempo`; `physics(name)` for `motion`; `springEasing(name)` for the Web Animations API (with a fallback for browsers without `linear()`); `ease(name)` to ease a number by hand on the same curve.

## Recipes: what to use for what

| You are building                                    | Use                                                                                                                                                                                                                                                                                                                                                                                                              | What you get                                                                                                                                                                      |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A form for a module (add or edit something)         | `EditorDialog` (`components/app/editor-dialog.tsx`)                                                                                                                                                                                                                                                                                                                                                              | All of the dialog motion below, plus a form that sends one operation.                                                                                                             |
| Any other dialog, sheet or popover                  | A native `<dialog>` with `useDialogMotion(ref)` (`components/app/use-dialog-motion.ts`)                                                                                                                                                                                                                                                                                                                          | Grows out of what was tapped and shrinks back into it, by `close`, Escape, a press outside or [a finger](#pulling-a-dialog-away). Interruptible.                                  |
| A detail whose button opens another dialog ("Edit") | `handOff()` from `useDialogMotion`, then open the other dialog                                                                                                                                                                                                                                                                                                                                                   | One window that changes size and content, instead of one leaving and another arriving. See `exercise-sheet.tsx`.                                                                  |
| Content arriving inside a dialog or panel           | `className="pw-stagger"` on the container                                                                                                                                                                                                                                                                                                                                                                        | Each child rises in, `duration-stagger` after the one before.                                                                                                                     |
| A new screen in the app                             | Wrap the page in `<PageSlide>`; add it to `SCREENS`; links use `slideTo(from, to)`                                                                                                                                                                                                                                                                                                                               | The screen slides in from the side its tab is on, the header holds still. `components/app/page-slide.tsx`.                                                                        |
| Content that changes in place (the day, a step)     | `<SwapSlide at={index}>` around it (`components/app/swap-slide.tsx`)                                                                                                                                                                                                                                                                                                                                             | The new one slides in from the side it lies on, the old one leaves by the other. Never remounts or waits.                                                                         |
| A module's count under a screen's title             | `<ModuleCount>` (`components/app/module-count.tsx`), one per module and screen                                                                                                                                                                                                                                                                                                                                   | Between Today and the week board it moves from one place to the other, over the screens that slide.                                                                               |
| A segmented control or tabs with a moving highlight | One element clipped to the active option (`pw-tab-pill`, `useTabPill` in `use-tab-pill.ts`)                                                                                                                                                                                                                                                                                                                      | The highlight slides sideways from option to option on a spring, wherever the page is scrolled.                                                                                   |
| Something appearing once (a card, a toast, a row)   | `pw-rise` (moves up a little), `pw-fade` (only fades), `pw-pop` (small things)                                                                                                                                                                                                                                                                                                                                   | An entrance on the tokens, already handled for reduced motion.                                                                                                                    |
| A bar that draws itself                             | `pw-reveal`                                                                                                                                                                                                                                                                                                                                                                                                      | Clips in from the left.                                                                                                                                                           |
| A number that changes                               | `useTween(value)` (`lib/use-tween.ts`)                                                                                                                                                                                                                                                                                                                                                                           | Rolls to the new value on the same curve and time as a progress fill.                                                                                                             |
| Live speech or a draft wraps                        | `useDockMotion` in `components/app/use-dock-motion.ts`                                                                                                                                                                                                                                                                                                                                                           | On `spring-smooth`, move the top edge and reveal the new lines. Scale only the straight sides and shadow. The microphone stays put. Reduced motion lays out the text immediately. |
| Something pressed                                   | Nothing: any `button` or `role="button"` already presses; `pw-pressable` for a link                                                                                                                                                                                                                                                                                                                              | Sinks and dims at once, springs back, lets go when you slide off. See [Pressing](#pressing).                                                                                      |
| A box with a long press                             | `useLongPress` and `pw-press`                                                                                                                                                                                                                                                                                                                                                                                    | The press, then a slower sink while held; one buzz when it fires.                                                                                                                 |
| Completing something (a tick, a "done")             | `useJustDone(done)` → `pw-pop` on the check; `buzz("done")` in the handler                                                                                                                                                                                                                                                                                                                                       | The check pops in only when it changes, and phones that can vibrate buzz once (a setting, on by default).                                                                         |
| Something moved by hand                             | `useDrag` (`components/app/use-drag.ts`); see [Moving things by hand](#moving-things-by-hand)                                                                                                                                                                                                                                                                                                                    | It rises, stays under the finger, is thrown and caught; the others make room on springs. Long press, edges, Escape and reduced motion included.                                   |
| A card resized by its corner                        | The frame tracks the pointer 1:1 from the first pixel and gives way past its smallest and largest size (`rubberBand`); the grid snaps each axis on its own, halfway between two sizes with a short hold (`sizeForPull`), so pulling down never changes the width, and a `tick` buzz; let go, it settles on `spring-bouncy` at the speed of the hand (`glide`, `lib/glide.ts`), and can be taken again on the way | `startPull` in `panel.tsx`; never a size that changes only after a long silent pull                                                                                               |
| An ambient loop                                     | A `@keyframes` with `var(--easing-sway)` and its own period, plus a reduced-motion stop                                                                                                                                                                                                                                                                                                                          | Allowed to keep its own rhythm.                                                                                                                                                   |
| Hover and colour                                    | `transition-colors` (already on the tokens)                                                                                                                                                                                                                                                                                                                                                                      | Nothing else to do.                                                                                                                                                               |

### Pressing

`PressFeedback` (`components/press-feedback.tsx`) is mounted once at the root and listens on the window, so there is nothing to wire up: every `button`, every `role="button"` and every `pw-pressable` (which `buttonClass` adds, so `ButtonLink` has it) answers the same way.

- **Down** (finger, mouse or Space/Enter): it scales over `duration-instant` and dims to `press.dim` brightness. The scale comes from its size (`pressScale` in `lib/motion.ts`): the edges move about `press.reach` pixels, so an icon button sinks to `press.deep` and a wide card only to `press.shallow`.
- **Up**: it springs back on `spring-snappy`, from wherever it is.
- **Slide off**: it lets go as the pointer leaves it and comes back if the pointer returns; released outside, the click that might follow is swallowed.
- **The action stays on `click`**, so keyboards and screen readers work as before.
- **Reduced motion**: no scale, only the dim, both ways in `duration-instant`.
- `data-press="none"` opts an element out, for things that already move under the finger. Disabled controls don't press, and fade (`opacity`) instead of jumping when they become disabled.

It uses the Web Animations API on the `scale` and `filter` properties, so it composes with whatever `transform`, `translate` or `rotate` the element has, and needs no class on it.

### A dialog

```tsx
const ref = useRef<HTMLDialogElement>(null);
const { dismiss } = useDialogMotion(ref);

useEffect(() => {
  if (open && !ref.current?.open) ref.current?.showModal(); // the hook notices and grows it
}, [open]);

return (
  <dialog ref={ref} onClose={onClose} className="m-auto …">
    <div className="pw-stagger …">
      …<Button onClick={dismiss}>{dict.common.close}</Button> {/* never ref.current.close() */}
    </div>
  </dialog>
);
```

Opening needs nothing beyond `showModal()`: the hook watches the dialog and grows it out of the button or card that was pressed (or the focused control, when the keyboard opened it), on the page or in the dialog behind it. `onClose` still fires once the dialog is gone.

You also get, without asking:

- **The way back.** However it closes, it shrinks into what opened it, and the focus goes back there too, in every browser.
- **A change of mind.** `dismiss` is for a button that only closes it; Escape, a press outside and a finger do the same. Press what it is going back into while it leaves, and it turns round where it is. `close` is for a dialog that did what it was opened for, something saved or chosen, and that one does not come back.
- **One press at a time.** The second press of a double click does nothing to what the first one opened or closed: by then the dialog is under the pointer, and whatever is there was not what was pressed.
- **A page that holds still.** Nothing behind a dialog scrolls, and its layout does not shift.
- **A finger**, below.

Give it an `aria-label`: it is what a screen reader says as it opens, and the build asks for it.

### Pulling a dialog away

A finger pulls any dialog down and away, the way a sheet leaves on iOS. `useDialogMotion` sets it up (`components/app/dialog-pull.ts`), with the numbers of the `pull` token:

- **Under the finger**: it follows pixel for pixel, and the page behind comes back into the light. Only downwards, and only once what scrolls inside is at its top; any other way the finger scrolls, as ever. What was under the finger is not pressed.
- **Still the browser's**: the first 10 pixels, which may be a press that drifts (Safari gives one up at the first move it is told not to follow); a finger that is selecting text or moving a caret; and, with the page zoomed in, all of it, because there a finger moves the view.
- **Let go**: it goes by where it is heading, which is where it is plus `pull.glide` milliseconds at the finger's speed. Further than `pull.leave` of its height, or than `pull.most` pixels, it goes back into what opened it, at that speed. Otherwise it springs home on `spring-bouncy`; catch it on the way and it goes on from there, or press something in it, which answers as ever.
- **Something written in it**: it stays. It gives way less and less (`pull.give`, never past `pull.stretch` pixels) and comes back, and a press outside only makes it shrug. Its buttons and Escape still close it. "Written" means that a field of its form no longer holds what it came with, so a choice made with buttons belongs in a field, a hidden one if need be. `EditorDialog` reads it from there anyway.
- **Something inside that is dragged by itself**: give it `touch-action: none`, as anything dragged needs, and a finger on it does not pull the dialog.
- **Reduced motion**: it still goes with the finger, which is what moves it. Let go, it is home at once or fades in `duration-instant`.

The distance lives in the CSS property `translate`, and opening and closing in `transform`, so a dialog can be taken hold of while it is still arriving.

### A dialog that turns into another

```tsx
const { handOff } = useDialogMotion(ref);
// …
<Button
  onClick={() => {
    handOff(); // this dialog waits to morph into the next one
    onEdit(item); // the parent opens the editor in the same event
  }}
>
```

The two boxes meet in the middle, one fading out and the other in, and the new dialog inherits the way home: closing it shrinks into whatever opened the first one. If nothing opens within 400 ms, `handOff` closes the ordinary way.

### A screen

```tsx
// app/[lang]/app/<screen>/page.tsx
export default function Page() {
  return (
    <PageSlide>
      <ScreenView />
    </PageSlide>
  );
}
```

Give the screen's `<h1>` a `tabIndex={-1}`: when the focus would leave with the screen before (a day opened from the week board, the browser's back and forward), it goes there and the heading is read out (`useFocusOnArrival` in `app-shell.tsx`). A tab that was pressed keeps it.

Add the screen to `SCREENS` in `page-slide.tsx`, in its place left to right, and give the links to it `transitionTypes={slideTo(currentScreen, "<screen>")}`.

### Content that changes in place

```tsx
<SwapSlide at={DAY_KEYS.indexOf(day)}>{/* whatever draws that day */}</SwapSlide>
```

When `at` grows, the content comes in from the right; when it shrinks, from the left. The content itself is never remounted or frozen: it is the new one from the first frame, and what slides out is an inert copy of the old one (`pw-ghost`). That is why days use it and not `<ViewTransition>`, which holds each change until the animation before it ends: flicking through the days would lag. Going back while the old day is still leaving turns it round where it is. Wrap only what changes: on Today the heading and the cards slide, while the Week Pulse and the Day Bar stay and move to their new values.

The browser's back and forward use it too, for the whole screen (`reach="screen"` in `app-shell.tsx`), because React skips view transitions there. They slide only when the browser says it didn't already move the page itself (`hasUAVisualTransition` on the Navigation API's `navigate` event); otherwise the screen just swaps.

Don't use a `layoutId` inside a screen: Next.js keeps the screens you leave mounted but hidden, and coming back it measures from the wrong place and flies in. Not in the sticky header either: a `layoutId` measures against the page, so a tab pressed after scrolling came in from far above or below. The Week Pulse's marker is placed with a CSS `translate` (`pw-day-marker`) and the tabs' pill with a clip (`pw-tab-pill`).

### Moving things by hand

What is dragged is an object in the hand, and whatever makes room for it is pushed. One piece of code does it for the panel's cards, the welcome desk's tiles and whatever comes next: `useDrag` (`components/app/use-drag.ts`). A screen says where things go; it does the rest.

```tsx
const tiles = useRef(new Map<string, HTMLElement>());
const drag = useDrag({
  tiles, // everything that moves, by its id
  onLift: (id) => {}, // picked up: remember how everything was
  onMove: (id, left, top) => {}, // its corner, in the window: make room for it
  onDrop: (id, put) => {}, // "here", or "back": put everything as it was
});
// After anything changes place, on the grid or in the page.
useLayoutEffect(() => drag.settle(), [order, origin, drag]);

<li ref={…} onPointerDown={(event) => drag.press(event, id)}>
  <div>…</div> {/* the first child is what rises */}
</li>;
```

- **Picking up.** A mouse takes it after 6 pixels, and a finger by resting on it for 400 ms, so a finger that slides scrolls the page as ever. Give `press` `{ ready: true }` where things are there to be moved (180 ms), and `{ grip: true }` on a handle, which a finger drags at once and needs `touch-none`. What has an action of its own keeps it: on a button it takes 10 pixels. It rises from where it is: a little bigger (`grows`, 1.02 unless said otherwise, more for small things), a deeper shadow, and a buzz where the phone can.
- **In the hand.** Under the pointer, pixel for pixel. Near the top or the bottom of the window the page scrolls under it, faster the closer (`edgeScroll`), and as fast on a screen of 120 Hz. Nothing on the page can be selected meanwhile: Safari selects whatever is closest to a finger that rests.
- **Making room.** The screen puts things in their new places in `onMove`, and `settle` makes them glide there on `spring-bouncy`. One that has to come back halfway turns round at the speed it has.
- **Letting go.** It goes home at the speed of the hand, so it can be thrown a little. Caught on the way, it stops there and is in the hand at once. Escape puts it back.
- **Reduced motion.** It still goes with the hand, which is what moves it. Nothing rises or glides.

Three things to keep in mind. While something is in hand the page must keep its order, because an element that moves in it loses the pointer, the focus and whatever is under way in it: put things in their new places with CSS (a grid cell, `order`) and reorder the page on the drop. And the keyboard is the screen's own: `pressKey` moves a card on a grid and `placeForKey` a tile in a list (`lib/arrange.ts`), `drag.rise(id, true)` gives what the keys hold the same look, `drag.reveal(id)` keeps it in sight, and each step is said in a live region. If a press on a grip also picks up for the keys, stop its `mousedown`: Safari takes the focus from a button that is pressed, which puts down what the keys hold before the click arrives.

`placeOver` tells which place of a list something is over. The smallest complete example is `Movable` in `components/dev/motion-lab.tsx` (`/es/dev/motion`); with the keyboard, `ModuleDesk`.

### Which library does what

- **CSS** for presses, hovers, colour, entrances and loops.
- **React's `<ViewTransition>`** for the links between screens (React 19.3, no configuration in Next.js 16; see `apps/web/node_modules/next/dist/docs/01-app/02-guides/view-transitions.md`). Without browser support the screen just swaps.
- **The Web Animations API with our own springs** for what is moved by hand (`lib/glide.ts`): the browser plays the journey, so it stays smooth while React makes room for something, and since the spring is known in numbers (`lib/spring.ts`) it can be caught, or sent elsewhere, at the speed it has. Same tokens, same curves.
- **[Motion](https://motion.dev)** (formerly Framer Motion) for anything else that must turn round mid-flight or carry velocity: dialogs, sliding highlights. Always feed it `physics(name)`, never its own presets. `MotionConfig reducedMotion="user"` in the app shell turns its movement off for people who ask for less motion.

Prefer extending a recipe over writing a new animation. If you do write one, make it a recipe: put it next to the others, list it here, and show it on `/es/dev/motion`.

## Six principles

What "Apple-level" means here. A reviewer can check each one.

1. **Springs, not just durations.** Movement uses springs, so it settles naturally. Durations are for fades and colour.
2. **Interruptible.** An animation can be reversed or redirected mid-flight (tap again, drag back) and continues from where it is, without jumping or restarting.
3. **1:1 under the finger.** During a gesture the element tracks the pointer exactly; the animation starts on release and carries the release velocity.
4. **Spatially coherent.** Things open from where they were tapped and close back into it; screens move in the direction of the tabs.
5. **Smooth on real devices.** Only `transform`, `opacity` and `filter` animate: never width, height, top or left. 60 fps on a mid-range Android phone with 4× CPU throttling, 120 fps where the screen allows it, and no long task (over 50 ms) during an animation.
6. **Respectful.** With `prefers-reduced-motion`, movement becomes a short fade (at most `duration-instant`) or nothing, and never removes information. Focus and screen-reader announcements never wait for an animation.

## Reduced motion

Asked in one place in each language. In CSS, the `prefers-reduced-motion` block at the end of `apps/web/app/globals.css`: add your class there if it moves. In code, `reducedMotion()` (at the moment of the call) and `useReducedMotion()` (follows changes while the page is open) from `lib/motion.ts`. The recipes already handle it: dialogs and screens fade in `duration-instant`, nothing grows, slides or cascades.

To try it: macOS System Settings → Accessibility → Display → Reduce motion, or Chrome DevTools → Rendering → Emulate CSS `prefers-reduced-motion`.

## What the build checks

Run by `pnpm verify` (and so by CI and `pnpm preflight`):

- **No hand-written motion** (`apps/web/lib/motion-literals.test.ts`): a `cubic-bezier(…)`, `linear(…)`, `ease` keyword, Tailwind `ease-out` or `duration-200`, or a duration typed into a transition, an animation, a Web Animations call or a `motion` call fails the build. Allowed on purpose: the period of an endless loop (`infinite`), delays (choreography), and the `linear` keyword.
- **Every dialog uses its recipe**: a file with a `<dialog>` must call `useDialogMotion`, and give it a name (`aria-label`).
- **Every screen slides**: each `page.tsx` under `app/[lang]/app` wraps its content in `PageSlide`.
- **Generated files are current**: `tokens.css` and `motion.ts` match `tokens.json`.

`pnpm preflight` also warns, on the lines you added, about anything that looks like hand-written motion.

## Checklist for a pull request with motion

- [ ] It uses a recipe, or adds one (listed above and shown on `/es/dev/motion`).
- [ ] Every value comes from the tokens; a new kind of motion got a new token.
- [ ] Only `transform`, `opacity` and `filter` animate.
- [ ] It can be interrupted: tap again or press Escape halfway, and it turns round without a jump.
- [ ] It's checked with reduced motion on.
- [ ] A short screen recording in the pull request.

## Not there yet

- The Week Pulse bars (`pw-bar`, height and width), progress fills (`pw-fill`, width) and the Day Bar (`pw-track`, `pw-slide`) still animate layout properties (principle 5).
- Items arriving in and leaving a list (a new habit, a deleted note) appear and disappear at once.

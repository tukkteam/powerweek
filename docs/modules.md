# Modules

PowerWeek is a screen of modules. Agenda, Training, Meals, Notes and Habits are modules; so is whatever comes next. A person decides which ones are on their screen and where, on a grid like a phone's home screen, by hand or by voice, and a module they take off the screen keeps its data for when it comes back.

This page is the module contract (version 1) and a guide to writing a module. The contract and the kernel that enforces it live in [`packages/modules`](../packages/modules) (`@tukkteam/modules`), which knows nothing about PowerWeek. The modules themselves live in [`apps/web/modules`](../apps/web/modules), one folder each.

## Personal modules

A person can ask for a new module in the dock or start one from Add module. A [typed definition](personal-modules.md) supplies the rows, conditions, sources and calculations. The host gives it a new id and registers a week module for this plan only. The same [contract](#the-contract-version-1), receipts, entry writes and views apply. Use [`kernelFor(doc)`](../apps/web/modules/registry.ts) for a person's plan and `applyPlan` for operations that can create a module. The static `MODULES` list describes the built-ins. Pass the dated fact reader to `kernelFor(doc, readFact)` when rendering or resolving records. [Connections](personal-modules.md#connecting-modules) are host-owned read-only projections between modules. To expose another native data shape, add a typed adapter in `apps/web/modules/connections.ts`.

## What a module is

A module owns one part of a person's week. It declares:

| Part                   | What it is                                                                                         | Where         |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ------------- |
| **Data**               | A strict zod schema and the data of someone who has not used the module yet                        | `module.ts`   |
| **Operations**         | The only way its data changes: named, typed, each with an example                                  | `module.ts`   |
| **Records** (optional) | Operations that note what happened on a date (a tick, a choice, a count) without changing the plan | `module.ts`   |
| **Assistant**          | A few sentences about its data, its rules, and what the model sees of it                           | `module.ts`   |
| **Week hooks**         | How busy a day is, a short count, what goes on the day's timeline, how to clear and copy a day     | `module.ts`   |
| **Strings**            | Its name, its description, something to say to it and every word it shows, in Spanish and English  | `messages.ts` |
| **Views**              | Its card on Today, its box and its detail on the week board                                        | `views.tsx`   |
| **Look**               | One tone and one icon, by name, that a person may change, and the box it takes (`size`, optional)  | `module.ts`   |

## What the kernel does with it

You write the parts above. The kernel does the rest, the same way for every module:

- **Voice.** The assistant prompt is composed from every module's description, operations and rules. A model answers with operations; nothing else can change data. Write an operation with an example and it can be spoken.
- **Receipts and undo.** Every operation reports what it changed. The app shows those lines in the Change Receipt and saves the plan as a new version, so one tap undoes it.
- **Whole or not at all.** Operations are validated and applied one by one. One that fails, throws, reports nothing or leaves data your schema rejects is undone and listed as rejected; the ones around it still apply. Data a module would not accept is never saved, and an operation that leaves everything exactly as it was is not a change: saving an untouched form does not make a new version of the plan.
- **Data nobody can change by accident.** Outside `apply`, the data you are handed is frozen: a hook, a view or a record operation that tries to change it throws, and that failure stays inside your module.
- **Recurring days.** Resolve the grid with `panelFor(doc, day)` before listing modules for a day. `sharingPanel(doc, day)` returns the days a manual edit affects. A hidden day keeps its data. Clearing or copying an entire day only touches visible modules, including at the destination.
- **The screen.** Which modules are on screen and where is part of the plan (`layout`), changed by operations like any other data: `layout.add`, `layout.remove`, `layout.move`, `layout.place`, `layout.resize`, `layout.set`, `layout.arrange`. The screen is a grid of four columns with rows of a fixed height, the same on a phone and a desktop; each module takes a box of whole cells, `{ module, x, y, w, h }` ([ADR 0014](adr/0014-panel-grid.md)). A module put somewhere taken pushes what is there down, and then every module rises until it touches another, never sideways, so a gap stays only where nothing above fits ([ADR 0016](adr/0016-panel-gravity.md)). An operation that changes something in a module that is off screen puts it on screen, under everything else. A module says how big it comes on screen with `size: { w, h }` (columns 1–4, rows 1–8; by default the full width and three rows). A person may then give it any size, from one cell to the whole width eight rows down, and its card makes good use of each ([Every size](#every-size)). A module that truly cannot use some sizes narrows the range with `minSize` and `maxSize`; every size between them is still allowed. A person resizes a module by its corner in the panel editor, a cell at a time with the arrow keys, or by voice: "haz la agenda más grande" steps through a ladder of sizes (a cell, a small square, a wide strip, a large square, then taller across the whole width), and "ponla de dos columnas" goes to the closest size allowed. A stored box outside the range this build allows is kept as it is until someone resizes or arranges the screen here. `checkModule` checks both.

```ts
size: { w: 2, h: 2 },
// Only if some sizes truly make no sense for it; by default, every size from 1×1 to 4×8.
minSize: { w: 2, h: 1 },
```

- **How it looks.** Your module comes with a name, a tone and an icon, and a person may give it others for their plan, and a background for its card: `look.set` and `look.reset`, by hand in the "Look" dialog or by voice ("llama Gym al entreno", "pon los hábitos en rosa", "ponle ondas a las comidas"). They are kept in the plan (`looks`), also while the module is off screen, and the assistant finds a module by either name ([ADR 0019](adr/0019-a-module-wears-the-look-its-person-gives-it.md)). There is nothing for you to write, as long as your views draw what they are given: the name in `t.name`, the tone in `text-tone` and `bg-tone`, and the icon, which `ModuleCard` draws by itself (`useLook().icon` for a card with a header of its own). The background is drawn by the card's surface (`CardSurface`, inside `ModuleCard`), and is never yours to choose ([Card backgrounds](design-system.md#card-backgrounds)). Never read `tone` or `icon` from your own definition; a test looks for it. Tones and icons come from [`modules/palette.ts`](../apps/web/modules/palette.ts). To add an icon, add it there, to [`look.tsx`](../apps/web/modules/look.tsx) and, with its name, to both dictionaries: the types and the tests ask for all of them.
- **Isolation.** Modules never see each other. A module whose stored data this version cannot read is set aside: it shows a notice, its operations are refused and its data is left untouched. A card, a week box or a detail that throws while drawing shows a notice (or nothing) in its place. In every case the rest of the screen keeps working.
- **Sync and storage.** The plan is one JSON document per person, saved with optimistic concurrency and mirrored to other devices. The database checks the envelope, not what modules store, so a new module needs no migration.

## The contract (version 1)

1. **A module never imports another module.** What modules share goes through the kernel or the host.
2. **Data changes only through operations.** `apply` changes the data it is given in place and reports every change with `ctx.change`. A change with no line in the receipt is refused, and so is a line with no change behind it.
3. **Operation fields forgive shape and are strict about meaning.** A model writes them: accept `"8:00"`, `"4"`, `null` for "not given"; reject a day that does not exist. Parsing must be idempotent: parsing its own output changes nothing.
4. **Data is JSON and stays small.** A whole plan is limited to 1 MB, and `empty()` returns new data on every call.
5. **Leaving the screen deletes nothing.** Do not clean up when your module is removed from `layout`.
6. **A new data shape is a new `version`** with a `migrate` that brings old data forward. What `migrate` returns must pass your schema, or the old data is kept as it was and the module is set aside. An optional field that old data passes without is not a new shape: add it and keep the `version`, since raising it also stops every open tab of the older app from reading the module.
7. **Every language has the same strings.** `name`, `description` and `example` (something a person can say to it) are required.
8. **Views get the module's data through props** and use no colour names and no icon of their own for the module: a person may have changed both. The host sets the module's tone and classes such as `text-tone` and `bg-tone/15` pick it up. They may use the host's components and words listed under [Views](#views).
9. **What happened on a date is a record**, not plan data. The plan says what a week looks like; records say what a date was like.
10. **Everything works without the assistant.** Whatever can be said can be done by hand: plan changes with the same operations, records with `records.set`.

`checkModule` from `@tukkteam/modules/testing` runs a module the way the kernel will and returns every breach it finds as a sentence. Every module in this repository passes it in CI, with the kernel set up the way PowerWeek sets it up:

```ts
it.each(MODULES.map((module) => [module.id, module] as const))("%s", (_id, module) => {
  expect(checkModule(module, { locales, kernel: createAppKernel })).toEqual([]);
});
```

It applies each example to an empty plan and to one filled by the examples before it, so an example that needs an id (`"<habit id>"`) ends as `not_found` and proves little. It also knows nothing about views. Both are what your own tests are for.

## A whole module: Notes

Notes is the smallest useful module: one piece of data, one operation, no records. Read [`apps/web/modules/notes`](../apps/web/modules/notes) next to this section.

**Data.** One optional text per day.

```ts
export const NotesSchema = z.object({ days: dayRecord(optionalText(NOTE_LIMIT)) }).strict();
export type Notes = z.infer<typeof NotesSchema>;
```

**The module.** `defineWeekModule` only checks types; the object is the module.

```ts
const { operation } = parts<Notes, NotesMessages>();

export const notes = defineWeekModule<Notes, NotesMessages>({
  id: "notes",
  version: 1,
  author: "PowerWeek",
  tone: "sand",
  icon: "sticky-note",
  messages,
  schema: NotesSchema,
  empty: () => ({ days: {} }),

  operations: {
    set: operation({
      input: z.object({
        day: DayKeySchema,
        note: z.string().trim().max(NOTE_LIMIT).nullable(),
      }),
      examples: [{ fields: { day: "sat", note: "Rest day" }, hint: "note null removes it" }],
      apply(state, input, ctx) {
        const before = state.days[input.day];
        if (input.note) state.days[input.day] = input.note;
        else delete state.days[input.day];
        if (before === state.days[input.day]) return "noop";
        ctx.change({
          kind: input.note ? (before ? "update" : "add") : "remove",
          day: input.day,
          label: input.note ?? before ?? "",
        });
      },
    }),
  },

  describe: (change, t) => `${t.label}: ${change.label}`,

  assistant: {
    about: 'free text. Per day, one optional note: { "sat": "Rest day" }.',
    view: (state) => state.days,
  },
});
```

That is enough for this to work, with a receipt and undo:

> "apunta el sábado: día de descanso"

The model reads `notes: free text…` and the line `{"op":"notes.set","day":"sat","note":"Rest day"}   note null removes it`, and answers with `{"op":"notes.set","day":"sat","note":"Día de descanso"}`. The module was off screen, so the receipt has two lines: Notes is now on screen, and Saturday has a note.

**Strings** are a typed object per language ([`messages.ts`](../apps/web/modules/notes/messages.ts)); functions are fine for plurals. `example` is what the landing page and the module gallery show under your module's name, so write it the way a person would say it.

**Views** are React components that receive the data and send operations ([`views.tsx`](../apps/web/modules/notes/views.tsx)):

```tsx
function NotesCard({ data, t, day, dispatch }: CardProps<Notes, NotesMessages>) {
  const note = data.days[day];
  // …draw the note; to save: dispatch([{ op: "notes.set", day, note: "…" }])
}

export const views: ModuleViews<Notes, NotesMessages> = {
  Card: NotesCard,
  WeekCell: NotesCell,
  weekWeight: 2,
  hasDay: (data, day) => Boolean(data.days[day]),
  Peek: NotesPeek,
};
```

**Registering it** takes two files. In [`apps/web/modules/index.ts`](../apps/web/modules/index.ts), import the module and add it to `MODULES`; its place there is its place in the assistant prompt and in the gallery. In [`apps/web/modules/views.tsx`](../apps/web/modules/views.tsx), import its views and add them to `VIEWS`. Nothing else in the app names a module.

## Operations

```ts
add: operation({
  input: z.object({ day: DayKeySchema, title: text(140), time: opt(looseTime) }),
  examples: [{ fields: { day: "mon", title: "Yoga", time: "07:30" }, hint: "…" }],
  apply(state, input, ctx) {
    if (state.days[input.day].length >= 40) return "limit";
    const item = compact({ id: ctx.newId(), title: input.title, time: input.time });
    state.days[input.day].push(item);
    ctx.change({ kind: "add", day: input.day, label: item.title });
  },
}),
```

- **Names.** The full name is `<module id>.<name>`: `agenda.add`, `train.exercise.add`.
- **Fields.** `@tukkteam/modules` has the building blocks: `text`, `optionalText`, `itemId`, `opt` (null and "" mean "not given"), `clearable` (leave out to keep, null to clear), `looseInt`, `looseNumber`, `compact` (drops empty keys) and `sameText` (the same title, ignoring case and accents). `@tukkteam/modules/week` has `DayKeySchema`, `DAY_KEYS`, `isDayKey`, `dayRecord`, `eachDay` and `looseTime` (`"8"`, `"8h"`, `"8.30"` → `"08:00"`, `"08:30"`).
- **Days.** In a field named `day`, `from`, `to` or `days`, a day name in Spanish or English ("lunes", "Friday") becomes its day key before your schema sees it. Keep those four names for days: under any other name "lunes" is not understood, and a `to` that means something else may be rewritten.
- **Examples** become lines of the assistant prompt, so they are documentation the model reads. Use placeholders such as `"<agenda id>"` for ids.
- **Rejecting.** Return a reason and the kernel puts the data back as it was; you do not need to undo anything yourself. `"not_found"`: it names something that does not exist. `"limit"`: a list is full. `"noop"`: nothing would change. You do not have to detect every case: the kernel compares your data before and after, and an operation that left it exactly as it was is a `noop` whatever it reported. `"conflict"`: it clashes with something already there, such as a second item with the same name. The kernel adds two of its own: `"invalid"` when the fields do not validate, the operation throws or the result fails your schema, and `"unavailable"` when your stored data cannot be read.
- **Reporting.** `ctx.change({ kind, label, day?, toDay?, scope?, data? })`: `label` is what the person wrote; `day` is where it happened, or leave it out and set `scope: "week"` for a change that belongs to no single day; `data` holds the facts `describe` needs (a time, a slot, a count). `describe(change, t)` turns a change into one line in the person's language; the host adds the day and where a moved item went.
- **Ids and defaults.** `ctx.newId()` gives a short id; `ctx.t` is your strings in the person's language, for default titles.
- **After each operation.** `normalize(state)` runs before your schema checks the result: keep lists sorted, drop empty containers. Every operation therefore starts from data that is valid and tidy, whether it came alone or with fifty others.

## Records

A record is a fact about a calendar date: this item was done, this option was chosen, three glasses so far. Records live outside the plan (table `entries`: date, module, key, value), so they have no versions and no undo. A key is 1 to 96 characters and a value is any JSON up to 2000 bytes; there is no schema for values, so read them defensively.

**By hand**, views read and write them directly for the week on screen, any of its seven days:

```tsx
const done = Boolean(records.get(day, item.id));
<button onClick={() => records.set(day, item.id, done ? null : true)} />;
```

`records.set` shows the fact at once and saves it behind, with no receipt and no validation: it does not go through `resolve`. Writes to the same key go out in the order of the calls, and one that cannot be saved puts the fact back as it was.

**By voice**, declare a record operation (`record` comes from `parts()`, like `operation`). It resolves what was said into writes; its `state` is frozen, so it cannot touch the plan:

```ts
records: {
  pick: record({
    upcoming: true,
    input: z.object({ day: DayKeySchema, slot: MealSlotSchema, option: z.string().nullable() }),
    examples: [{ fields: { day: "fri", slot: "lunch", option: "Chicken stir-fry" } }],
    resolve(state, input, ctx) {
      const option = findOption(state, input);
      if (!option) return "not_found";
      ctx.write(
        { day: input.day, key: `pick:${input.slot}`, value: option.id },
        { kind: "update", day: input.day, label: option.title, data: { picked: true } },
      );
    },
  }),
},
```

- `ctx.get(day, key)` returns what is stored, including what an earlier operation in the same request wrote, which is what "one more glass" needs.
- **Which date a weekday means.** The date of that day in the week on screen, the same one a tap on that day writes. A day name alone does not say which week, so tell the host which way your record looks: leave `upcoming` out for what was done ("I meditated"), set it for what will be ("tomorrow I'll have the lentils"). PowerWeek uses it in the two sentences where the week on screen is plainly wrong: looking ahead on a Sunday, Monday is tomorrow; looking back on a Monday, Sunday is yesterday. The receipt then shows the date.
- **One logic for both doors.** A view cannot send a record operation, so when by hand and by voice must agree (a counter that never passes its target, say), write that rule as a plain function and call it from `resolve` and from the view.
- **Telling them apart in `describe`.** A record change and a plan change both reach `describe`. Put a fact in `data` (`picked: true`, `amount: 3`) and branch on it.
- **Nothing cleans up for you.** Records of an item that was removed stay behind. Key them by the item's id so they cannot be mistaken for another's.

## The assistant

What the model is told about your module, and when:

| Part                                | Sent                               |
| ----------------------------------- | ---------------------------------- |
| `assistant.about`, every example    | Always, on screen or not           |
| `assistant.rules`                   | Always                             |
| `assistant.view(state)` (your data) | Only while the module is on screen |
| `assistant.reference()`             | Only while the module is on screen |

So a module that is off screen can still be reached by a sentence that clearly belongs to it ("los lunes hago pierna" brings Training back), but the model has no ids of its items then. Everything in the first two rows costs prompt space in every request, whoever uses the module: keep `about` to what the data looks like, and rules to what a model gets wrong without them.

The host tells the model that an operation with a `days` field takes a group of days at once ("weekdays", "every day") and one with a single `day` is written once per day. If your operation applies to several days, name the field `days`.

## Week hooks

All optional. A module that leaves one out takes no part in that piece of the interface.

| Hook                             | Feeds                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------ |
| `load(state, day)`               | The Week Pulse and the stacked week bars: how many things are planned that day |
| `summary(state, day \| null, t)` | The short counts under the day and the week titles ("3 activities")            |
| `timeline(state, day, facts)`    | The Day Bar: `spans` for things that last, `markers` for things at a moment    |
| `clearDay(state, day, ctx)`      | `day.clear`: empty one day, reporting what was removed                         |
| `copyDay(state, from, to, ctx)`  | `day.copy`: copy one day onto another, with new ids                            |

`facts` gives the timeline your strings, the language and `record(key)` for that day, so a marker can show what was chosen. The other hooks see the plan and not the records: a summary can say "5 habits", not "2 of 5 done". Whole-day operations reach the modules on screen and no others.

## Views

Views live in the app. They receive the module's data through props ([`host.ts`](../apps/web/modules/host.ts)):

| Prop                       | What it is                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `data`, `t`, `lang`, `day` | Your data (frozen), your strings, the language, the day on screen                          |
| `today`                    | Today's weekday, for a view that draws the whole week                                      |
| `records`                  | The dated facts of your module for the visible week                                        |
| `relation`, `now`          | Card only. Whether the day is past, today or ahead, and the minute of the day              |
| `size`                     | Card only. The box it has on the panel's grid, `{ w, h }` in cells. Lay out by `useRoom`   |
| `dispatch(operations)`     | Card only. Send operations; resolves `true` once saved or when there was nothing to change |
| `focus`                    | Card only. What was tapped on the day's timeline; read it with `useTapped`                 |

What a module may draw:

| View       | Where                                    | Notes                                                                                                                                             |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`     | Today, one per module                    | Fills its box exactly, at every size, and nothing scrolls inside it ([Every size](#every-size)). Opened whole, in a sheet, it has no height limit |
| `glance`   | Today, in the smallest boxes             | One fact, which the host draws for you ([Every size](#every-size))                                                                                |
| `WeekCell` | The week board, one box per day          | Drawn inside a button that opens the day: text and spans, nothing to press. `weekWeight` shares spare row width in Reading                        |
| `Peek`     | The week board, on hover or long press   | Everything the module holds that day                                                                                                              |
| `hasDay`   | Whether a day counts as having something | Defaults to "its `load` is above zero"; say otherwise when your content is not load                                                               |

From the host you may use:

- **Components.** `ModuleCard` and `CellHeader` (the shared chrome), `CardSurface` (what a card stands on, for one that does without `ModuleCard`), `EditorDialog` with `Field` and `fieldClass` (a form that sends one operation, or a list of them that belong together, and starts in its first field, and opens and closes with the app's dialog motion, see [motion.md](motion.md); `form.text`, `form.orNull`, `form.orUndefined`, `form.raw` and `form.all` read it; `onSubmit` returning an empty list closes it unchanged; keep what is chosen with buttons in a hidden field, or a finger could pull the form away with it), `ModuleIcon`, `Button`, and `useTapped`.
- **Settings.** A module with something to set once rather than every day (Meals' times) gives `ModuleCard` an `onSettings` and a `settingsLabel`: a button in the header, except in a compact card, where it is in the whole module. Whatever is set there needs an operation too, so that it can be said.
- **Room.** `useRoom` and `useSpace`, `FitList` and `MoreRow`, `Ahead` and `useAheadHeight`, `useFullView` and `cardPadding`: see [Every size](#every-size).
- **Words.** `useLocale().dict` for what every module says the same way: `dict.app` (add, edit, mark as done), `dict.editor` (field labels), `dict.common` and `dict.days`. Everything that is yours goes in your own `messages.ts`.

Colour: write `text-tone`, `bg-tone`, `bg-tone/15`, `border-tone/40`; `bg-box` or `bg-box-soft` for a box with text in it, and `border-mark` for the ring of a tick, which know what a person may have put behind the card. Never a colour name, and never `opacity` to make text fainter: use `text-ink-muted`. The tone is one of `blue`, `volt`, `orange`, `sand`, `violet`, `rose`, `teal`; each is a pair of colours (Night and Day) in [`tokens.json`](../packages/design-tokens/tokens.json), checked on every build for contrast and for staying apart from the other tones with colour blindness. Colour is never the only cue: your module also has an icon and a name. The rest of the look is in [`design-system.md`](design-system.md), and the accessibility rules every screen follows are in [`development.md`](development.md).

The house style: prefer a bar to a number, and a number to a sentence.

## Every size

A person may give a module any box from one cell to the whole width eight rows down: 32 sizes, from 86 × 88 px on a phone to 1232 × 816 px on a desktop. Its card must make good use of every one. That does not mean drawing the same thing larger or smaller: **a bigger box shows more before it shows larger**, and a smaller one keeps what matters most and leaves the rest to the whole module, one tap away. **Nothing scrolls inside a card:** the wheel and the finger always move the page.

The rules below, and the pieces that carry them out, are the same for every module. A new module, whoever writes it, gets most of this by declaring a few densities, a glance and a summary.

**Decide by pixels, never by cells.** Two columns are 184 px wide on a phone and 608 px on a desktop. The host measures the card's box and hands it a room: `useRoom()` (from `components/app/room.tsx`, made by `roomOf` in `lib/room.ts`).

| Form      | When                                                                          | What the card shows                                                                        |
| --------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `glance`  | Narrower than 150 px (a column of a phone) or lower than 110 px (a row)       | Nothing of its own: the host draws the module's `glance`                                   |
| `compact` | Narrower than 240 px (two columns of a phone) or lower than 230 px (two rows) | A small header and the most important things, densely; editing is left to the whole module |
| `full`    | Everything else                                                               | The full header, and as much detail as the room allows                                     |

The room also says whether the box is `narrow` (under 240 px), `short` (under 230 px), `wide` (520 px and more) or `tall` (430 px and more), its `width` and `height`, and whether it is `bounded`. To measure one part of the card, use `useSpace()`.

**A glance is one fact.** In the smallest boxes the host draws your `glance(props)` the same way for every module, as a small square, a strip one row tall, or a tower one column wide. It holds a `value` ("3", "16:30", "2/4") and its `label` ("Dentist"); optionally `progress` from 0 to 1 (a ring or a bar) and `done`; a few `lines`, most important first, for a strip or a tower with room; `text` instead of a value when the module is words (a note); and `items`, what the day holds one by one (a few words each, and a time if it has one), for the days ahead. Tapping a glance opens the whole module. Without `glance`, the host shows your week `summary` for the day.

**The empty parts of a card belong to the panel.** A click there selects the card, a drag from anywhere moves it and, with a finger, so does resting on it ([ADR 0018](adr/0018-select-in-place.md)). You do nothing for it, but whatever does something when pressed must be a real button, link or input, or carry its `role` (`button`, `checkbox`, `radio`, `slider`), or a click on it would select the card too. A `role="slider"` keeps its own drags.

**The whole module is one tap away.** A glance, a list's "+N more" and the card's title (with a small chevron) all open the whole module: the same `Card`, in a sheet that scrolls, where `useRoom().bounded` is false and everything fits. `useFullView()` opens it, and says whether you are already inside: a card that draws its own header keeps the top right corner clear there, where the sheet's close button sits. A tap on the day's timeline that reaches a glance opens the whole module too, and your card there gets it through `useTapped`. Your editors open inside the sheet; a `<dialog>` of your own must close only on its own `close` event (`event.target === event.currentTarget`), because React passes a dialog's close on to the dialogs around it (`EditorDialog` does this for you).

**Lists take the richest density at which everything fits.** `FitList` (in `components/app/fit-list.tsx`) lays out any list the same way:

```tsx
const DENSITIES = [
  { name: "rich", row: 84, column: 240 }, // a row's height, and the narrowest column it reads in
  { name: "regular", row: 58, column: 230 },
  { name: "dense", row: 40, column: 160 }, // last: the densest
] as const;

<FitList
  items={items}
  densities={DENSITIES}
  keyOf={(item) => item.id}
  row={(item, density) => <Row item={item} density={density} />}
  after={<Ahead />}
/>;
```

It takes the first density at which every item fits, in as few columns as the width allows (more when one would be too wide to read), lets rows grow a little into spare room, and, when not even the densest fits, shows as many as fit and "+N more". A row must fit its density's height; when rows differ (a title that wraps, chips), pass `heightOf(item, density, columnWidth)`. Make each density add something real: a time and a title, then a bar, then a note and the week. For what is not a list, write the choice as a pure function from the room to a layout and test it, the way Training's `planTiles` (in `modules/train/plan.ts`) chooses tiles beside or under the muscle map, or a list, and Meals' `planDay` (in `modules/fuel/plan.ts`) how tall each meal's capsule is and which ones show. Give things a floor and a ceiling (a tile is 128 to 162 px wide, no taller than the muscle map beside it), so a bigger box gives more of them before bigger ones, and do not trade a richer layout for bigger pieces: tiles one under the other show less than the list they would replace.

**Room left over goes to the days ahead.** Once the day shows whole, put `<Ahead />` last in the card's column, or pass it as `FitList`'s `after`: it fills what is left with the next days of the week. Each day is a row of small cards, one per thing in your `glance`'s `items` (or its `text` or `lines`), that wraps to a second row where they do not fit across; what still does not fit is counted ("+2"). As many days as fit come before any is shown whole (`planAhead` in [`lib/ahead.ts`](../apps/web/lib/ahead.ts)), so a wider card needs fewer rows. A day with no items says your `label`, in plain text. Tapping a day shows it. A card that could also draw its day larger (Notes' text) does so only beyond `useAheadHeight()`.

**Wide boxes get a different layout, not a stretched one.** With enough width Meals puts its four capsules side by side, all the same size, Habits shows the week as a table with a column per day, and Training puts the muscle map beside its tiles.

**Padding and type follow the room, not the screen.** `ModuleCard` pads by the room (`cardPadding`: 12 px compact, 16 or 20 px full). Inside a card never use `sm:` or `md:`, which follow the screen: use the room, or a container query such as `@max-[14rem]:`. In a short card, the add button moves from the foot into the header.

**Look at every size.** The card gallery, `/es/dev/cards` (`pnpm dev`, development only, no sign-in), draws a module's card at all 32 sizes in the boxes a phone or a desktop gives them, from sample data in three amounts ([`modules/fixtures.ts`](../apps/web/modules/fixtures.ts)): `/es/dev/cards?module=habits&device=phone&data=full`, or one size with `&size=2x3`. Add your module's sample data there.

## Testing a module

[`apps/web/modules/test-kit.ts`](../apps/web/modules/test-kit.ts) has what the tests of the built-in modules use, and [`agenda.test.ts`](../apps/web/modules/agenda/agenda.test.ts) and [`fuel.test.ts`](../apps/web/modules/fuel/fuel.test.ts) are the ones to copy.

```ts
import { sequentialIds } from "@tukkteam/modules";
import { kernel } from "../index";
import { habits } from "./module";

// Operations: apply them with ids you can predict, then read your module's data.
const { doc, changes, rejected } = kernel.apply(
  kernel.empty(),
  [{ op: "habits.add", title: "Leer", days: ["mon", "wed"] }],
  { newId: sequentialIds("h"), lang: "es" },
);
expect(kernel.state(doc, habits).items).toEqual([
  { id: "h1", title: "Leer", days: ["mon", "wed"] },
]);

// Records: resolve them against facts you make up.
const stored = new Map<string, Json>();
const noted = kernel.resolveRecords(doc, [{ op: "habits.log", day: "mon", habit: "Leer" }], {
  lang: "es",
  get: (_module, day, key) => stored.get(`${day}|${key}`),
});
expect(noted.writes).toEqual([
  { module: "habits", day: "mon", key: "h1", value: 1, upcoming: false, index: 0 },
]);
```

Test what your operations reject as well as what they do, and what `describe` says for each kind of change.

## Checklist for a pull request

- [ ] A folder `apps/web/modules/<id>` with `module.ts`, `messages.ts`, `views.tsx` and a test file.
- [ ] `checkModule` passes (it runs for every module in `MODULES`).
- [ ] Tests for what your operations do, including what they reject.
- [ ] Every operation has an example the model can copy.
- [ ] Strings in `es` and `en`, with an `example` of what to say.
- [ ] Every size looked at in the card gallery (`/es/dev/cards`), on a phone and a desktop, empty and full: nothing cut off, nothing scrolls, and a bigger box shows more.
- [ ] Looked at in a browser, in both themes, on a phone width. This needs the app running against a Supabase project ([`development.md`](development.md)).
- [ ] Tried by voice with a few real sentences, including one the module should refuse.
- [ ] No import from another module's folder.

## What is not there yet

Said plainly, so nobody builds on something that does not exist:

- **New executable code ships with the app.** A personal module can combine the existing primitives at run time. Adding a primitive or a new native adapter still requires a reviewed pull request.
- **No marketplace and no sandbox.** Module code runs with the same trust as the app, which is why it is reviewed. Both are described as proposals in [ADR 0012](adr/0012-modules-ship-with-the-app.md).
- **Records are out of reach for most hooks.** `summary`, `load` and `assistant.view` see the plan and not what was done, so the model cannot answer "how many so far?" and a view reads the visible week and nothing before it. Streaks and charts over time need this.
- **A view cannot send a record operation.** By hand, records go through `records.set`.
- **Using a module needs a backend.** The card gallery shows every card from sample data, but editing, voice and saving need the whole app running against a Supabase project.
- **The contract is version 1 and young.** Three modules were ported to it and two were written for it. Habits was written from this page alone, by someone who had not seen the kernel, and what they ran into changed both the page and the contract. It will change as more are written; `CONTRACT_VERSION` in `packages/modules` says which one a module was written for.

# Personal modules

Describe what you need in the voice dock, by speech or text. You can also use **Add module → Create module** on a panel. Save the empty card, then select **Add the first item**. Use **+** on the card for further items or ask the assistant. Each module has a card of its own. Open the title for the full list and edit individual items, including items currently hidden by a rule. The sliders change the metric. Use the usual panel controls to move, size, style or hide a card.

These two cards came from voice dock requests on a test plan. The first tracks rehearsal minutes. The second combines three tomatoes from two meals into a single checkbox.

| Rehearsal                                                                                           | Weekly shopping                                                                                 |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Rehearsal with preparation checks, time goals, a choice and notes](images/personal-rehearsal.png) | ![Shopping list with tomatoes checked and three ingredients left](images/personal-shopping.png) |

The [week board on desktop](images/personal-week.png) shows how the rehearsal starts fresh on Tuesday while the shopping check carries over from Monday.

## Properties on items

A personal card can hold activities with their own measurements, checks, choices and notes. For a working example see [guitar practice and its history](modulos-conectados.md#un-ejercicio-con-sus-propias-medidas). Open the card title, expand **All items**, and choose **Add property** under an activity. The form also offers **Property of** when adding an item. Measurements can keep the latest value or the highest value per period.

```json
[
  { "kind": "check", "title": "Scales" },
  { "kind": "counter", "title": "Tempo", "unit": "BPM", "capture": "max", "propertyOf": "Scales" },
  { "kind": "note", "title": "What to practise next", "propertyOf": "Scales" }
]
```

- **Card layout.** When a visible activity has properties, each activity gets one row. The right half holds the fields, with two side by side on wide cards. On narrow cards the fields sit underneath. Where height is scarce, a compact value can share the activity row. Extra fields open in the full module. Activity labels use at most two lines on the panel. The sheet shows full names and details.
- **Labels.** The assistant chooses short, distinct activity names, puts instructions in `detail` and reuses short field labels across owners. Explicit names take priority. These are writing guidelines. The 96-character schema limit and stored titles stay the same.
- **Ownership.** The array stays flat. `propertyOf` names a unique activity in the same card. The host updates the reference on rename and refuses dangling or nested properties, ambiguous titles, and properties on merged or per-source templates (`when` or `each`). Fields inherit the activity's visibility and the card's period. Each has a stable record key and counts toward the 64-field limit. Only activities contribute to progress and ordinary cross-module lists. To filter on a particular measurement, pin its id in `from.item`.
- **Logging.** The assistant can use the property's own id as `item` and omit `property`, including when several activities use the same short label. To address a property by name, send `{"op":"made-example.log","item":"Scales","property":"Tempo","day":"tue","value":112}`. Numeric properties keep the latest observation by default. For retention and corrections see [Configuring a measurement](#configuring-a-measurement). A null value clears the entry. Logging a measurement and checking the activity are independent. Simultaneous writes from different devices retain the existing last-write-wins semantics.
- **Progress.** Tap a measurement for its comparison and history. Ask for `modules.report` with `view:"history"` and optional `item` and `property` to focus on one activity or reading.
- **Editing.** Reuse the id of a standalone measurement in `.put` to attach it to an activity. Keep its kind and unit to retain its records. Changing a minutes counter into a check gives it a new key. Moving it back with Undo restores the prior definition. A personal edit batch with an invalid change is rolled back. Dated writes still have their own confirmation and recovery.
- **Empty cards.** The manual editor uses a separate `modules.start` operation with an empty list. The assistant still supplies complete `modules.create` definitions, except for the existing case of a title source without matches.

## Configuring a measurement

Open the full card, then the pencil next to a property. Select **Measurement** and choose the value to keep. **Comparison and display** sets the baseline, format, definition of improvement, goal and history visibility. Each numeric property has its own settings, even if several have the same title or unit.

![A swimming card compares a time with a personal best, shows a distance goal and tracks a lap target](images/measurement-card.png)

[See the same card on a phone](images/measurement-mobile.png) and [a guitar card after five assistant requests](images/measurement-guitar.png).

| Option       | Values and defaults                                                                                                                                                                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `capture`    | `last` by default, `max`, `min` or `sum`. One saved number per day or week.                                                                                                                                                                                                                                                    |
| `compare`    | `previous` by default uses the latest earlier reading in the preceding 28 days or four weeks. `average` uses that window's mean. `best` looks across **all** earlier periods. `none` hides the difference.                                                                                                                     |
| `difference` | `absolute` by default shows the signed change in the original unit. `percent` shows the signed change divided by the reference, formatted in the interface language. A zero denominator or a missing value hides the difference.                                                                                               |
| `direction`  | `higher`, `lower` or `neutral`. The default is higher for maxima, lower for minima and neutral otherwise. Lower favours a decrease. Neutral leaves the sign without a judgement. A neutral record uses the maximum, except for minimum capture.                                                                                |
| `display`    | `number` by default, `trend` for a small chart, `bar` for progress or `indicator` for a goal check. The exact reading stays visible. On tight cards tap the field for the full comparison.                                                                                                                                     |
| `goal`       | Required for bar and indicator only. A positive number with up to three decimals. Lower reaches the goal at or below it. Other directions use at or above. The goal never marks the parent complete. A link pinned to this property can wait for the goal with `state:"done"` or accept any observation with `state:"logged"`. |
| `history`    | Defaults to `true`. Setting it to `false` hides the chart and list in the log editor. Dated entries remain available for explicit history queries, comparisons and any trend selected for the card.                                                                                                                            |

The selected period stays out of its own baseline. A zero is an observation. Missing periods are skipped. The history chart covers the selected period and the preceding 27 days or three weeks. A report with `view:"history"` shows up to seven observed values, the window extreme and the configured difference for the selected period. All calculations run in PowerWeek. Dated facts stay outside the model prompt.

A `sum` field adds each observation to the period total. Its log accepts `value` as a contribution or `add` for an explicit increment. Use `value` with `correct:true` to replace the total, maximum or minimum. The editor offers the same correction. A new capture rule uses the existing value as its starting point. Only the resulting number is stored, so changing rules cannot reconstruct earlier attempts within a period.

### Examples to try

- «En Escalas quita la comparación de BPM. En Improvisar compárame en porcentaje con mi récord histórico y pon una gráfica».
- «Crea un módulo de natación con una casilla de 50 m libres y una propiedad de tiempo en segundos que guarde el mínimo de cada día. Menos es mejor».
- “Make a weekly reading card with Fiction and Essays. For each, add up the pages I read, show a bar up to 120 pages and hide comparisons.”

An edit can update just the comparison on an existing field. Keep the module id and use the property's own id. This preserves the name, unit, other options, dates and links.

```json
{
  "op": "made-example.configure",
  "id": "tempo-field",
  "settings": { "compare": "best", "difference": "percent", "direction": "higher" }
}
```

A switch from a goal view to a number or trend clears the unused goal. The same [measurement contract](../apps/web/modules/custom/measurement.ts) validates new properties, manual edits and assistant edits. New options belong there, with labels in both languages, rendering, tests and a [capability guide](../apps/web/lib/assistant/capabilities.ts). A new activity that can use those options needs only a definition.

## Try it in Spanish or English

| Say this                                                                                                                                                    | Then try                                              | What to check                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| «Quiero un módulo para leer 20 páginas al día»                                                                                                              | «He leído 7 páginas», «He leído 3 páginas más»        | One counter shows 10/20 for today. Another day starts with its own count.                                             |
| “Make a rehearsal module. Let me choose Jazz or Rock. For Jazz, show a 15 minute improvisation goal. Once I reach it, show a check for recording the take.” | “I picked Jazz and improvised for 15 minutes.”        | The recording step appears. Switch to Rock and the Jazz steps disappear. Switching back preserves that day's entries. |
| «Crea un módulo con la lista de la compra de toda la semana según los ingredientes de mis comidas. Suma las cantidades y deja que marque lo comprado»       | «Ya compré los tomates», «¿Qué me falta por comprar?» | One tick covers the week. Select a different meal option and the matching rows change.                                |
| “When I have a Photography session in Agenda, show a checklist for lenses, tripod and batteries.”                                                           | Add a Photography session on Friday.                  | The checklist appears for Friday. Other event titles are separate.                                                    |
| «Quiero un módulo de presupuesto semanal de 250 euros con contadores para ocio y transporte y ver cuánto queda»                                             | «He gastado 17,50 euros en transporte»                | A remaining metric shows 232.50 euros.                                                                                |

The supplied model interprets the request. Phrasing, names and the proposed rows can vary. Include the period, units, source and any conditions that matter. Ask for the existing module by name to change it later. If an interpretation is wrong, undo the plan edit or change a dated log directly.

## Connecting modules

[Guía en español con capturas y peticiones reales](modulos-conectados.md)

Ask for a repertoire with a row per song, then a daily rehearsal module with one 20-minute counter per song, then a recording checklist filtered to songs that have met today's target. New songs and edits flow through immediately. Each card owns its entries. A new date starts a fresh daily queue. You can also use **Add item → Connect to**, or edit a row from **All items** in an existing module.

The following are three individual item definitions in three separate modules, in order. Substitute actual module ids from the source catalogue.

```json
[
  { "title": "Bruma", "kind": "check", "priority": 5 },
  {
    "title": "Practise",
    "kind": "counter",
    "target": 20,
    "unit": "min",
    "from": { "module": "made-songs", "mode": "each", "order": "practice" }
  },
  {
    "title": "Record",
    "kind": "check",
    "from": { "module": "made-practice", "mode": "each", "state": "done" }
  }
]
```

[The host](../apps/web/modules/connections.ts) publishes [typed outputs](../apps/web/modules/custom/links.ts) from every module within a plan. Consumers are personal modules. Agenda, Meals and Training expose occurrences and completion, Habits exposes counts and completion, Notes exposes presence. Personal sources expose active rows, status, priority, counter values, units and selected options. Text logs stay private to their own module. A hidden source remains connected. Its name and field kinds appear in the catalogue. The assistant sees the actual definitions of visible cards.

| Field on `from` | Meaning                                                                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module`        | Required. Use a `made-…` id, `agenda`, `fuel`, `train`, `habits` or `notes`.                                                                                                                                                                                  |
| `mode`          | `gate` by default, for one row if any match. `each` creates a separately loggable row per source key. `sum` supplies the value of a read-only counter from all matching counters with exactly the destination unit.                                           |
| `item`, `group` | Optional field id or group. Pinning a personal field or habit uses its id, so renaming it is safe. Omit both to follow new matching fields.                                                                                                                   |
| `state`         | `done`, `pending` or `logged`. Omit to include everything.                                                                                                                                                                                                    |
| `equals`, `min` | Match a choice or require a minimum numeric value. Use at most one.                                                                                                                                                                                           |
| `order`         | `practice` for daily `each` rows. Rank by days since this destination row's last nonzero log plus twice its priority (1–5, default 1). A row with no log in the previous 28 days receives 29 idle days. A pending report recommends the first unfinished row. |

A sum stays empty until at least one source counter has a record. If the sole row is a sum, its target defaults to the matching card sum's goal. For example, a 90-minute weekly goal can unlock a check on a third card at 90, while 89 leaves it hidden.

A link to a numeric property uses its goal when testing completion. For a lower-is-better time with a goal of 35 seconds, 36 seconds counts as logged and 35 seconds as both logged and done. Without a goal, any reading completes the field.

Each rule reads one source. A card may have rules for different sources. Use `from` separately from `when` and `after`. The latter can refer to an earlier single row, including a calculated total. A weekly source contributes once. A weekly recipient sums daily values across the week, or keeps one check per distinct key in `each` mode. Formulae, external actions and write-through links are unavailable.

The host validates the graph on creation and personal edits, and checks it again on read. It refuses cycles and incompatible bindings. Change a pinned connection before removing its source field. Unpinned rows follow removals automatically. An unavailable source disables the affected rows and surfaces a warning. Expanded cards are capped at 64 rows. A truncated result cannot feed another card. The 96-character entry key limit also applies to nested links.

## Ingredient lists

A meal stores a title and an optional note. Put the quantities you know in the note, for example “100 g pasta, 1 tomato, 30 g pesto”. Ask the assistant to use the ingredients as written. It can suggest likely ingredients, so check the rows and their quantities. The assistant is instructed to flag inferences and avoid guessing amounts. The app cannot verify a recipe or a model's attribution.

A link uses the dish title. The app recalculates the list locally as often as the dish occurs. A fixed dish wins over options. An unchosen menu contributes nothing until the person picks an option. No background model call reads a new recipe. A new title appears under **Unlinked** in the module. Tap it to add rows or ask the assistant to add the missing ingredients. The same title reuses the same mapping, so edit its rows after changing a recipe. A hidden source retains its data. Show the source on the panel so the assistant can see its contents when designing the module.

For example, one tomato in Pasta and two in Salad yield three for a week with both dishes. A second Pasta makes four. A previous check for three no longer covers that quantity. Grams and pieces stay separate. There is no conversion between units. Only compatible linked checks merge. The app compares names ignoring accents and case, tolerates a trailing plural s after a vowel, and recognises common spellings of units and pieces. Keep titles, units and groups consistent.

## Definition v1

The complete schema is in [definition.ts](../apps/web/modules/custom/definition.ts). This is a whole assistant operation.

```json
{
  "op": "modules.create",
  "definition": {
    "name": { "es": "Ensayo", "en": "Rehearsal" },
    "description": { "es": "Ensayo por estilo", "en": "Practice by style" },
    "example": { "es": "Hoy elijo Jazz", "en": "I choose Jazz today" },
    "tone": "violet",
    "icon": "music",
    "period": "day",
    "metric": { "op": "sum", "unit": "min", "goal": 30 },
    "items": [
      { "kind": "check", "title": "Tune", "time": "17:00" },
      { "kind": "choice", "title": "Style", "options": ["Jazz", "Rock"] },
      {
        "kind": "counter",
        "title": "Improvise",
        "unit": "min",
        "target": 15,
        "after": "Style",
        "equals": "Jazz"
      },
      { "kind": "check", "title": "Record", "after": "Improvise" },
      { "kind": "note", "title": "Feedback" }
    ]
  }
}
```

- **Identity.** The host assigns fresh module and row ids. Supply names in both languages up to 24 characters. Description and example are bilingual with localised defaults. Item content stays in the user's language. For manual creation both locales use the person's chosen name. Choose a [palette](../apps/web/modules/palette.ts) tone and icon.
- **Period.** `day` gives independent dated entries. `week` collects occurrences across the visible week and uses Monday for all writes. Both reset on the next period. Optional `days` restricts weekdays of daily items or source occurrences. Optional `time` on daily items adds a timeline marker.
- **Items.** Each has a title, optional group and detail. A check takes a boolean, a counter a nonnegative amount up to one million, a choice one of 2–8 options and a note up to 400 characters. A counter may have a target and unit. A check can display a quantity with `amount` and an optional unit. `suggested: true` marks a proposal.
- **Sources.** Use `source` of `meals`, `agenda` or `training`. A row's `when` matches a title or `*` for any occurrence. The host supplies a read-only projection of weekday and title. A linked check scales its amount by occurrences. An unlinked row remains independent.
- **Conditions.** An `after` reference names a unique earlier row. It requires a tick, a filled choice or note, a logged counter or a met target. Add `equals` for one choice option. A hidden parent cannot unlock its children. The same row cannot have both `when` and `after`. Rename a parent and its references follow. Change the dependencies before deleting it.
- **Metrics.** The default is completed rows or the single counter. Use `sum`, `average` (logged numbers only), `remaining` (goal minus sum) or `done`. Optional `unit` and `group` select rows. Mixed units require filtering. Calculations round to three decimals.
- **Bounds.** At most 8 personal modules including hidden ones, 64 rows per module, 24 KiB of compact UTF-8 JSON per stored definition, 24 modules per panel and the existing 1 MB plan limit. A linked module can start empty. A bad definition, name collision or operation alongside creation rejects the whole creation. Hiding keeps the definition and its entries.

## Control after creation

Use the generated id shown in the assistant context in place of `made-example`. Operations use the module's own namespace.

| Operation                | Fields                                               | Effect                                                                                          |
| ------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `made-example.put`       | `item`, optional `id` beside it                      | Add a row or replace one in full. Changing kind gives it a new id.                              |
| `made-example.configure` | `id`, `settings`                                     | Patch only a numeric property’s measurement options.                                            |
| `made-example.remove`    | `id`                                                 | Remove a row from the plan.                                                                     |
| `made-example.metric`    | `metric` or `null`                                   | Replace or reset the calculation.                                                               |
| `made-example.log`       | `item` (id or unique title), `day`, `value` or `add` | Log a fact, clear with null, or increment a counter. Use the exact row id for a repeated title. |

The module has the same layout, appearance and undo behaviour as other modules. Creation places it in the default panel and existing day panels. Facts are stored in `entries` outside plan undo. A new request receives the visible definitions with ids, without dated logs. For a question such as «¿Qué me falta por comprar?» the model can request a read-only `modules.report` with the module id, an optional weekday and `view` set to `summary`, `all`, `history` or `pending`. PowerWeek then computes the answer from this week’s entries without a second model call. Long lists show a count of the omitted rows. The model cannot inspect the results of history queries. Only successfully stored answers affect later steps in the same request. For example, «Elijo la ensalada para cenar y ya he comprado los tomates» first updates the chosen meal, then checks the corresponding quantity. Like other record operations, multiple writes do not form a database transaction.

## Verification

Run `pnpm --filter @powerweek/web test modules/custom.test.ts modules/connections.test.ts modules/properties.test.ts modules/measurements.test.ts` for compilation, isolation, calculations, source changes and malformed input. With a build pointing at **local** Supabase run `E2E_APP=1 pnpm --filter @powerweek/web e2e e2e/app/custom.spec.ts e2e/app/dictation.spec.ts`. For the live model use a disposable local plan, try the sentences above and verify receipts, Week, reload, hiding and undo. Also request a module that reads email and sends alerts. The assistant should explain the limitation without changing the plan.

See [ADR 0022](adr/0022-personal-modules.md) for the execution boundary.

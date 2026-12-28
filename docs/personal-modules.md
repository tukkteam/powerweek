# Personal modules

Describe what you need in the voice dock, by speech or text. You can also use **Add module → Create module** on a panel, start with one item, then add more. Each module has a card of its own. Open the title for the full list and edit individual items, including items currently hidden by a rule. The sliders change the metric. Use the usual panel controls to move, size, style or hide a card.

These two cards came from voice dock requests on a test plan. The first tracks rehearsal minutes. The second combines three tomatoes from two meals into a single checkbox.

| Rehearsal                                                                                           | Weekly shopping                                                                                 |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Rehearsal with preparation checks, time goals, a choice and notes](images/personal-rehearsal.png) | ![Shopping list with tomatoes checked and three ingredients left](images/personal-shopping.png) |

The [week board on desktop](images/personal-week.png) shows how the rehearsal starts fresh on Tuesday while the shopping check carries over from Monday.

## Try it in Spanish or English

| Say this                                                                                                                                                    | Then try                                              | What to check                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| «Quiero un módulo para leer 20 páginas al día»                                                                                                              | «He leído 7 páginas», «He leído 3 páginas más»        | One counter shows 10/20 for today. Another day starts with its own count.                                             |
| “Make a rehearsal module. Let me choose Jazz or Rock. For Jazz, show a 15 minute improvisation goal. Once I reach it, show a check for recording the take.” | “I picked Jazz and improvised for 15 minutes.”        | The recording step appears. Switch to Rock and the Jazz steps disappear. Switching back preserves that day's entries. |
| «Crea un módulo con la lista de la compra de toda la semana según los ingredientes de mis comidas. Suma las cantidades y deja que marque lo comprado»       | «Ya compré los tomates», «¿Qué me falta por comprar?» | One tick covers the week. Select a different meal option and the matching rows change.                                |
| “When I have a Photography session in Agenda, show a checklist for lenses, tripod and batteries.”                                                           | Add a Photography session on Friday.                  | The checklist appears for Friday. Other event titles are separate.                                                    |
| «Quiero un módulo de presupuesto semanal de 250 euros con contadores para ocio y transporte y ver cuánto queda»                                             | «He gastado 17,50 euros en transporte»                | A remaining metric shows 232.50 euros.                                                                                |

The supplied model interprets the request. Phrasing, names and the proposed rows can vary. Include the period, units, source and any conditions that matter. Ask for the existing module by name to change it later. If an interpretation is wrong, undo the plan edit or change a dated log directly.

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

| Operation             | Fields                                               | Effect                                                                                          |
| --------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `made-example.put`    | `item`, optional `id` beside it                      | Add a row or replace one in full. Changing kind gives it a new id.                              |
| `made-example.remove` | `id`                                                 | Remove a row from the plan.                                                                     |
| `made-example.metric` | `metric` or `null`                                   | Replace or reset the calculation.                                                               |
| `made-example.log`    | `item` (id or unique title), `day`, `value` or `add` | Log a fact, clear with null, or increment a counter. Use the exact row id for a repeated title. |

The module has the same layout, appearance and undo behaviour as other modules. Creation places it in the default panel and existing day panels. Facts are stored in `entries` outside plan undo. A new request receives the visible definitions with ids, without dated logs. For a question such as «¿Qué me falta por comprar?» the model can request a read-only `modules.report` with the module id, an optional weekday and `view` set to `summary`, `all` or `pending`. PowerWeek then computes the answer from this week’s entries without a second model call. Long lists show a count of the omitted rows. The assistant cannot inspect historical totals. Only successfully stored answers affect later steps in the same request. For example, «Elijo la ensalada para cenar y ya he comprado los tomates» first updates the chosen meal, then checks the corresponding quantity. Like other record operations, multiple writes do not form a database transaction.

## Verification

Run `pnpm --filter @powerweek/web test modules/custom.test.ts` for compilation, isolation, calculations, source changes and malformed input. With a build pointing at **local** Supabase run `E2E_APP=1 pnpm --filter @powerweek/web e2e e2e/app/custom.spec.ts e2e/app/dictation.spec.ts`. For the live model use a disposable local plan, try the sentences above and verify receipts, Week, reload, hiding and undo. Also request a module that reads email and sends alerts. The assistant should explain the limitation without changing the plan.

See [ADR 0022](adr/0022-personal-modules.md) for the execution boundary.

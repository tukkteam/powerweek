# The assistant

The assistant turns one sentence ("quita la cena del viernes y mueve el pádel al jueves") into a list of typed operations, applies them and saves a new plan version. It lives in [`apps/web/app/api/assistant/route.ts`](../apps/web/app/api/assistant/route.ts) and [`apps/web/lib/assistant`](../apps/web/lib/assistant); the protocol itself (composing the prompt, reading the answer) is part of the kernel in [`packages/modules/src/assistant.ts`](../packages/modules/src/assistant.ts).

## Quick messages and optional conversations

A submission from the Voice Dock always starts a separate thread. **Keep chatting** on the receipt opens that exact exchange. The speech bubble in the empty dock reopens the active conversation after its receipt has gone away. Hide the panel to return to the planner, or use History to choose a thread. Drafts stay in memory while the app is mounted. Restoring is a read: it never submits a request, changes a plan, or creates an undo token. Only the live receipt can undo its plan edit. Dated facts are never undone.

The account stores one receipt per successful exchange in `assistant_turns`, including quick messages, questions, private answers, all change labels and undo state. History survives sign-out and clearing site data. Signing in to the same account restores it on another device. Guests have separate authenticated identities: link an account before losing the session. Account deletion removes these rows. There is no persistent browser chat cache. After a failed history read, Retry sync only reloads stored turns.

A continuation sends the thread ID, last visible turn ID, number of undone turns and optional quote ID, never a transcript. The server reads the selected thread and declines stale continuations. The client assigns a request ID before sending; the server checks for a saved receipt and writes one before responding. After a lost response the client reloads plan, records and history instead of resending. Receipt, plan revision and dated writes commit in one transaction. Identical retries use the original request ID while the draft is unconfirmed in this session. Two overlapping calls may both consult the model but cannot both commit the same request. Check the plan and history before repeating an unconfirmed request after a reload. The route checks the owner against the authenticated session. It quotes prior turns as untrusted data, never as new commands. The provider receives user messages, ordinary assistant replies, recurring plan changes (up to 200 characters per action), undo state and read requests, not report results, record receipts or outcomes such as retaining an earlier maximum. The host resolves “And last week?” after a report using its original query date, even after a reload.

The history budget is 48,000 serialized characters, separate from the 600-character input limit. Beyond that budget the panel explains selection and offers **Quote message**. The quote stays linked to a clarification after a reload. Search runs over the entire provider-safe thread and prioritizes the last exchange, a quoted exchange, recent turns and matches to words in the new request. Large receipts may be summarized with an omitted count. Full receipts stay available in History. No extra model call is made.

### Private reads

`modules.report` must be the only operation. The model selects a query, not a table or user. The server reads with the caller's session and returns the result directly to the user. It can read a day or a week of the five built-ins (including hidden modules) and personal modules, optionally anchored by an ISO date. A day and an explicit date cannot be combined. It can also inspect the display name, locale and time zone (`profile`), the ten most recent plan version numbers and dates (`revisions`), a retained version's plan by number, or the exercise catalogue (`moves`). No email, credentials, other users, arbitrary URLs or raw database access are available.

Historical views use the recurring template (or the selected revision) and the entries for that date, not a reconstruction of past plans. Deleted items may no longer be identifiable. A past workout or meal completion is shown separately from the template because its key identifies a day or slot, not the original exercise or dish. Private values cannot be used as model instructions; name the item when asking for an edit.

## Creating and controlling personal modules

For “I want to track the pages I read, 20 a day” the assistant can return a single `modules.create` operation. `definition` supplies bilingual names, palette choices, a period and typed rows. Conditions, source links and metrics let the assistant assemble a working tool, such as a shopping list based on Meals. See [the language and example requests](personal-modules.md) and [the capability guides](../apps/web/lib/assistant/capabilities.ts) and [the parser](../apps/web/lib/assistant/compose.ts).

Creation runs alone. An invalid definition or a creation mixed with other operations is refused without applying any part. If a follow-up contains a personal module edit and a change is invalid, the host rejects that edit batch. Use `.put` with a `propertyOf` field to attach a property. Use `.configure` with the field id and a strict `settings` patch to change [how a measurement behaves](personal-modules.md#configuring-a-measurement) without replacing the item. The host supplies a refusal message when validation fails. Subsequent requests see the new module's id, own operations and, when visible, its items. Use `<id>.put`, `<id>.configure`, `<id>.remove`, `<id>.metric` and `<id>.log`. For questions about a personal module the model may request `modules.report` alone with a module id, optional day and one of `summary`, `pending`, `all` and `history`. The route resolves the report after the model call using the current week, a bounded chart window and any requested earlier record, keeps the dated facts out of the model prompt and returns it without saving anything. An unsupported action should yield an empty operations list and an explanation. The assistant has no tool for executing generated code or fetching arbitrary URLs.

When one request includes several records, [the record writer](../apps/web/lib/assistant/records.ts) processes them in order. After each successful write, subsequent operations use a fresh projection. This covers a meal choice and its shopping list, or a completed practice goal and its recording queue. A failed write cannot unlock a later step.

The assistant adapter treats null optional filters inside `from` as omitted. Required source ids and unknown fields still go through strict validation. Clearing a log with `value: null` keeps its original meaning.

Each request includes a catalogue with the ids, names and available kinds of [connection sources](personal-modules.md#connecting-modules). A visible module also supplies its plan fields. Use an item's `from` rule for a live link. For example, the assistant can create one practice counter per song and a new recording check for each finished counter. Use the actual song title for a log on a generated row. A recommendation is a `pending` report on the practice module. PowerWeek orders the rows from the saved entries and priorities without sending the history to the model.

## Contract

The model receives what is on screen, the current data of those modules (with item ids), today's weekday and date, and the user's sentence. It must answer with a JSON object:

```json
{
  "operations": [
    { "op": "fuel.meal.remove", "id": "m8q2…" },
    { "op": "agenda.update", "id": "k3f9…", "day": "thu" }
  ],
  "reply": "He quitado la cena del viernes y he movido el pádel al jueves."
}
```

Every operation belongs to a module, or to the screen. Nobody maintains a catalogue by hand: each module declares its operations with an example, and the prompt is composed from them.

| Operation                                                                | Effect                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agenda.add` / `agenda.update` / `agenda.remove`                         | Timed or untimed items; `update` with `day` moves an item                                                                                                               |
| `train.workout.set` / `train.workout.update` / `train.workout.clear`     | Create or replace a day's workout, rename it, set its start time, remove it                                                                                             |
| `train.exercise.add` / `train.exercise.update` / `train.exercise.remove` | Single exercises; `add` creates a workout if the day has none; `move` links an illustration                                                                             |
| `fuel.meal.set` / `fuel.meal.update` / `fuel.meal.remove`                | One meal per slot (breakfast, lunch, dinner), any number of snacks                                                                                                      |
| `fuel.menu.set` / `fuel.menu.clear`                                      | Options for a meal slot shared by the week (optionally only some days)                                                                                                  |
| `fuel.options.set`                                                       | Options for one slot on one day; `[]` removes them                                                                                                                      |
| `fuel.times.set`                                                         | When a meal is eaten, on some days or all; `null` removes it. Never asked for or invented                                                                               |
| `fuel.eat` (a record, not a plan operation)                              | A meal was eaten on a date, or not after all; no undo                                                                                                                   |
| `fuel.pick` (a record, not a plan operation)                             | Chooses one option for a day of the week on screen; stored in `entries`, no undo                                                                                        |
| `notes.set`                                                              | Set or remove a free-text note for a day                                                                                                                                |
| `habits.add` / `habits.update` / `habits.remove`                         | A habit for some or all days of the week, ticked or counted (`target`, `unit`, `days`)                                                                                  |
| `habits.log` (a record, not a plan operation)                            | What was done on a date: done, an amount so far (`value`) or some more (`add`); no undo                                                                                 |
| `layout.reset` / `layout.share`                                          | Return the selected `days` to the default or give them the panel `from` another weekday. Other layout operations accept optional `days` and otherwise edit the default. |
| `layout.add` / `layout.remove` / `layout.move` / `layout.set`            | Put a module on screen, take it off (its data is kept), move it, or set the whole order                                                                                 |
| `layout.place` / `layout.arrange`                                        | Put a module's top left corner in a cell (what is there moves down), or the whole grid                                                                                  |
| `layout.resize`                                                          | A step bigger or smaller (1×1, 2×2, 4×2, 4×4, 4×6, 4×8), or the size closest to some columns and rows, within the range the module allows (by default any)              |
| `look.set` / `look.reset`                                                | Give a module another name, colour, icon or background, or give back what it came with. One that is not in the list is refused                                          |
| `day.clear` / `day.copy`                                                 | Clear a day, or copy it onto other days, in every module on screen or only in some                                                                                      |

The names from before modules (`workout.set`, `meal.set`, `meal.pick`, `day.note`…) are still understood.

## Validation and application

1. `parseOutput` extracts the JSON (tolerating code fences), normalises harmless mistakes (Spanish or English day names, `agenda_add` spelling, a single target day for `day.copy`) and validates **each operation separately** against the module that owns it, so one bad operation never discards the good ones. Operations that do not validate are counted as `dropped`.
2. Schemas are forgiving about _shape_ (`"8:00"` → `"08:00"`, `"4"` sets → `4`, `null` → not given) and strict about _meaning_ (valid days, slots, limits).
3. `kernel.apply` (pure, unit-tested) routes each operation to its module. Each one applies whole or not at all: one that cannot apply (unknown id, full day, nothing to change), throws, leaves data its module's schema rejects or leaves everything as it was is undone and reported in `rejected`, and the rest still apply. An operation that changes something in a module that is off screen puts that module on screen.
4. `commit_assistant_turn` saves a changed document with `save_plan` and the expected version. On a conflict (another device saved in between) the route reloads the plan and re-applies the same operations once.
5. Record operations are resolved by their module into dated facts and stored in `entries`. They never change the plan. The route turns the weekday of each fact into a date ([`lib/record-date.ts`](../apps/web/lib/record-date.ts)): the week on screen, except that tomorrow said on a Sunday and yesterday said on a Monday mean what they say. Each change carries its date, a conflicting stored value aborts the transaction, and when what is stored cannot be read nothing is resolved at all.

Nothing the model writes reaches the database without passing its module's schema, the kernel and the Postgres check on the envelope.

The model writes `reply` before anything is applied, so it can claim a change that was then refused. The response carries `rejected` and `dropped` (which includes whatever went over the limit of operations per answer), and when nothing changed the Change Receipt shows the reason instead of the model's sentence.

The request carries `docVersion`, the document version the caller reads. A caller that does not send the current one is turned away with `bad_request` before the model is asked: a tab left open since before an upgrade would not understand the answer.

## Prompt

[Capability guides](../apps/web/lib/assistant/capabilities.ts) keep design advice in application code. Shared rules cover naming, safety and the basic grammar. A creation request can use every guide. For follow-ups, the request and features present in the plan select additional instructions for measurements, connections and title matching. Each guide appears once. Its text comes exclusively from the host, with the numeric options drawn from the [editor and validation catalogue](../apps/web/modules/custom/measurement.ts). User content can select a guide but cannot supply its instructions. Validity is enforced at the schema and operation boundaries independently of selection.

The system prompt is composed in three layers.

- **The host** ([`lib/assistant/prompt.ts`](../apps/web/lib/assistant/prompt.ts)): who the assistant is, the vocabulary every operation shares (day keys, 24 h times) and the rules that hold everywhere: change only what was asked, never invent data, use exact ids, what "weekdays"/"weekend"/"every day" mean (one operation per day, or one with all of them when the operation has a `days` field), natural am/pm defaults, short titles in the user's language, answer questions with no operations, how to arrange the screen. The reply language follows the interface language.
- **Each module** (`assistant` in its `module.ts`): what it holds and how its data is laid out, one line per operation with an example, and its own rules. Each module is listed with the name the person sees, so "Comidas" finds its way to `fuel`, and one they renamed with both: `train (the user calls it "Gym", their own name for "Entreno")`.
- **Reference texts** of the modules on screen only, such as the move library.

The user message says which modules are on screen and in what order, the tone, icon and background of every module (and how it came, where the person changed it), gives the data of those on screen as JSON (days with nothing are left out) and quotes the request.

### Linking exercises to illustrations

While Training is on screen the system prompt ends with the move library: 302 slugs grouped by what they train (about 1,500 tokens). For every exercise the model adds `"move"`, the slug of the same movement with the same equipment, or leaves it out for sports and classes. The model only **links** an existing drawing; it never generates images, so the cost per request stays flat.

Unknown slugs are dropped by the operation schema (the exercise is kept), and the app falls back to a deterministic matcher on the exercise name ([`moves-match.ts`](../apps/web/modules/train/moves-match.ts)): Spanish gym vocabulary is translated to the library's English words ("press de banca" → bench press, "jalón" → lat pulldown, "remo inclinado" → bent-over row) and moves are scored by weighted word overlap. Tests pin both the matcher and the catalogue.

## Model and configuration

Any OpenAI-compatible `chat/completions` endpoint works. Production uses the OmniRoute gateway:

| Variable             | Meaning                                        |
| -------------------- | ---------------------------------------------- |
| `OMNIROUTE_BASE_URL` | Base URL ending in `/v1`                       |
| `OMNIROUTE_API_KEY`  | Server-only key                                |
| `OMNIROUTE_MODEL`    | Model id (for example a small reasoning model) |

Requests use JSON mode (`response_format: { type: "json_object" }`) and `temperature: 0.1`. Some gateways only accept JSON mode when an input message contains the word "json"; the user message always does. Typical latency is 2–4 seconds.

## Limits

| Limit                     | Value                           |
| ------------------------- | ------------------------------- |
| Input length              | 600 characters                  |
| Calls per user per minute | 8                               |
| Calls per user per day    | 400 (120 for anonymous users)   |
| Operations per answer     | 60                              |
| Model timeout             | 45 s (route `maxDuration` 60 s) |

Model calls are logged in `assistant_requests` with its status (`ok`, `no_changes`, `invalid_output`, `model_error`, `conflict`), model and latency. Plan edits also store input in `plan_revisions`, separately from account history.

## Privacy

The user's sentence and the current on-screen plan are sent to the configured model provider to produce the answer. Continued chats also send the provider-safe context described above. The app does not attach an email or account id to model requests. Text the user supplies can itself contain private information. Self-hosters can point `OMNIROUTE_BASE_URL` at any provider or local model with an OpenAI-compatible API.

## Testing changes to the prompt

- Unit tests: `pnpm --filter @powerweek/web test` (prompt, every module's operations) and `pnpm --filter @tukkteam/modules test` (the kernel, reading model output).
- Manual: run the app, try the sentences in `dict.dock.examples` plus edge cases (questions, unknown items, "every day", moves between days, a module that is off screen, "put training first") and check the receipt.

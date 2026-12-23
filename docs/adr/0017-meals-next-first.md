# 0017 · Meals leads with the next one, and times are optional

Date: 2026-12-23 · Status: Accepted · Issue [#64](https://github.com/tukkteam/powerweek/issues/64)

## Context

The Meals card gave its four slots the same weight, listed every slot's options as chips and ringed "the slot due now" by a table of usual hours. Three things did not work:

- The answer to "what do I eat now?" was no larger than the rest, and options took most of the card even after choosing.
- The hours were made up. People eat at different times, countries more so, and the same person changes by day. Showing "14:00" to someone who eats at noon is wrong, and asking everyone for four times before they can start is friction.
- Nothing said a meal was eaten, so the clock alone decided what was next.

## Decision

- **The next meal is lit.** Every meal is the same capsule, with its name, its dish and its tick in the same columns: dashed with nothing decided, a faint tint once decided, dimmer once eaten. The next one is filled with the full tone, its dish a little larger. Ticking it sends the light on to the one after. No "due now" label: the light says it.
- **Options are bubbles, open only while there is something to decide.** Until one is chosen the capsule is an empty outline that asks, with the options under it. Choosing makes that bubble grow into the capsule and the rest go. One meal is open at a time; tapping the capsule opens it again. Where bubbles do not fit, they open in the whole module.
- **A time is optional, per meal and per day of the week** (`days.<day>.times.<slot>`), set in the module's settings (a button in the card's header), in a meal's editor, or by voice (`fuel.times.set`). Only a time someone gave is ever shown, on the card or on the Day Bar. The assistant neither asks for times nor invents them.
- **Usual hours stay as a hidden guess** (`guessTimes`), by language, only to work out which meal is next when nobody has said.
- **A meal can be ticked as eaten** (`eaten:<slot>`, a dated fact, by hand or with `fuel.eat`). Once the day has a tick, ticks lead and the clock follows.
- **Times are routine.** Clearing a day or copying one onto another leaves them alone.
- **`times` came without a new version of the module's data.** Data written before is still valid, so there is nothing to migrate; and a new version would have made every open tab of the older app unable to read anyone's meals, rather than only those of people who set a time.

## Consequences

- Meals without a time are no longer on the Day Bar. That is the price of not inventing them.
- `ModuleCard` can show a module's settings (`onSettings`), and `EditorDialog` can send several operations at once. Any module can use both.
- The guess can be wrong for someone who neither ticks nor sets times: the lit meal may then be the wrong one. One tick or one time puts it right.

## Revised the same day

The first version drew the next meal as a large orange bar with its dish inside, and the others as text under a thin bar each. Used for real, the thin bars read as separators and the other meals looked left outside; the large dish was too loud, and its tick sat in another place and size than the rest. One capsule for all, with one of them lit, says the same with one shape. The data, the options and the times did not change.

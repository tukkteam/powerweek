# 0017 · Meals leads with the next one, and times are optional

Date: 2026-12-23 · Status: Accepted · Issue [#64](https://github.com/tukkteam/powerweek/issues/64)

## Context

The Meals card gave its four slots the same weight, listed every slot's options as chips and ringed "the slot due now" by a table of usual hours. Three things did not work:

- The answer to "what do I eat now?" was no larger than the rest, and options took most of the card even after choosing.
- The hours were made up. People eat at different times, countries more so, and the same person changes by day. Showing "14:00" to someone who eats at noon is wrong, and asking everyone for four times before they can start is friction.
- Nothing said a meal was eaten, so the clock alone decided what was next.

## Decision

- **The next meal is large, its dish inside the bar.** The bar grows to hold the text. The other meals are quiet rows under a thin bar: dashed with nothing decided, faint once decided, full once eaten. No "due now" label: the size says it.
- **Options are bubbles, open only while there is something to decide.** Until one is chosen the bar is an empty outline that asks, with the options under it. Choosing makes that bubble grow into the bar and the rest go. One meal is open at a time; tapping the bar opens it again. Where bubbles do not fit, they open in the whole module.
- **A time is optional, per meal and per day of the week** (`days.<day>.times.<slot>`), set in the module's settings (a button in the card's header), in a meal's editor, or by voice (`fuel.times.set`). Only a time someone gave is ever shown, on the card or on the Day Bar. The assistant neither asks for times nor invents them.
- **Usual hours stay as a hidden guess** (`guessTimes`), by language, only to work out which meal is next when nobody has said.
- **A meal can be ticked as eaten** (`eaten:<slot>`, a dated fact, by hand or with `fuel.eat`). Once the day has a tick, ticks lead and the clock follows.
- **Times are routine.** Clearing a day or copying one onto another leaves them alone.
- **`times` came without a new version of the module's data.** Data written before is still valid, so there is nothing to migrate; and a new version would have made every open tab of the older app unable to read anyone's meals, rather than only those of people who set a time.

## Consequences

- Meals without a time are no longer on the Day Bar. That is the price of not inventing them.
- `ModuleCard` can show a module's settings (`onSettings`), and `EditorDialog` can send several operations at once. Any module can use both.
- The guess can be wrong for someone who neither ticks nor sets times: the large meal may then be the wrong one. One tick or one time puts it right.

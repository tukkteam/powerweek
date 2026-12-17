# 0015 · A module takes any size, and its card makes good use of each

Date: 2026-12-17 · Status: Accepted

## Context

Since #21 (ADR 0014) every module listed the sizes a person could give it (`sizes`), a handful each: Meals could be two columns wide or four, nothing between. Each size was drawn by hand, and a bigger box mostly drew the same things larger; Training's exercises scrolled inside their card. PR #55 set the rule for Training that a bigger box shows more before it shows larger and that nothing scrolls inside a card. On 2026-12-17 the owner asked to try complete freedom instead: any size the grid allows, each one used well, not by scaling the content but by choosing what to show in detail, what to compact and what to leave out; and shared rules every module can lean on, because the assistant is meant to write modules of its own later.

## Decision

- **Any size from 1×1 to 4×8.** `sizes` leaves the contract. A module may narrow the range with `minSize` and `maxSize` (by default all 32 sizes), and every size between them is allowed. The corner and the arrow keys move a cell at a time; by voice, "bigger" and "smaller" step through a ladder (1×1, 2×2, 4×2, 4×4, 4×6, 4×8) and a number of columns or rows goes to the closest size allowed.
- **Three forms, chosen by pixels.** The host measures each card's box and gives it a room (`roomOf`): a _glance_ in one column of a phone or one row, _compact_ in two columns of a phone or two rows, _full_ otherwise. Never by cells or by the screen's breakpoints: two columns are 184 px on a phone and 608 on a desktop. A card's padding follows its room.
- **The host draws every glance**, from a small contract each module fills (`Glance`: a value, a label, progress, done, lines, text, and the day in one line, `summary`), so the smallest boxes look alike across modules.
- **Nothing scrolls inside a card, and the whole module is one tap away.** A glance, a list's "+N more" and the card's title open the whole module: the same card, in a sheet with no height limit.
- **Shared pieces for every module.** `FitList` lays out a list at the richest density at which everything fits, in columns when the box is wide, ending in "+N more" at worst. `Ahead` fills the room left once the day shows whole with the next days of the week, from each module's glance. Wide boxes get their own layout (Meals' slots side by side, Habits' week as a table, Training's map beside its tiles).
- **A gallery to judge them**: `/es/dev/cards`, in development only, draws any module's card at all 32 sizes with sample data, as a phone and a desktop see it.

## Consequences

- Plans need no migration: every box from 1×1 to 4×8 was already valid. An older build that is shown a size it did not offer keeps it as it is (since #21).
- Every module must hold up at 32 sizes, twice (a phone and a desktop). The gallery, the unit tests of the layout functions and an end-to-end test that nothing scrolls inside a card guard it. The heights the layouts plan with are estimates (a line of text, a chip), so the gallery is where they are checked.
- A module written later, by a person or by the assistant, gets most of this from three things: its densities, its glance and its summary.
- Card code is more involved than one layout per module: each has a few densities and, for wide boxes, a second layout.

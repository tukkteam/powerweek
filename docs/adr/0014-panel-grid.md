# 0014 · The panel is a grid of fixed cells, like a phone's home screen

Date: 2026-12-02 · Status: Accepted · Sizes and scrolling inside a card revised by [0015](0015-cards-at-every-size.md) · Gaps revised by [0016](0016-panel-gravity.md) · The editor replaced by [0018](0018-select-in-place.md)

## Context

Since modules (ADR 0010) the panel was a list: `layout` held the ids on screen in order, and the Today screen flowed them into one column on a phone and two on a desktop. Nobody could put two small modules side by side on purpose, leave a gap, or put something at the bottom right (issue #20). Resizing modules (#21) and a layout per weekday (#22) both need a model of where things are, so it had to be agreed first. The owner chose each of the following on 2026-12-02.

## Decision

- **One grid of four columns, everywhere.** The same placement on a phone and on a desktop; only the size of a cell changes. Not one layout per screen size: what a person arranges on one device is what they see on the other.
- **Rows of a fixed height** (5.5 rem). A module takes a box of whole cells and is exactly that tall, like a widget. A card whose content does not fit scrolls inside its box, and the edge that hides more fades out (`CardBody`). Cards can ask how wide their box is with container queries.
- **Collisions push down.** A module dropped on others takes the cell; whatever is in the way moves down just enough, and what that lands on moves down in turn. ~~Nothing ever moves up: a gap left on purpose stays, and the room a module took stays free when it leaves.~~ Since ADR 0016 everything rises to close the gaps it can.
- **The document says where each module is** (`schemaVersion` 3): `layout` is a list of boxes, `{ module, x, y, w, h }`, column and row from 0. The JSON Schema bounds each box (192 rows: every module at its tallest, one under the other); that boxes stay inside the width and never overlap the kernel puts right when it reads a plan, moving down what overlaps, so nothing is dropped. A screen that making room would push past the last row is laid out again in reading order, and an operation that would do it is refused. Voice placing a module far below everything puts it in the first free row.
- **Version 2 is still read.** A list of ids becomes one column in the same order, each module full width at its own height: on a phone, the screen looks as it did. The plan is saved as version 3 with its next change, and from then on `save_plan` refuses a version 2 document for it, so a tab left open on the older app asks for a reload instead of overwriting the grid.
- **A module declares its size** (`size: { w, h }`, optional, default full width and three rows): the box it gets when it comes on screen. Agenda 4×3, Meals 4×4, Training 4×5, Notes and Habits 2×2.
- **Operations.** `layout.add`, `remove`, `move` (n-th in reading order) and `set` keep their meaning. New: `layout.place` (a module's top left cell, for "put habits next to the agenda", "move meals to the bottom") and `layout.arrange` (the whole grid at once, which the panel editor sends on Done: one receipt line, one undo). The model is told every module's column, row and size.
- **The editor** shows the cells faintly, only while arranging; a dragged card shows an outline where it will land, and the others make room live. The keyboard moves a held card one cell per arrow key.

## Consequences

- Plans keep working without a migration of their data; the database accepts versions 1, 2 and 3.
- Existing plans come out as one full-width column, so on a desktop they lose the two columns they had until someone arranges them. Since #21 a person resizes a module by its corner, the keyboard or voice; since ADR 0015, to any size from 1×1 to 4×8.
- Every card must look right at a fixed height. Training's exercises became one row that scrolls sideways; Habits drops its week bars in a narrow box.
- ~~A card moved down a row leaves a gap above it; that is by design (no compaction), and the person can drag it back.~~ Revised by ADR 0016: the grid compacts upwards.

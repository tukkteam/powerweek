# 0016 · Modules rise on the panel until they touch another, never sideways

Date: 2026-12-23 · Status: Accepted · Revises [0014](0014-panel-grid.md)

## Context

ADR 0014 let collisions push modules down and never moved anything up, so a gap left on purpose would stay. In use it was the other way round: making a card smaller or moving it left holes that stayed after Done, and nobody had left them on purpose. On 2026-12-23 the owner asked for the screen to readjust while a card is resized or moved, leaving a gap only where nothing could fill it, and asked whether something like the tiles of Windows 8 and 10 was best. Two ways were weighed:

- **Dense packing** (Windows tiles, CSS `grid-auto-flow: dense`): any card that fits a hole jumps into it, even from far below or from another column. No gap survives, but cards change order and columns by themselves, so what a person arranged is not what they see.
- **Gravity upwards** (Grafana, react-grid-layout, gridstack): each card rises in its own columns until it touches another card or the top. A hole closes when something under it fits; the order and the columns a person chose stay theirs.

The owner chose gravity.

## Decision

- **Gravity after every change.** Once collisions have pushed down what is in the way, every module, in reading order, moves up a row at a time until it touches another or the top (`rise` in `grid.ts`). It never moves sideways. A gap stays only where nothing under it fits, like two empty columns beside a short card above a full-width one.
- **Live.** The editor shows the result while a card is dragged, resized or moved by keys, and what is stored is the same. A plan stored with gaps closes them when it is read.
- **Taking a module off the screen** lets what was under it rise into its room, in the editor and in `layout.remove`.
- **Moving down means going past something.** With gravity, a card moved one row down into a hole rises straight back, so a step down (an arrow key, the step buttons) goes on until the card lands below the next one; at the bottom it does nothing and its button is disabled. Moving up works as before.

## Consequences

- A gap can no longer be left on purpose. A person who wants room beside a short card makes that card, or its neighbour, bigger.
- Possible later: offering to stretch a neighbour into a gap that gravity cannot close.

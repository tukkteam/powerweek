# 0018 · Cards are selected and arranged in place, with no edit mode

Date: 2026-12-23 · Status: Accepted · Replaces the editor of [0014](0014-panel-grid.md)

## Context

To move or resize a card, a person tapped "Arrange", which put the whole panel in an edit mode: the cards fell asleep, trembled and grew five controls each, and nothing was kept until "Done". It worked, but it was a detour for the smallest change, it had to be found, and it covered the cards it was meant to show. The owner asked for the way design tools do it: click a card to select it, then act on it.

## Decision

- **No edit mode, no "Arrange" and no "Done".** The cards on the Today screen are always live and always movable.
- **A click on an empty part of a card selects it.** Its edge lights up; a small bar over it opens it whole or takes it off, and its corner resizes it. A click outside, or Escape, lets go. A double click on an empty part opens the whole module, as its name does.
- **What a card's controls do is theirs.** Ticks, buttons and the days ahead work as ever and never select. So a module's controls must be real buttons, links or inputs, or say what they are with a `role`.
- **A mouse drags directly**, from anywhere on a card, and its corner shows when the mouse passes over. **A finger rests on a card to lift it**; moving at once scrolls the page.
- **Each change saves itself** when the card is let go, as one `layout.arrange`, with a one-line receipt to undo it. Moves from the keyboard are grouped and saved once the keys rest.
- **Adding a module** is the outline under the last card, which opens a list; the new card comes selected. With every module on screen there is no outline.
- **No measures anywhere.** Not in the bar, the receipt or the announcements: a card's size is seen, not read. (The assistant is still told them, to place things.)
- **Nothing scrolls inside a card,** selected or not. The page scrolls, and the whole module is one tap away.

## Consequences

- Every change is its own version of the plan, where a session of arranging used to be one. Undo goes back one change at a time.
- Text on the cards can no longer be selected with the mouse; in the whole module it can.
- How to do it is no longer written on a button. A line over the panel says it until a card is first selected, the edge answers the mouse, and the first touch that rests on a card shows the rest.

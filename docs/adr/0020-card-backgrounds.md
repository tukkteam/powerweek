# 0020 · A card can have a background, drawn in its module's own colour

Date: 2026-12-27 · Status: Accepted · Builds on [0019](0019-a-module-wears-the-look-its-person-gives-it.md)

## Context

A person can give a module a name, a colour and an icon, and every card was still the same flat panel. [#24](https://github.com/tukkteam/powerweek/issues/24) asks for something behind them. The difficulty is not drawing it: it is that a card is full of small text, in seven colours and two themes, and none of it may get harder to read; and that a screen of cards should not become a page of pictures to download.

## Decision

- **Eleven backgrounds, by name, from a list** ([design system](../design-system.md#card-backgrounds)). Nobody uploads one of their own: no check could tell whether text reads on it, and it would have to be stored, downloaded and moderated.
- **Every one is a shape cut out of the wash.** The wash is the most of a tone that can be behind a card and leave its text at 4.5:1 and the ring of a tick at 3:1. It is a token per tone and theme, and the build fails when one is too strong. A background takes all of the wash or part of it, and no other colour, so one drawing is right in seven tones, by Night and by Day, without checking each. Aurora also takes the two tones next to its own, and a test checks every point of it.
- **The browser draws them**, from gradients and masks made in a few lines of code. No file, no request, nothing to cache.
- **One more part of a look.** `looks.<module>.background`, changed with `look.set` (`null` for none), in the same dialog, with the same receipt and undo, and by voice.
- **On cards, and nowhere else.** The whole module is a sheet to read and write on, and the boxes of the week board are too small. No module comes with one: a screen is as quiet as its person wants it.
- **What sits on a card is told that there is something behind it.** `CardSurface` draws every card. On one with a background, boxes with text are opaque, so no drawing runs through the text, and the edge of the card takes some of the tone.
- **Plain for whoever asks for more contrast.** With `prefers-contrast: more`, or forced colours, there is no drawing and the edge takes the whole tone. Nothing moves, so there is nothing to stop for `prefers-reduced-motion`.
- **The version of the document stays at 3**, as with the looks themselves: the key is optional, and the database checks only that it is shaped like a name.

## Consequences

- An app from before this one cannot open a plan with a background: a tab left open on it asks for a reload, the migration has to be in place first, and once somebody has saved one there is no going back to an earlier build ([deployment](../deployment.md#going-back)).
- A new background needs no migration. One that a build does not have is kept as it is, and the card is drawn plain.
- Three tones changed a little, in the whole app: orange and teal by Day, violet by Night. On a tint of themselves, which the app already used as a ground, they were a step under 4.5:1.
- The ring of a tick is 80 % of the tone on every card. At 60 % it was under 3:1 by Day.
- A box with text, such as a meal that is not next, is one fixed tint, and a background goes from nothing to its whole wash. Where the two are alike the text still reads, but the box is hard to tell from what is behind it. A neutral ground with a thin edge would tell them apart, and would cost the box its colour.

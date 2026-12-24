# 0019 · A module wears the look its person gives it

Date: 2026-12-24 · Status: Accepted · Builds on [0010](0010-modules.md)

## Context

A module comes with a name, a tone and an icon, and for everybody they were the same. A panel is a personal thing: whoever trains at a gym wants to read "Gym", two similar cards are easier to tell apart in two colours, and a notes card may really be a diary. The parts were there (views only ever name "the tone", and the host sets it), but a person had no way to choose.

## Decision

- **The look is part of the plan.** The document gets an optional `looks`, next to `modules`: `{ "train": { "name": "Gym" }, "habits": { "tone": "rose", "icon": "sprout" } }`. It holds only what differs from how a module comes, for modules on screen or not. So it is saved, mirrored to other devices, listed in a receipt and undone like any other change, with nothing new to build for any of that.
- **Two operations of the kernel change it.** `look.set` takes a module and any of `name`, `tone` and `icon` (`null` gives a part back as it came), and `look.reset` gives everything back. The "Look" dialog and the assistant send the same ones.
- **One name, not one per language.** It is the person's own content, like the title of an item, and the app never translates that. A module's own name still follows the language.
- **Colours and icons come from a list, by name.** The seven tones already checked for contrast and colour blindness, and 56 icons ([`modules/palette.ts`](../../apps/web/modules/palette.ts)). There is no free colour picker: nobody can choose a colour that cannot be read by Day or by Night.
- **Two modules never share a name.** A name another module shows, in any language, is refused as a conflict. The name is how a person tells the assistant which module they mean, so it has to mean one. The assistant finds a module by the name its person gave it first, and still by the one it came with.
- **Screens draw a module from its look** (`Shown.look`), never from its definition, and a module's views take their icon from the host. A test reads the source and fails if one does not.
- **A dialog with the real card in it.** The third button of a selected card's bar, and of the whole module. The module's own card shows every choice as it is made; nothing is saved until "Save", which is one change.
- **The version of the document stays at 3.** `looks` is optional, so every stored plan is as valid as it was. The database checks that a name has 1 to 24 characters and that a tone or an icon is shaped like a name. Which ones exist is the app's to say.

## Consequences

- An app from before this one does not know the key, and reads a document strictly: a tab left open on it asks for a reload instead of saving a plan without the looks. The migration has to be in place before the app that writes them.
- A new tone or icon needs no migration. A look with one that a build does not have (a newer one wrote it) is kept as it is and drawn as the module's own.
- The icons of the list are in the app's bundle whether or not a module uses them.
- Backgrounds for cards ([#24](https://github.com/tukkteam/powerweek/issues/24)) have their place: one more part of a look, in the same dialog.

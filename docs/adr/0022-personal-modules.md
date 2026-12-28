# 0022 · Personal modules are small programs made of data

Date: 2026-12-28 · Status: Proposed · [Issue #16](https://github.com/tukkteam/powerweek/issues/16)

## Context

A person wants a shopping list assembled from the week's menu. A musician wants to choose a style and have that choice determine what to practise. Both need new behaviour while using the app. A catalogue of one-purpose cards would require a release for each variation. Giving model output the privileges of a signed-in tab would also give it access to unrelated data.

## Decision

Implement the second step of [0012](0012-modules-ship-with-the-app.md) inside the app. The person or assistant supplies a bounded definition. The host supplies the evaluator, validated operations and React views. A definition can select a source, match titles, scale quantities by occurrences, merge compatible checks, condition later steps on earlier results, and aggregate selected values. The vocabulary and worked examples are in [Personal modules](../personal-modules.md).

Store each program under its own generated id in the existing plan envelope. A new definition is a single operation with no sibling operations. The host validates it and registers a candidate in a temporary kernel. That kernel places the module and opens its initial state in one apply. Failed creations leave the original document unchanged. The saved definition participates in plan revisions, undo, sync and export. The module contract stays at 1 and the document stays at 3.

Each consumer binds a registry to the current plan. Reconstruct the registry after reading, editing, applying a remote revision or undoing. A host adapter can project occurrences from Meals, Agenda or Training into the interpreter. It only supplies weekday and title, plus the number of unchosen meal slots. This is a one-way projection. Selection and log values stay in dated entries. Existing independent modules still never import each other.

## Consequences

- A new combination works immediately. A new primitive, source, effect or view requires reviewed application code and tests.
- Definitions have no import, expression parser, network or filesystem primitive, HTML rendering, dynamic property paths, code generation, recursion or background jobs. References only point backwards to a unique row. The assistant still sees plan content through the ordinary assistant protocol. Validation limits what it can express but cannot guarantee the intent or accuracy of natural-language interpretation.
- Shared weekly lists use Monday of the visible week as their record date. A new week starts empty. Undo covers plan edits. A dated fact is corrected by changing or clearing the fact.
- An older app can preserve an unfamiliar module without being able to display it. Skip unknown versions and malformed definitions. Revalidate at both entry points. Never keep a mutable global list of a person's modules.
- This step covers personal use. Sharing, publishing, running untrusted JavaScript and managing a marketplace are separate decisions.

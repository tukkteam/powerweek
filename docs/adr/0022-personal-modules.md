# 0022 · Personal modules are small programs made of data

Date: 2026-12-28 · Status: Proposed · [Issue #16](https://github.com/tukkteam/powerweek/issues/16)

## Context

A person wants a shopping list assembled from the week's menu. A musician wants to choose a style and have that choice determine what to practise. Both need new behaviour while using the app. A catalogue of one-purpose cards would require a release for each variation. Giving model output the privileges of a signed-in tab would also give it access to unrelated data.

## Decision

Implement the second step of [0012](0012-modules-ship-with-the-app.md) inside the app. The person or assistant supplies a bounded definition. The host supplies the evaluator, validated operations and React views. A definition can select a source, match titles, scale quantities by occurrences, merge compatible checks, condition later steps on earlier results, and aggregate selected values. The vocabulary and worked examples are in [Personal modules](../personal-modules.md).

Store each program under its own generated id in the existing plan envelope. A new definition is a single operation with no sibling operations. The host validates it and registers a candidate in a temporary kernel. That kernel places the module and opens its initial state in one apply. Failed creations leave the original document unchanged. The saved definition participates in plan revisions, undo, sync and export. The module contract stays at 1 and the document stays at 3.

Each consumer binds a registry to the current plan. Reconstruct the registry after reading, editing, applying a remote revision or undoing. The host projects the five built-ins and each personal module into a common set of typed, read-only outputs. The binding is by stable module and optional field id. The interpreter supports a condition, a local row per match and read-only sums. Only the host resolves dated entries and the optional 28-day practice history. The model receives the catalogue of available sources and the definitions on screen. Dated outputs stay outside the prompt. Existing independent modules still never import each other.

## Consequences

- A new combination works immediately. A new primitive, native adapter, effect or view requires reviewed application code and tests.
- Definitions have no import, expression parser, network or filesystem primitive, HTML rendering, dynamic property paths, code generation, recursion or background jobs. Within a module, conditions reference a unique earlier row. Between modules, validation rejects cycles, missing or incompatible fields and writes to derived sums. Explicit templates generate up to 64 rows per period. If a source overflows, dependent cards report a broken link until it is narrowed. The assistant still sees plan content through the ordinary assistant protocol. Validation limits what it can express but cannot guarantee the intent or accuracy of natural-language interpretation.
- Shared weekly lists use Monday of the visible week as their record date. A new week starts empty. Undo covers plan edits. A dated fact is corrected by changing or clearing the fact.
- An older app can preserve an unfamiliar module without being able to display it. Skip unknown versions and malformed definitions. Revalidate at both entry points. Never keep a mutable global list of a person's modules.
- A person may explicitly start an empty card. An ordinary item can own typed properties. The plan holds the definition of each field, its relationship to the owner and its own stable id. A field uses the same dated record store as a standalone item. It follows its owner's visibility and stays out of task counts. A connection must select its id to consume it. The host can keep a per-period maximum and present a bounded history without adding a database table or forwarding dated values to the model.
- This step covers personal use. Sharing, publishing, running untrusted JavaScript and managing a marketplace are separate decisions.

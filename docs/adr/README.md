# Architecture decision records

Short records of decisions that shape the codebase: the context, the decision and its consequences. Add one when a choice would surprise a new contributor. Copy the format of an existing record and number it sequentially.

| ADR                                                         | Decision                                                                | Status             |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------ |
| [0001](0001-web-first-native-shells.md)                     | Web-first; native apps are shells around the deployed web app           | Accepted           |
| [0002](0002-plan-as-validated-jsonb-document.md)            | One weekly plan per user as a validated JSONB document with revisions   | Accepted           |
| [0003](0003-typed-operations.md)                            | Every plan change is a typed operation applied by one pure reducer      | Accepted           |
| [0004](0004-client-data-with-rls.md)                        | Static pages; the browser reads and writes Supabase under RLS           | Accepted           |
| [0005](0005-prefixed-i18n-routes.md)                        | Language-prefixed routes and typed dictionaries without an i18n library | Accepted           |
| [0006](0006-design-tokens-single-source.md)                 | The design system's tokens.json is the single source for styling        | Accepted           |
| [0007](0007-monorepo-pnpm-workspaces.md)                    | pnpm workspaces monorepo: apps and shared packages                      | Accepted           |
| [0008](0008-move-library.md)                                | Exercise illustrations from an open library that the assistant links to | Superseded by 0013 |
| [0009](0009-dictation-listens-to-our-microphone.md)         | Dictation listens to a microphone the app opens (picked in Settings)    | Accepted           |
| [0010](0010-modules.md)                                     | A plan is a document of modules, bound by a contract and a kernel       | Accepted           |
| [0011](0011-dated-facts.md)                                 | Dated facts of every module live in one table                           | Accepted           |
| [0012](0012-modules-ship-with-the-app.md)                   | Modules ship with the app; a catalogue comes before a marketplace       | Proposed           |
| [0013](0013-mannequin.md)                                   | Exercises are performed by a mannequin laid out from parts              | Accepted           |
| [0014](0014-panel-grid.md)                                  | The panel is a grid of fixed cells, like a phone's home screen          | Revised by 0016    |
| [0015](0015-cards-at-every-size.md)                         | A module takes any size, and its card makes good use of each            | Accepted           |
| [0016](0016-panel-gravity.md)                               | Modules rise on the panel until they touch another, never sideways      | Accepted           |
| [0017](0017-meals-next-first.md)                            | Meals leads with the next one; meal times are optional                  | Accepted           |
| [0018](0018-select-in-place.md)                             | Cards are selected and arranged in place, with no edit mode             | Accepted           |
| [0019](0019-a-module-wears-the-look-its-person-gives-it.md) | A person gives a module its name, colour and icon, from a checked list  | Accepted           |
| [0020](0020-card-backgrounds.md)                            | A card can have a background, drawn in its module's own colour          | Accepted           |
| [0021](0021-daily-panels.md)                                | Specific weekdays can share a recurring panel                           | Accepted           |
| [0022](0022-personal-modules.md)                            | Personal modules are small programs made of data                        | Proposed           |

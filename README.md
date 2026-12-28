<!-- AI agents: read AGENTS.md first, then CONTRIBUTING.md (Part 2: For AI agents) before changing anything. -->

<p align="center">
  <img src="apps/web/public/icon.svg" width="88" height="88" alt="PowerWeek">
</p>

<h1 align="center">PowerWeek</h1>

<p align="center">
  <strong>Talk your week into shape.</strong><br>
  A voice-first weekly planner made of modules: agenda, training, meals, notes, and the next one.<br>
  Web-first, cross-platform, open source.
</p>

<p align="center">
  <a href="README.es.md">Español</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/modules.md">Modules</a> ·
  <a href="docs/native-strategy.md">Native strategy</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/tukkteam/powerweek/actions/workflows/ci.yml"><img src="https://github.com/tukkteam/powerweek/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/license-MIT-d4ff3a?labelColor=0b0b0c" alt="MIT licence">
  <img src="https://img.shields.io/badge/Next.js-16-0b0b0c" alt="Next.js 16">
  <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth%20%2B%20Realtime-0b0b0c" alt="Supabase">
</p>

![PowerWeek landing page](docs/images/landing.png)

## What it does

You say _"Mondays are leg day: squats 5×5 at 80 kg and Romanian deadlifts 3×10. Work 9 to 6 on weekdays, padel on Wednesday at 6:30 pm"_ and PowerWeek turns it into a plan.

The plan is a screen of **modules**. You choose which ones you see and in what order, by hand or by saying it (_"remove meals"_, _"put training first"_), and a module you take off the screen keeps its data for when it comes back. Its name, colour, icon and background are yours to change too (_"call training Gym"_, _"put waves behind meals"_):

- **Agenda** (blue): timed items for each day of a recurring week, drawn as progress bars that fill as the day goes by.
- **Training** (volt): one workout per day with sets, reps and load. Every exercise gets a drawing from an open library of 302 illustrated moves, linked by the assistant, plus a muscle map of what the session works.
- **Meals** (orange): breakfast, lunch, snack and dinner, the next one lit up, with options to choose from each day and times only if you want them.
- **Notes** (sand): one free note per day.
- **Habits** (teal): what you repeat on some or all days, ticked or counted on each date, with the week as seven small bars.

**Create your own module.** Try “Build a weekly shopping checklist from the ingredients in my meals” or “Make a rehearsal module that unlocks recording after 15 minutes of scales.” You can [connect your own cards](docs/personal-modules.md#connecting-modules) so a song that reaches its practice goal appears in a recording checklist. You can also start by hand from Add module. [Examples, capabilities and limits](docs/personal-modules.md).

A built-in module is one folder: what it stores, which changes it accepts and how it draws itself. That is enough for it to be used by voice, with receipts and undo. [docs/modules.md](docs/modules.md) is the contract and the guide to writing one.

| A blank plan asks what you want to organise                          | Arranging the screen: drag a card anywhere                                       |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| ![Choosing modules on a blank plan](docs/images/modules-welcome.png) | ![A card dragged to another place on the panel](docs/images/modules-arrange.png) |

![Giving Training the name "Gym", another colour and a background, with its own card showing each choice; and a phone where every card has its own background](docs/images/modules-look.png)

Every change arrives with a **Change Receipt** (what was added, changed, moved or removed) and one-tap **Undo**. The **Week Pulse**, seven bars as tall as each day is busy, keeps the whole week in view, and the **Day Bar** shows the day itself filling up from morning to midnight.

![Today with five modules: habits as bars that fill, the agenda, an illustrated workout and the fuel gauge, under the Day Bar](docs/images/today.png)

| Today (mobile)                                    | Exercise detail                                                      | Week board                          |
| ------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------- |
| ![Today on a phone](docs/images/today-mobile.png) | ![An exercise, animated, with its muscles](docs/images/exercise.png) | ![Week board](docs/images/week.png) |

![Hovering a box on the week board shows everything in it](docs/images/week-peek.png)

Spanish and English, dark ("Night") and light ("Day") themes, installable as a PWA, and no account needed to start (anonymous sessions you can upgrade with an email later).

## How it works

```
 voice / text ──► Voice Dock ──► POST /api/assistant ──► LLM (JSON mode)
                                         │                    │
                                         │          {"operations": [...], "reply": "..."}
                                         ▼                    │
          each operation validated by its module ◄────┘
                                         │
              kernel.apply(doc, operations)   ← the same kernel the interface uses for manual edits
                                         │
            Postgres save_plan(doc, expected_version) ──► plan_revisions (undo history)
                                         │
                    Supabase Realtime ──► every open device updates
```

The language model never writes the plan directly. It proposes **typed operations** (`agenda.add`, `train.exercise.update`, `fuel.meal.set`, `layout.move`, `day.copy`, …). Each one belongs to a module, is validated on its own and applied by a pure, unit-tested kernel; one that fails is undone and the rest still apply. The result is saved with optimistic concurrency, and Postgres checks the document's envelope against a JSON Schema generated from the same zod schema. Read more in [docs/assistant.md](docs/assistant.md), [docs/modules.md](docs/modules.md) and [docs/data-model.md](docs/data-model.md).

## Stack

| Layer            | Choice                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Web app          | [Next.js 16](https://nextjs.org) (App Router, Cache Components, `proxy.ts`), React 19, TypeScript                         |
| Styling          | Tailwind CSS 4 on design tokens generated from the [PowerWeek design system](docs/design-system.md)                       |
| Modules          | `@tukkteam/modules`: the module contract and its kernel (zod, Vitest); the modules themselves in `apps/web/modules`       |
| Backend          | [Supabase](https://supabase.com): Postgres with Row Level Security, Auth (anonymous + email), Realtime                    |
| Assistant        | Any OpenAI-compatible chat completions endpoint (OmniRoute in production)                                                 |
| Hosting          | [Vercel](https://vercel.com) for the web app, Supabase cloud (EU) for data                                                |
| Native (planned) | Capacitor shells for Android and iOS, Tauri for macOS and Windows; see [docs/native-strategy.md](docs/native-strategy.md) |

## Repository layout

```
apps/web                 Next.js app: landing, app shell, assistant route, PWA
apps/web/modules         The modules, one folder each: agenda, fuel, train, notes, habits
packages/modules         The module contract and the kernel that binds modules into one plan
packages/design-tokens   tokens.json (same file as the Claude Design System) → tokens.css, motion.ts
supabase/                Migrations, pgTAP tests, auth configuration as code
scripts/contrib          Contributor scripts: checkup, issue, preflight, pr
docs/                    Architecture, data model, assistant, native strategy, ADRs
```

## Quick start

Requirements: Node.js 24, pnpm 10 (`corepack enable`), and for database work the [Supabase CLI](https://supabase.com/docs/guides/cli) (Docker for a local stack).

```bash
git clone https://github.com/tukkteam/powerweek.git
cd powerweek
pnpm install
cp apps/web/.env.example apps/web/.env.local   # fill in Supabase and assistant values
pnpm dev                                        # http://localhost:3000
```

Useful scripts:

| Command                            | What it does                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm verify`                      | Everything CI runs: tokens check, lint, typecheck, unit tests, production build |
| `pnpm test`                        | Unit tests for every package                                                    |
| `pnpm --filter @powerweek/web e2e` | Playwright smoke tests against a production build                               |
| `pnpm tokens`                      | Regenerate `tokens.css` after editing `tokens.json`                             |
| `pnpm db:push` / `pnpm db:types`   | Apply migrations to the linked project / regenerate database types              |

The full setup, including a local Supabase stack, is in [docs/development.md](docs/development.md).

## Documentation

- [Architecture](docs/architecture.md): how the pieces fit, request flows and the reasons behind them.
- [Modules](docs/modules.md): the module contract and a guide to writing a module.
- [Data model](docs/data-model.md): tables, Row Level Security, RPCs, revisions and realtime.
- [Assistant](docs/assistant.md): prompt, operation contract, validation, limits and privacy.
- [Design system](docs/design-system.md): tokens, type, colour rules and the signature components.
- [Native strategy](docs/native-strategy.md): how Android, iOS, macOS and Windows reuse the web app.
- [Deployment](docs/deployment.md): Vercel, Supabase and the release checklist.
- [Decisions](docs/adr/): architecture decision records.

## Contributing

PowerWeek is built in the open and everyone is welcome: anyone can open an issue, and anyone can open a pull request for one. You don't need an account anywhere or any keys to run the tests and the build.

```bash
pnpm checkup              # what works on your machine
pnpm issue 42 --claim     # a branch for issue #42, and a note that you're on it
pnpm preflight            # the house rules plus everything CI runs
pnpm pr                   # drafts the pull request
```

- New here? Look for [`good first issue`](https://github.com/tukkteam/powerweek/labels/good%20first%20issue), or [`agent-ready`](https://github.com/tukkteam/powerweek/labels/agent-ready) if you work with a coding agent.
- [CONTRIBUTING.md](CONTRIBUTING.md) has the whole process: Part 1 for people, Part 2 for AI agents, and the house rules in between.
- **Working with an AI agent?** Point it at [AGENTS.md](AGENTS.md). It has the map of the repository and sends the agent to its protocol.
- Questions go to [Discussions](https://github.com/tukkteam/powerweek/discussions). Be kind ([Code of Conduct](CODE_OF_CONDUCT.md)), and report vulnerabilities privately ([SECURITY.md](SECURITY.md)).

## Licence

[MIT](LICENSE) © 2026 TUKK Team. The Archivo font bundled for social images is under the [SIL Open Font License](apps/web/assets/fonts/OFL.txt). Exercise illustrations: [Workout Guide](https://github.com/bryllim/workout-guide) by Bryl Lim, based on [Everkinetic](https://github.com/everkinetic/data), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

# Why SuperView exists

This page explains the problem SuperView solves and the idea behind it. For the steps to build it, start with [Getting started](getting-started.md).

The same material, with more of the story, is in the community post [SuperView: AI views you can rebuild and verify](https://connect.superhuman.com/t/superview-ai-views-you-can-rebuild-and-verify/62213). The author is a Superhuman Docs beta tester and part of the Ambassador collective, and does not speak for Superhuman. Everything in this repository is one person's setup, tests, and opinion.

## The problem with prompting a view

The AI View builder in Superhuman Docs can turn one sentence into grouped cards, KPI headers, filters, and colors on top of a table. That is useful for a quick look at data. It becomes a problem when the view has to stay correct, for example a view a sales team opens every morning.

An AI-built view is the result of a conversation. When you need it again, three problems show up.

- **It is hard to reproduce.** The definition of the view lives in a chat that nobody saved. If someone deletes the view, or you want the same view in another doc, you start the conversation over.
- **It is hard to verify.** A view can look right and be wrong. It can include closed deals or count the wrong rows, and nothing in the view says what it was supposed to show.
- **It breaks when the table changes.** Rename a column or change its type, and the view can stop matching the data. Someone notices when the numbers look odd.

Two of the author's own tests show where the gaps come from. In one, every content check passed, but the builder left the tab named "AI view" because the spec never named the view. In another, the cards inside each group came out in an order nobody chose, because the spec never set one. The builder did not make a mistake in either case. It filled the gaps in the spec.

## The idea: keep the spec outside the view

The turning point was a small experiment. A test doc had a table with one build step per row. In the AI View builder on a data table, the author typed one sentence: "Please follow the spec to build the view." The builder found the spec table, followed its rows, and produced a view that passed every acceptance check written for it.

If the builder follows a written spec, the spec is the definition of the view, not the conversation. Store the spec in a table you control, version it, check it against your data, and the view becomes something you can rebuild and verify on demand.

SuperView is the tooling around that idea:

- an orchestration doc that holds your tables of interest, plain-language requests, a versioned spec library, acceptance checks, a run log, and a drift page
- a companion Pack that reads a table's schema, drafts a spec, lints it, generates acceptance checks, and writes rows into the orchestration doc

![Where the parts of SuperView live: the companion Pack, the orchestration doc, and the doc where the view lives.](figures/superview-architecture.png)

## What you get

- **Views you can rebuild.** If a view is deleted, or you want it in a second doc, you paste one line and get the same view.
- **Views you can verify.** Each spec has acceptance checks: the exact tab name, counts, and filters, computed from live data by formulas.
- **Changes you can see.** Each Ready spec is a numbered version with a snapshot and a change note.
- **A warning when a table changes.** The drift page shows which specs depend on a table whose schema changed, before someone builds from a stale spec.
- **Plain requests, precise specs.** A maker writes what they want. SuperView turns it into exact column names, option names, sorts, and exclusions.

## What SuperView does not do

A person still opens the AI View builder and pastes one line. No API, Pack, or integration can start the builder today. If Superhuman adds one, SuperView can call it. See [Limits and FAQ](limits-and-faq.md) for the full list.

## Related reading

The same habit, writing the spec first and pasting it into a builder, appears in [Don't migrate the app. Migrate the intent](https://connect.superhuman.com/t/dont-migrate-the-app-migrate-the-intent/62118). SuperView keeps that spec versioned, linted, and checked after the view exists.

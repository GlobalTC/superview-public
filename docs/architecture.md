# Architecture

This page explains how SuperView is put together and why. For the facts about each formula, see the [Formula reference](formula-reference.md).

![Where the parts of SuperView live.](figures/superview-architecture.png)

## Three places

SuperView spreads across three places.

- **The companion Pack** does the precise work. It reads a table's schema through the Docs API, drafts a spec, lints it, generates acceptance checks, and writes rows into the orchestration doc.
- **The orchestration doc** is an ordinary doc where people work. It holds the targets, the requests, the spec library, the checks, the run log, and the drift and metrics pages.
- **The doc where the view lives** holds your data and the finished AI View. SuperView never moves either one.

The only link between the spec and the view is one sentence that a person pastes into the AI View builder. The builder reads the spec table and builds the view.

## Why the Pack uses no outside AI service

The Pack drafts and lints with fixed rules, not with a language model. The same request against the same table produces the same spec, which is what makes a spec reproducible. The Pack talks only to the Docs API, with your own token.

The design considered three options for the fuzzy part, which is turning free text into a spec:

| Option | How | Trade-off |
|---|---|---|
| Call an outside AI service from the Pack | The Pack sends the request to a model provider | Most control, but a second network domain needs approval, and it needs a key, a cost, and care with the one-minute execution limit |
| Deterministic Pack plus a Docs AI column | The Pack does schema binding, patterns, templates, and lint. A Docs AI column normalizes messy free text, using a prompt the Pack builds | One network domain, no keys, fast. The prompt is visible in the doc |
| An agent skill that calls the formulas | A chat agent orchestrates the Pack | A natural chat flow, but it runs in the agent, not in the doc |

SuperView uses the second option. `BuildNormalizationPrompt` builds the prompt for the Docs AI column. `DraftSpec` accepts the column's JSON output, and `LintSpec` checks the result, so the model never has the last word.

## The knowledge base

The rules the drafter and linter use live in code, in [pack/src/kb/](../pack/src/kb). Each file covers one topic.

| File | Holds |
|---|---|
| `capabilities.ts` | What the AI View builder does reliably, what it does not, and the 12,000-word budget |
| `phrases.ts` | The sentence templates that worked in testing, such as `Name this view '<View name>'.` |
| `types.ts` | How each column type is described, aggregated, and filtered |
| `patterns.ts` | The four layout patterns and the role resolver that maps columns to roles |
| `checks.ts` | The acceptance check generators and the scorecard |

Each lesson has a test fixture, so a change to a rule shows up as a failing test.

## Source layout

| File | Role |
|---|---|
| `pack.ts` | The Pack definition: the network domain, authentication, and all 14 formulas and actions |
| `coda-api.ts` | Table URL parsing and the Docs API calls |
| `schema.ts` | Schema reading, normalization, and the hash |
| `draft.ts` | Spec and check drafting, and the live scorecard |
| `lint.ts` | The linter |
| `actions.ts` | `AddSpecRows` and `PromoteSpec` |
| `oneliner.ts` | The one-line sentence |
| `recommend.ts` | View recommendations |
| `intent.ts` | Request analysis and the normalization prompt |
| `drift.ts` | Schema diff and spec healing |
| `dates.ts` | Resolving "today" in the doc's timezone |

Most logic is in pure functions that take a schema and return a value. The formulas are thin wrappers that read the schema and call them, which is why the tests run offline.

## Schema hash and drift

The schema hash is a fingerprint of the sorted column names and types. A spec records the hash at draft time. When the live hash differs, the table has changed, and the spec may no longer match it. `DiffSchemas` says what changed, and `HealSpec` rewrites the steps for renames.

## Constraints from the platform

These come from the Packs platform and shape the design:

- A Pack can reach one network domain by default. SuperView uses `coda.io`.
- A formula call has about a one-minute execution limit.
- Actions run behind buttons and automations. They return text, not objects.
- No Pack, API, or integration can start the AI View builder. That is why the last step stays manual.

## Larger design

[Orchestration doc v2 design](orchestrator-architecture.md) describes a fuller doc with a suggested-views gallery, a request co-pilot, a drift healer, and a live scorecard. It is a design, and it has not been built end to end.

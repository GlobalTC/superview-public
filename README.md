# SuperView

SuperView is a prototype workflow for building deterministic AI Views in Superhuman Docs. Instead of prompting the AI View builder from scratch each time, AI View specifications are stored in a table, drafted and linted against the live table schema using a deterministic Pack, and applied by pasting a single generated sentence into the AI View builder.

Background and rationale: [SuperView: AI views you can rebuild and verify](https://connect.superhuman.com/t/superview-ai-views-you-can-rebuild-and-verify/62213).

> **Note:** There is no published Pack to install and no copyable doc template yet. You build the orchestration doc by hand (see [docs/doc-template.md](docs/doc-template.md)) and create your own Pack from this source.

## How the pieces fit

The Pack provides eight building blocks: six formulas for columns or canvas formulas, and two actions for buttons. It talks only to the Docs REST API and calls no external AI service—drafting and linting use fixed rules, so the same request against the same table produces the same spec.

| Name | Kind | What it does |
|---|---|---|
| `ReadSchema(tableUrl)` | Formula | Reads a table's columns, types, and up to 20 sample rows. Returns a normalized schema and a schema hash. |
| `SchemaHash(tableUrl)` | Formula | Returns only the hash (a short fingerprint of column names and types), for drift checks. |
| `DraftSpec(tableUrl, requirements, viewName, [specName], [sort])` | Formula | Matches plain requirements to real column names, picks a layout pattern, and returns ordered spec steps. |
| `DraftChecks(stepsJson, tableUrl)` | Formula | Generates acceptance checks: a name check, count checks, and filter, sort, and layout checks. |
| `LintSpec(stepsJson, schemaJson)` | Formula | Checks a spec against a schema and returns pass, errors, and warnings. |
| `AddSpecRows(specTableUrl, stepsJson, version, changeNote)` | Action | Writes spec steps into your `Spec steps` table with `Status` set to `Draft`. |
| `PromoteSpec(specName, [lintPassed], [specTableUrl])` | Action | Marks a spec `Ready`, but only when lint passed. |
| `OneLiner(specName, specTableUrl)` | Formula | Returns the one sentence you paste into the AI View builder. |

The sentence `OneLiner` returns looks like:

```text
Please follow the spec '<Spec name>' in the Spec steps table (<link>) to build the view.
```

## Repo layout

- `pack/` — Packs SDK TypeScript source (`pack/src/`), offline unit tests (`pack/test/`), `package.json`, and `tsconfig.json`
- `fixtures/` — JSON fixtures imported by the test suite via `../../fixtures` (kept side by side with `pack/` at the repo root)
- `docs/doc-template.md` — Tables, columns, types, and formulas for building the orchestration doc by hand
- `docs/how-to.md` — Target-design maker workflow and orchestration doc reference
- `CHANGELOG.md` — Release history
- `LICENSE-NOT-CHOSEN.md` — Current licensing status

## Install, test, and build

Run all commands from `pack/`:

```bash
# Install dependencies
npm install

# Run offline unit tests (6 files, 59 tests, mocked fetcher, no token needed)
npm test

# Run TypeScript typecheck
npm run typecheck

# Validate Pack structure and manifest
npx coda validate src/pack.ts

# Build local Pack bundle
npx coda build src/pack.ts
```

`OneLiner` makes no network calls, so it can also be executed locally:

```bash
npx coda execute src/pack.ts OneLiner "Deals — Pipeline by Owner" "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps"
```

## Create your own Pack

When ready to run the Pack in a doc, register, create, and upload your own copy using **your own** Docs API token:

```bash
cd pack
npx coda register
npx coda create src/pack.ts
npx coda upload src/pack.ts
```

> **Security warning:** The CLI writes your API token to `.coda.json` and your new Pack ID to `src/.coda-pack.json` (i.e. `pack/src/.coda-pack.json`). Both are gitignored in this repository—never commit them.

### Naming note

The Pack is built on the Packs SDK, which still uses Coda names in its package (`@codahq/packs-sdk`), its CLI (`coda`), and its API base URL (`coda.io/apis/v1`). Those remain as-is in the code.

## Known gaps

- **Dates are pinned.** `DraftSpec`, `DraftChecks`, and `AddSpecRows` default "today" and the `Changed` date to `2026-11-16`. Overdue checks compare against that date, not the current one. Change the defaults before relying on overdue views.
- **Lint result is written as PASS.** `AddSpecRows` writes `"PASS"` to `Lint result` unless the caller passes a different value, and the action itself does not run `LintSpec`. Run `LintSpec` separately and treat that column as a placeholder until updated.
- **Promote only posts a new Ready row.** `PromoteSpec` posts a new row with the spec name and `Status` set to `Ready`. It does not update existing step rows and does **not** snapshot steps into `Spec versions`. `lintPassed` defaults to `true`, so the gate is only as good as the value passed.
- **Sort and layout checks don't compute.** Their generated formulas use functions Docs cannot evaluate as written, so verify sort and layout by eye.
- **Select options come from sample rows.** The Docs API does not return a column's full option list, so an option that never appears in the first 20 rows is unknown to the linter.
- **You still paste the line.** No API, Pack, or integration can trigger the AI View builder today.
- **Demo table name fallback.** `pack/src/schema.ts` has a demo fallback that names table ID `grid-DealsTable` `"Deals"` when no table name is given.
- **Deprecated SDK dependency.** `npm install` warns that `@codahq/packs-sdk` is deprecated in favor of `@superhuman/plugins-sdk`, and this code has not been migrated.
- **Reconstructed doc pages are untested.** The `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` parts of the doc design are reconstructed from design notes and are untested.

## Feedback

If you try building SuperView or hit edge cases—especially non-pipeline tables, specs that pass lint but produce the wrong view, or builds requiring more than one prompt—please open an issue in this repository.

## License

The owner has not chosen a license yet, so no reuse rights are granted until one is added. See [LICENSE-NOT-CHOSEN.md](LICENSE-NOT-CHOSEN.md).

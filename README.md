# SuperView

SuperView is a prototype workflow for building deterministic AI Views in Superhuman Docs. Instead of prompting the AI View builder from scratch each time, AI View specifications are stored in a table, drafted and linted against the live table schema using a deterministic Pack, and applied by pasting a single generated sentence into the AI View builder.

Background and rationale: [SuperView: AI views you can rebuild and verify](https://connect.superhuman.com/t/superview-ai-views-you-can-rebuild-and-verify/62213).

> **Note:** This 0.3.0 Pack source has not been uploaded, and there is no copyable doc template yet. You build the orchestration doc by hand (see [docs/doc-template.md](docs/doc-template.md)) and create your own Pack from this source. The previously installed Pack runs the 0.2.0 source, without these gap fixes.

## How the pieces fit

The Pack provides fourteen building blocks: twelve formulas for columns or canvas formulas, and two actions for buttons. It talks only to the Docs REST API and calls no external AI service—drafting and linting use fixed rules, so the same request against the same table produces the same spec.

| Name | Kind | What it does |
|---|---|---|
| `ReadSchema(tableUrl)` | Formula | Reads a table's name, row count, columns, and rows (paged, up to 2,000). Returns a normalized schema, hash, and warnings about anything incomplete. |
| `SchemaHash(tableUrl)` | Formula | Returns only the hash (a short fingerprint of column names and types), for drift checks. |
| `DraftSpec(tableUrl, requirements, viewName, [specName], [sort])` | Formula | Matches plain requirements or normalized intent JSON to real column names, picks a layout pattern, and returns ordered spec steps. It writes nothing. |
| `DraftChecks(stepsJson, tableUrl)` | Formula | Generates acceptance checks: a name check, count checks, and filter, sort, and layout checks. |
| `LintSpec(stepsJson, schemaJson)` | Formula | Checks a spec against a schema and returns pass, errors, and warnings. |
| `AddSpecRows(specTableUrl, stepsJson, version, changeNote, [targetTableUrl])` | Action | Runs `LintSpec` against the target table, then writes the steps into your `Spec steps` table with `Status` set to `Draft` and the real `Lint result`. The target is `targetTableUrl` if you pass it, otherwise the table named in the steps' `Target table` in the same doc. |
| `PromoteSpec(specName, [lintPassed], specTableUrl, [versionsTableUrl])` | Action | Promotes the latest version of a spec to `Ready` only when every step's `Lint result` is `PASS`: writes a `Spec versions` snapshot and sets `Status` to `Ready` on the existing step rows. `specTableUrl` is required (`optional` in the SDK only to keep argument order). `lintPassed` has no default and cannot override a failing row. `versionsTableUrl` is optional; without it the Pack looks for a table named `Spec versions` in the same doc. |
| `OneLiner(specName, specTableUrl)` | Formula | Returns the one sentence you paste into the AI View builder. |
| `RecommendViews(schemaOrTableUrl)` | Formula | Inspects a schema (JSON or table URL) and returns ranked, zero-prompt view recommendations. |
| `AnalyzeIntent(requirements, schemaJson, [viewName])` | Formula | Scores a request against the schema before drafting: readiness, bound columns, inferred exclusions, and ambiguities. |
| `BuildNormalizationPrompt(schemaJson, rawRequirements, [viewName])` | Formula | Builds a schema-constrained meta-prompt for a Docs AI column, so messy phrasing can be normalized into JSON for `DraftSpec`. |
| `DiffSchemas(oldSchemaJson, newSchemaJson)` | Formula | Compares a baseline schema with the current one and reports renamed, added, or removed columns and select-option changes. |
| `HealSpec(stepsJson, oldSchemaJson, newSchemaJson)` | Formula | Rewrites drifted steps for renamed columns and options, then re-lints against the new schema. |
| `EvaluateChecks(stepsJson, schemaOrTableUrl, [today])` | Formula | Computes a live QA scorecard (counts, sums, overdue items, per-group breakdowns) to compare with the built view. Dates default to the current date in the doc's timezone; `today` is an optional `YYYY-MM-DD` override. |

The sentence `OneLiner` returns looks like:

```text
Please follow the spec '<Spec name>' in the Spec steps table (<link>) to build the view.
```

## Repo layout

- `pack/` — Plugins SDK TypeScript source (`pack/src/`), offline unit tests (`pack/test/`), `package.json`, and `tsconfig.json`
- `fixtures/` — JSON fixtures imported by the test suite via `../../fixtures` (kept side by side with `pack/` at the repo root)
- `docs/doc-template.md` — Tables, columns, types, and formulas for building the orchestration doc by hand
- `docs/how-to.md` — Target-design maker workflow and orchestration doc reference
- `docs/orchestrator-architecture.md` — Target-design blueprint for the orchestration doc (untested)
- `CHANGELOG.md` — Release history
- `LICENSE` — MIT License

## Install, test, and build

Run all commands from `pack/`:

```bash
# Install dependencies
npm install

# Run offline unit tests (8 files, 88 tests, mocked fetcher, no token needed)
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

The Pack is built on `@superhuman/plugins-sdk`. The CLI is still called `coda`, and the API base URL is still `coda.io/apis/v1`. Those remain as-is in the code.

## Known gaps

### Closed in 0.3.0

- **Dates default to today.** `DraftSpec`, `DraftChecks`, `EvaluateChecks`, and `AddSpecRows` use the current date in the doc's timezone. `EvaluateChecks` still accepts an optional `today` override.
- **`AddSpecRows` runs `LintSpec` and writes the real result.** It no longer writes a default `PASS`. If the target table cannot be read, it writes `NOT RUN: …`.
- **`PromoteSpec` updates the existing step rows and writes a `Spec versions` snapshot.** It requires `specTableUrl`, has no `lintPassed` default, and refuses if any step's `Lint result` is not `PASS` or if the versions table cannot be found.
- **Sort and layout checks are computable.** Sort is computed by the Pack (the expected value is the ordered open rows in each group). Layout uses a plain Docs formula (`Filter(…).[Group].Unique().Count()`).
- **Select-option coverage is explicit.** Options come from column format when the API gives them, otherwise from a paged row scan, and incomplete scans are marked (see remaining limits).
- **No demo table-name shortcut.** `ReadSchema` uses the API's table name, or the table ID if the API doesn't provide one. It never hard-codes a name for a known table ID.
- **SDK migrated.** The dependency is `@superhuman/plugins-sdk` (a drop-in rename of the deprecated `@codahq/packs-sdk`).

### Remaining limits

- No API, Pack, or integration can trigger the AI View builder, so you still paste the line.
- Select options come from column format when the API gives them, else from paged rows (200/page, max 2,000). Incomplete scans are marked, and lint treats unseen values as warnings.
- The reconstructed `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` pages are untested.
- `Approved by` is left blank because the Pack cannot identify the user who clicked Promote.
- This 0.3.0 Pack has not been uploaded. The live Pack v5 is upstream 0.2.0.

## Feedback

If you try building SuperView or hit edge cases—especially non-pipeline tables, specs that pass lint but produce the wrong view, or builds requiring more than one prompt—please open an issue in this repository.

## License

This repository is licensed under the MIT License. See [LICENSE](LICENSE).

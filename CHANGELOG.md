# Changelog

All notable changes to the SuperView project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Documentation and examples

No Pack behavior changed.

#### Added
- A guided doc set under `docs/`: getting started, build the Pack, build the orchestration doc, run the workflow, formula reference, spec rules, architecture, troubleshooting, and limits and FAQ. A page index is in `docs/README.md`.
- `docs/why-superview.md`, adapted from the published community post, with its two figures.
- `examples/deals-pipeline-by-owner/`: the Pack's real output at each stage of the loop, including a drift and heal case. `pack/test/examples.test.ts` regenerates and checks these files, which adds 2 tests.
- `templates/`: CSV column headers for each doc table, and the 12-row sample Deals table.
- `CONTRIBUTING.md`.

#### Changed
- `README.md` is shorter and links to the new guides.
- `docs/doc-template.md` is rewritten as a table reference.
- `docs/orchestrator-architecture.md` is retitled "Orchestration doc v2 design (untested)".

#### Removed
- `docs/how-to.md`. Its workflow moved to `docs/workflow.md`, and its table descriptions moved to `docs/doc-template.md`.

#### Tests
- Offline unit tests: 9 files, 90 tests.

## [0.3.0] - 2026-12-01

### Closed known gaps in the 0.2.0 Pack source

This is source for a new Pack version. It has not been uploaded. The previously installed Pack still runs the 0.2.0 source.

#### Changed
- **Dates default to the current date.** `DraftSpec`, `DraftChecks`, `EvaluateChecks`, and `AddSpecRows` resolve "today" in the doc's timezone (`src/dates.ts`). `EvaluateChecks` keeps an optional `today` (`YYYY-MM-DD`) override; a malformed override is rejected.
- **`AddSpecRows` runs `LintSpec` and writes the real result** (`PASS`, `PASS with n warning(s): …`, `FAIL: …`, or `NOT RUN: …` if the target cannot be read). There is no default `PASS`. New optional parameter: `targetTableUrl`.
- **`PromoteSpec` updates existing step rows and writes a `Spec versions` snapshot** (`Spec name`, `Version`, `Snapshot`, `Diff vs previous`, `Date`). `specTableUrl` is required. `lintPassed` has no default and cannot override a failing row. New optional parameter: `versionsTableUrl`. The action refuses, and writes nothing, if the versions table cannot be found. `Approved by` is left blank.
- **Sort checks are computed by the Pack** (ordered open rows in each group). **Layout checks** use a plain Docs formula (`Filter(…).[Group].Unique().Count()`).
- **Select options:** use column format when the API provides them; otherwise page through rows (200 per page, up to 2,000). Incomplete scans are marked, and lint treats unseen values as warnings rather than errors.
- **Removed the `grid-DealsTable` → `"Deals"` demo name shortcut.** The table name comes from the API, or falls back to the table ID.
- **Migrated the SDK** from `@codahq/packs-sdk` to `@superhuman/plugins-sdk` 1.23.0 (import rename only).
- **Docs:** README, how-to, doc template, and orchestrator architecture describe the 14 formulas and the behavior above. Reconstructed pages stay labeled untested.

#### Tests
- Offline unit tests: 8 files, 88 tests.

## [0.2.0] - 2026-11-16

### Milestone M2 Enhancement: Cognitive Orchestration Workbench & Pack Intelligence v2

Expanded SuperView from a static spec compiler into a proactive, self-healing cognitive orchestration workbench with 6 new Pack formulas and the Orchestrator Doc v2 architecture blueprint.

#### Added
- **Zero-Prompt Schema-First View Recommender (`src/recommend.ts`)**:
  - `RecommendViews(schemaOrTableUrl)` formula inspecting semantic column roles and select option partitions to generate ranked, ready-to-draft view recommendations (`OpenWorkByOwner`, `PipelineByStage`, `Overdue`, `KpiHeaderGroupedList`) before the maker writes any requirements.
- **Live Requirement Co-Pilot (`src/intent.ts`)**:
  - `AnalyzeIntent(requirements, schemaJson, [viewName])` formula computing a real-time pre-draft readiness score (0–100), status (`Ready`, `Needs Clarification`, `Blocked`), column role bindings, inferred closed-stage exclusions, ambiguity warnings, and helper formula column suggestions.
- **Hybrid Docs AI Normalization Pipeline (`src/intent.ts`, `src/draft.ts`)**:
  - `BuildNormalizationPrompt(schemaJson, rawRequirements, [viewName])` formula emitting a schema-constrained meta-prompt for a Docs AI column to normalize fuzzy free-text requests into canonical JSON.
  - Enhanced `DraftSpec` (`draftSpecFromSchema`) to seamlessly consume either plain-language requirements or normalized JSON intent emitted by a Docs AI column.
- **Active Drift Auto-Remediation (`src/drift.ts`)**:
  - `DiffSchemas(oldSchemaJson, newSchemaJson)` formula pinpointing renamed columns (matched by column ID or type heuristic), added/removed columns, type changes, and renamed select options.
  - `HealSpec(stepsJson, oldSchemaJson, newSchemaJson)` formula automatically rewriting affected spec steps, updating `columnsUsed` and `schemaHash`, and verifying that `LintSpec` passes against the drifted schema.
- **Closed-Loop Live QA Scorecard (`src/kb/checks.ts`, `src/draft.ts`)**:
  - `EvaluateChecks(stepsJson, schemaOrTableUrl, [today])` formula computing live ground-truth metrics (`openRowCount`, `totalOpenAmount`, `weightedOpenAmount`, `overdueRowCount`, `overdueItems`, `closedExcludedItems`, `ownerBreakdownSummary`, and formatted `expectedValueText` on each check).
- **Orchestrator Doc v2 Architecture & Test Suite (`docs/orchestrator-architecture.md`, `test/orchestrator-intelligence.test.ts`)**:
  - Added complete v2 table, formula, and Docs AI column blueprint in `docs/orchestrator-architecture.md`.
  - Added 11 unit tests in `test/orchestrator-intelligence.test.ts`.

## [0.1.0] - 2026-11-16

### Milestone M0 + M1: Initial Pack Scaffold & Deterministic Spec Engine

Initial release establishing the SuperView companion Pack, embedded knowledge base, deterministic spec drafting pipeline, spec linting, and acceptance verification against unseen tables.

#### Added
- **Pack Scaffolding (`pack/`)**:
  - Initialized TypeScript project structure with `pack.ts`, `package.json`, and `tsconfig.json` on the Packs SDK (`@codahq/packs-sdk` at the time).
  - Configured single network domain authorization (`coda.io`) utilizing per-user `HeaderBearerToken` authentication for the Docs REST API v1.
- **Docs API & Schema Reader (`src/coda-api.ts`, `src/schema.ts`)**:
  - Robust URL parser supporting `coda.io/d/...` and `docs.superhuman.com/d/...` formats, extracting Doc ID, Table ID, and Page ID.
  - `ReadSchema(tableUrl)` formula fetching column definitions, types, display column, calculation status, and sample rows (up to 20 rows in this version).
  - Derived select options detection from sample rows for schema binding.
  - `SchemaHash(tableUrl)` formula computing a deterministic, order-independent SHA-256 hash of table columns for drift monitoring.
- **Embedded Knowledge Base (`src/kb/*`)**:
  - `capabilities.ts`: Catalog of supported AI View layouts (cards, tables, lists, grouped views, KPI headers) and known failure boundaries.
  - `phrases.ts`: Proven instruction syntax including mandatory view naming directives (`Name this view '<View name>'.`) and single-sentence triggers.
  - `types.ts`: Type-to-phrase mappings covering Date, Person, Select, Currency, Percent, Lookup, Number, and Checkbox columns.
  - `patterns.ts`: Layout synthesis patterns:
    - `OpenWorkByOwner`
    - `Overdue`
    - `KpiHeaderGroupedList`
    - `PipelineByStage`
  - `checks.ts`: Automated acceptance check generators outputting structured verification criteria and CFL (Coda Formula Language) expected expressions.
- **Deterministic Spec Drafter (`src/draft.ts`)**:
  - `DraftSpec(tableUrl, requirements, viewName, [specName], [sort])` pure core emitting step-per-row specification objects.
  - Hard requirement enforcement:
    - Step 1 strictly includes target table name and explicit `Name this view '<viewName>'.` statement.
    - Exact schema column name binding (zero invented columns).
    - Open pipeline logic: automatic exclusion of closed stages ("Closed Won", "Closed Lost") unless explicitly requested.
    - Mandatory intra-group sorting specifications.
    - Final step restatement of view name, group sorting, and exclusions.
  - `DraftChecks(stepsJson, tableUrl)` formula generating QA acceptance check records (Name, Count, Filter, Sort, Layout).
- **Spec Linter (`src/lint.ts`)**:
  - `LintSpec(stepsJson, schemaJson)` pure validator detecting:
    - Missing view names or missing Step 1 naming instruction.
    - References to non-existent columns.
    - Filter values missing from schema select options.
    - Grouped layouts lacking intra-group sort definitions.
    - Unbounded whole-table references exceeding context limits (~12k words).
- **Orchestration Actions & Helpers (`src/pack.ts`, `src/oneliner.ts`)**:
  - `AddSpecRows(specTableUrl, stepsJson, version, changeNote)` action pushing formatted step records to the orchestration doc's Spec steps table.
  - `PromoteSpec(specName)` action gating promotion of specifications from `Draft` to `Ready` on clean lint results.
  - `OneLiner(specName, specTableUrl)` formula generating the pasteable instruction prompt for the AI View builder.
- **Fixtures & Sales Deals Test Suite (`fixtures/`, `test/`)**:
  - Complete offline test fixtures for unseen CRM table `Deals` (`deals.columns.json`, `deals.rows.json`, `deals.select-options.json`, `deals.expected.json`).
  - Unit tests verifying deterministic draft generation, schema normalization, hash stability, check CFL evaluation, and lint failure modes.
- **Documentation (`docs/how-to.md`, `README.md`)**:
  - Guide for the SuperView Orchestration Doc covering the 7-step maker workflow, page layouts, and validation rules.

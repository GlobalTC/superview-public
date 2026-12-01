# Changelog

## 0.1.0 — initial public source

Initial public release of the SuperView companion Pack source, offline tests, fixtures, and orchestration doc documentation.

### Pack formulas and actions
- `ReadSchema(tableUrl)` — Reads a table's columns, types, and up to 20 sample rows, returning a normalized schema and schema hash.
- `SchemaHash(tableUrl)` — Returns only the schema hash fingerprint for drift detection.
- `DraftSpec(tableUrl, requirements, viewName, [specName], [sort])` — Binds plain requirements to live column names, selects a layout pattern, and returns ordered spec steps.
- `DraftChecks(stepsJson, tableUrl)` — Generates acceptance checks (name, count, filter, sort, and layout checks).
- `LintSpec(stepsJson, schemaJson)` — Validates spec steps against a schema and returns pass/fail status, errors, and warnings.
- `AddSpecRows(specTableUrl, stepsJson, version, changeNote)` — Writes spec steps into the `Spec steps` table with `Status` set to `Draft`.
- `PromoteSpec(specName, [lintPassed], [specTableUrl])` — Posts a `Ready` status row for a spec when lint passes.
- `OneLiner(specName, specTableUrl)` — Returns the one-sentence prompt to paste into the AI View builder.

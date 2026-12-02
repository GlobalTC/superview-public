# Formula reference

The Pack defines 14 building blocks: 12 formulas and 2 actions. Actions run behind buttons and automations. In these examples the Pack is named `SuperView`.

Every example output comes from [examples/deals-pipeline-by-owner](../examples/deals-pipeline-by-owner), which the test suite regenerates. See [Examples](../examples/README.md).

| Name | Kind | Returns | Reads the Docs API | Writes |
|---|---|---|---|---|
| [ReadSchema](#readschema) | Formula | Object | Yes | No |
| [SchemaHash](#schemahash) | Formula | Text | Yes | No |
| [DraftSpec](#draftspec) | Formula | Array of steps | Yes | No |
| [DraftChecks](#draftchecks) | Formula | Array of checks | Yes | No |
| [LintSpec](#lintspec) | Formula | Object | No | No |
| [AddSpecRows](#addspecrows) | Action | Text | Yes | Yes |
| [PromoteSpec](#promotespec) | Action | Text | Yes | Yes |
| [OneLiner](#oneliner) | Formula | Text | No | No |
| [RecommendViews](#recommendviews) | Formula | Array | Only for a table URL | No |
| [AnalyzeIntent](#analyzeintent) | Formula | Object | No | No |
| [BuildNormalizationPrompt](#buildnormalizationprompt) | Formula | Text | No | No |
| [DiffSchemas](#diffschemas) | Formula | Object | No | No |
| [HealSpec](#healspec) | Formula | Object | No | No |
| [EvaluateChecks](#evaluatechecks) | Formula | Object | Only for a table URL | No |

A table URL can be a `docs.superhuman.com` or `coda.io` link, including the shortened table IDs that browser links sometimes carry. It can also be the shorthand `docId/grid-...`.

Formulas that take `schemaJson` need the JSON text of a normalized schema, as `ReadSchema` returns. Formulas that take `stepsJson` need the JSON text of an array of step objects. See [Spec rules](spec-rules.md#step-fields).

## ReadSchema

`ReadSchema(tableUrl)`

Reads a table's name, row count, columns, and rows, and returns a normalized schema.

| Parameter | Type | Description |
|---|---|---|
| `tableUrl` | Text | The table's link |

Returns an object with `docId`, `tableId`, `tableName`, `columns`, `sampleRowCount`, `schemaHash`, `rowsScanned`, `totalRowCount`, and `warnings`. Each column has `id`, `name`, `type`, `display`, `calculated`, `formula`, `options`, `optionsSource`, and `optionsComplete`.

- Rows are read in pages of 200, up to 2,000.
- `options` comes from the column format when the API provides it, otherwise from the rows read. `optionsComplete` is true only when the list is known to be complete.
- `warnings` lists what the schema could not see, such as select options from a partial scan.
- The table name is the name the API reports, or the table ID if the API reports none.

## SchemaHash

`SchemaHash(tableUrl)`

Returns the schema hash only. The hash is a 16-character prefix of a SHA-256 over the sorted `column name:column type` pairs. It does not depend on column order, and it changes when a column is renamed, added, removed, or retyped.

## DraftSpec

`DraftSpec(tableUrl, requirements, viewName, [specName], [sort])`

Binds a request to the table's real column names, picks a layout pattern, and returns the ordered steps. It writes nothing.

| Parameter | Type | Description |
|---|---|---|
| `tableUrl` | Text | The target table's link |
| `requirements` | Text | A plain-language request, or the JSON that `BuildNormalizationPrompt` leads a Docs AI column to produce |
| `viewName` | Text | The exact tab name. Required |
| `specName` | Text, optional | The spec name. Default: `<Table name> — <View name>` |
| `sort` | Text, optional | A sort rule within groups |

The same request against the same table always produces the same spec. Dates, such as "today" for overdue logic, default to the current date in the doc's timezone.

## DraftChecks

`DraftChecks(stepsJson, tableUrl)`

Returns acceptance checks for a spec: a name check, count checks, a filter check, a sort check, and a layout check.

Each check has `checkNo`, `type`, `text`, `expectedCfl`, `evaluatedBy`, `expectedValue`, and `expectedValueText`. `expectedCfl` is a Docs formula that computes the expected value. It is empty when the Pack computed the value, as it does for sort checks.

## LintSpec

`LintSpec(stepsJson, schemaJson)`

Checks a spec against a schema. Returns `pass`, `errors`, and `warnings`. The checks are listed in [Spec rules](spec-rules.md#what-lint-checks).

## AddSpecRows

`AddSpecRows(specTableUrl, stepsJson, version, changeNote, [targetTableUrl])`

An action. Lints the steps against the target table, then writes one row per step to `Spec steps`.

| Parameter | Type | Description |
|---|---|---|
| `specTableUrl` | Text | The link to the `Spec steps` table |
| `stepsJson` | Text | The steps as JSON text |
| `version` | Number | The spec version number |
| `changeNote` | Text | What changed in this version |
| `targetTableUrl` | Text, optional | The table to lint against. Without it, the Pack looks for the steps' `Target table` by name in the same doc |

The Pack writes these columns: `Spec name`, `Step #`, `View name`, `Prompt`, `Target table`, `Columns used`, `Acceptance checks`, `Status` (`Draft`), `Version`, `Changed`, `Change note`, `Schema hash`, `Lint result`, and `Draft input`.

`Lint result` is `PASS`, `PASS with n warning(s): ...`, `FAIL: ...`, or `NOT RUN: ...` when the target could not be read.

## PromoteSpec

`PromoteSpec(specName, [lintPassed], specTableUrl, [versionsTableUrl])`

An action. Promotes the latest version of a spec to `Ready`.

| Parameter | Type | Description |
|---|---|---|
| `specName` | Text | The spec to promote |
| `lintPassed` | Boolean, optional | `false` blocks the promotion. `true` cannot override a failing row. There is no default |
| `specTableUrl` | Text | The link to `Spec steps`. Required, though the SDK marks it optional to keep the argument order |
| `versionsTableUrl` | Text, optional | The link to `Spec versions`. Without it, the Pack looks for a table named `Spec versions` in the same doc |

It refuses, and writes nothing, when any step of the latest version lacks `PASS` or when it cannot find the versions table. On success it writes a snapshot row to `Spec versions` and sets `Status` to `Ready` on the existing step rows.

## OneLiner

`OneLiner(specName, specTableUrl)`

Returns the sentence you paste into the AI View builder. It makes no network call, so it can run locally with `npx coda execute`.

```text
Please follow the spec 'Deals — Pipeline by Owner' in the Spec steps table (https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps) to build the view.
```

## RecommendViews

`RecommendViews(schemaOrTableUrl)`

Inspects a schema and returns ranked view suggestions. Each has `id`, `patternId`, `suggestedViewName`, `rationale`, `matchedColumns`, `sampleRequirements`, `defaultSort`, `exclusionSummary`, and `confidence` from 0 to 100.

For the sample Deals table it returns `Open Deals by Owner` (98), `Deals Executive KPI Summary` (96), `Deals Pipeline by Stage` (95), and `Overdue Deals` (92).

## AnalyzeIntent

`AnalyzeIntent(requirements, schemaJson, [viewName])`

Scores a request against a schema before you draft. Returns `readinessScore` from 0 to 100, `status` (`Ready`, `Needs Clarification`, or `Blocked`), `selectedPattern`, `boundColumns`, `inferredExclusions`, `resolvedSort`, `ambiguities`, `feasibilityWarnings`, and `helperColumnSuggestions`.

## BuildNormalizationPrompt

`BuildNormalizationPrompt(schemaJson, rawRequirements, [viewName])`

Returns a prompt for a Docs AI column. The prompt lists the table's real columns and options and asks for one JSON object that uses only those names. Feed the column's output to `DraftSpec` as `requirements`. The Pack itself calls no AI service.

## DiffSchemas

`DiffSchemas(oldSchemaJson, newSchemaJson)`

Compares a baseline schema with the current one. Returns `hashChanged`, `oldHash`, `newHash`, `summary`, `addedColumns`, `removedColumns`, `renamedColumns`, `typeChanges`, `optionChanges`, and `autoHealable`.

## HealSpec

`HealSpec(stepsJson, oldSchemaJson, newSchemaJson)`

Rewrites the steps of a drifted spec for renamed columns and options, updates `columnsUsed` and `schemaHash`, and runs `LintSpec` against the new schema. Returns `healed`, `newSchemaHash`, `changeSummary`, `lintPass`, `lintErrors`, and the healed `steps`.

## EvaluateChecks

`EvaluateChecks(stepsJson, schemaOrTableUrl, [today])`

Computes the expected answers for a spec from live rows, so you can compare them with the built view.

| Parameter | Type | Description |
|---|---|---|
| `stepsJson` | Text | The steps as JSON text |
| `schemaOrTableUrl` | Text | The table's link. A schema JSON string works only when it carries the rows |
| `today` | Text, optional | A date as `YYYY-MM-DD`, for what-if overdue checks. Default: the current date in the doc's timezone. A malformed value is rejected |

Returns `tableName`, `viewName`, `schemaHash`, `sampleRowCount`, `rowsScanned`, `totalRowCount`, `warnings`, `openRowCount`, `totalOpenAmount`, `weightedOpenAmount`, `overdueRowCount`, `overdueItems`, `closedExcludedItems`, `ownerBreakdownSummary`, and `checks`.

For the sample Deals table: 8 open rows, a total of 357,000, a weighted total of 206,700, and per-owner counts of 3, 2, 2, and 1.

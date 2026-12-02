# Run the workflow

This guide covers the loop you repeat for every view: read the table, write a request, draft, lint, promote, build, and check. It also covers what to do when a table changes.

![The SuperView loop from a plain request to a verified AI View, with drift monitoring.](figures/superview-loop.png)

Before you start, finish [Build and upload the Pack](build-the-pack.md) and [Build the orchestration doc](build-the-doc.md).

## Read the table

Register the table you want a view for. In the Pack, that is `ReadSchema(tableUrl)`.

The Pack reads the table's columns, types, display column, and rows through the Docs API. It returns a normalized schema and a schema hash, which is a 16-character fingerprint of the column names and types. Rows are read in pages of 200, up to 2,000.

The Docs API does not return the full option list of a select column. The Pack takes options from the column format when the API gives them. Otherwise it collects them from the rows it read. If the scan did not cover the whole table, the schema carries a warning, and lint treats an unseen option as a warning, not an error.

Optional: `RecommendViews(tableUrl)` returns ranked view suggestions for the table, such as `Open Deals by Owner` or `Overdue Deals`. Each suggestion has ready-to-use request text.

## Write the request

Write what the view should show in plain words. For example:

```text
open deals grouped by owner with amount totals, exclude closed deals, sorted by close date
```

Give the view a name. The name is required, because the builder leaves the tab named "AI view" when it is not told otherwise. Name what the view must show and what it must leave out.

Optional: `AnalyzeIntent(requirements, schemaJson, viewName)` scores the request before you draft. It reports a readiness score from 0 to 100, the columns it matched, the exclusions it inferred, and any ambiguities.

Optional: for messy requests, `BuildNormalizationPrompt(schemaJson, rawRequirements, viewName)` builds a prompt for a Docs AI column. The column turns free text into JSON that uses only real column names. `DraftSpec` accepts that JSON in place of plain words.

## Draft and write the spec

`DraftSpec(tableUrl, requirements, viewName, [specName], [sort])` returns the ordered steps. It writes nothing. By default the spec name is the table name, a space, an em dash, a space, and the view name, for example `Deals — Pipeline by Owner`.

`AddSpecRows(specTableUrl, stepsJson, version, changeNote, [targetTableUrl])` writes the steps. It does two things in order:

1. It runs the linter against the live target table.
2. It writes one row per step into `Spec steps` with `Status` set to `Draft` and the real result in `Lint result`.

The target table is `targetTableUrl` if you pass it. Otherwise the Pack looks for the table named in the steps' `Target table` in the same doc. If it cannot read the target, `Lint result` says `NOT RUN: ...`. It never writes a default `PASS`.

### Wire the Draft button

`DraftSpec` returns an array of objects, and `AddSpecRows` takes the steps as JSON text. A Draft button on your `Requests` table runs the two in order: draft, convert to JSON text, write.

This wiring has not been tested in a live doc, and no tested button formula is published here. Community posts report that appending an empty string to an object, as in `object + ""`, produces its JSON text in a Docs formula. Test that on a copy of your doc before you rely on it.

The Pack's input rules are tested. `AddSpecRows` accepts a JSON array of step objects, or an object with a `steps` array. The fields of a step are in [Spec rules](spec-rules.md#step-fields).

## Review the lint result

Open `Spec steps` and read `Lint result` on every step. The values are:

- `PASS`
- `PASS with n warning(s): ...`
- `FAIL: ...`
- `NOT RUN: ...`

If lint fails, change the request and draft again. The checks lint runs are listed in [Spec rules](spec-rules.md#what-lint-checks).

## Promote to Ready

`PromoteSpec(specName, [lintPassed], specTableUrl, [versionsTableUrl])` promotes the latest version of a spec. It promotes only when every step of that version shows `PASS` in `Lint result`. Warnings are allowed.

On success it writes a snapshot row to `Spec versions`, with `Spec name`, `Version`, `Snapshot`, `Diff vs previous`, and `Date`, and it sets `Status` to `Ready` on the existing step rows. It does not add rows to `Spec steps`.

`specTableUrl` is required, although the SDK marks it optional so the argument order stays stable. `lintPassed` has no default. Passing `false` blocks the promotion, and passing `true` cannot override a failing row.

`Approved by` stays blank. The Pack cannot tell who clicked the button, so fill it in yourself or with a `Modified by()` formula.

## Build from one line

`OneLiner(specName, specTableUrl)` returns the sentence to paste:

```text
Please follow the spec '<Spec name>' in the Spec steps table (<link>) to build the view.
```

1. Open the doc where the view should live. It can be a different doc from the one that holds the spec.
2. Open the AI View builder.
3. Paste the sentence, confirm the data table, and generate.

You must do this step by hand. See [Limits and FAQ](limits-and-faq.md#why-do-i-still-paste-a-line).

## Check and log the build

Every spec has acceptance checks. Get them with `DraftChecks(stepsJson, tableUrl)`. Get the computed values with `EvaluateChecks(stepsJson, tableUrl)`.

Always pass the table link to `EvaluateChecks`. It reads the live rows itself. A schema JSON string works only when the JSON carries the rows.

Compare the built view with these values:

| Check type | How it is computed | How you verify it |
|---|---|---|
| Name | A literal | The tab name matches exactly |
| Count | A Docs formula on your data | The counts in the view match |
| Filter | A Docs formula on your data | Excluded rows are missing |
| Sort | Computed by the Pack, because Docs formulas cannot read a view's sort order | Compare the order by eye |
| Layout | A Docs formula, such as `Filter(...).[Group].Unique().Count()` | The number of groups matches |

Then add a row to `Run log`: how many prompts the build took, whether the tab name was right, and how many checks passed. The goal is one prompt per build.

## Watch for drift

Schema drift breaks views without warning. To catch it:

1. Compare the current `SchemaHash(tableUrl)` with the `Schema hash` stored on each `Ready` or `Verified` spec.
2. If they differ, run `DiffSchemas(oldSchemaJson, newSchemaJson)`. It reports renamed, added, and removed columns, type changes, and select option changes.
3. For a rename, run `HealSpec(stepsJson, oldSchemaJson, newSchemaJson)`. It rewrites the affected steps, updates `columnsUsed` and `schemaHash`, and runs the linter against the new schema. The result says whether the spec healed cleanly and passed lint.
4. Write the healed steps as the next version with `AddSpecRows`, then promote it.

The folder [examples/deals-pipeline-by-owner](../examples/deals-pipeline-by-owner) shows this for a rename of `Owner` to `Account Executive`. Files `10` to `12` are the stale lint failure, the diff, and the healed steps.

`DiffSchemas` matches renames by column ID first, then by a type heuristic. Review a heal before you promote it.

## Reuse a spec in another doc

The spec lives in one doc, and you can build the view in any doc that can read it. Copy the one-line sentence, open the other doc, and paste it into the builder there. The link in the sentence points back to the spec table.

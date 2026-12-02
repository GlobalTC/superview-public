# Examples

## Deals: Pipeline by Owner

[deals-pipeline-by-owner/](deals-pipeline-by-owner) shows the Pack's output at each stage of the loop for the sample Deals table in [fixtures/](../fixtures). The request is "open deals grouped by owner with amount totals, exclude closed deals, sorted by close date", and the view name is `Pipeline by Owner`.

| File | Stage | Pack formula |
|---|---|---|
| `request.json` | The input | none |
| `01-schema.json` | Read the table | `ReadSchema` |
| `02-recommend-views.json` | Ranked view suggestions | `RecommendViews` |
| `03-analyze-intent.json` | Score the request before drafting | `AnalyzeIntent` |
| `04-normalization-prompt.txt` | The prompt for a Docs AI column | `BuildNormalizationPrompt` |
| `05-spec-steps.json` | The drafted spec | `DraftSpec` |
| `06-lint-result.json` | The lint result | `LintSpec` |
| `07-acceptance-checks.json` | The acceptance checks | `DraftChecks` |
| `08-scorecard.json` | The computed answers | `EvaluateChecks` |
| `09-one-liner.txt` | The line you paste into the AI View builder | `OneLiner` |
| `10-drift-lint-before-heal.json` | Lint after `Owner` is renamed to `Account Executive` | `LintSpec` |
| `11-drift-diff.json` | What changed in the schema | `DiffSchemas` |
| `12-drift-healed.json` | The healed spec | `HealSpec` |

The date is fixed at 2026-11-16, so the overdue results are reproducible. The document ID in the links is a placeholder.

## These files are tested

The files are not hand-written. The test [pack/test/examples.test.ts](../pack/test/examples.test.ts) regenerates each one from the Pack code and fails when a file differs. After you change the Pack's behavior on purpose, regenerate the files from `pack/`:

```bash
UPDATE_EXAMPLES=1 npm test -- examples
```

Then review the diff before you commit it.

# Spec rules

This page describes what a SuperView spec contains, the rules every spec follows, and the checks the linter runs. It is a reference. For the reasons behind the design, see [Architecture](architecture.md).

## Step fields

A spec is an array of steps, one object per step. The same objects become rows in `Spec steps`.

| Field | Type | Meaning |
|---|---|---|
| `specName` | Text | The spec's identifier. The same on every step |
| `step` | Number | The step number, starting at 1 |
| `viewName` | Text | The exact tab name the view must carry |
| `prompt` | Text | The instruction the AI View builder follows for this step |
| `targetTable` | Text | The source table's name |
| `columnsUsed` | Array of text | The exact column names this step uses |
| `acceptanceChecks` | Text | What the step should produce, in plain words |
| `schemaHash` | Text | The table's schema hash when the spec was drafted |
| `patternId` | Text, optional | The layout pattern the drafter chose |

The real output for the sample Deals table is in [05-spec-steps.json](../examples/deals-pipeline-by-owner/05-spec-steps.json).

## The rules every spec follows

The drafter writes specs that follow these rules. The linter rejects specs that break the first two and most of the others. Each rule closes a gap the builder would otherwise fill with a guess.

1. **Step 1 names the table and the view.** It contains the sentence `Name this view '<View name>'.`
2. **The final step restates the view name, the sort, and the exclusions.** It includes `Rename the view tab to '<View name>' (do not leave the tab named 'AI view').`
3. **Every grouped view sorts the rows inside each group.** Without a sort, the builder orders rows within a group at random.
4. **Exclusions name exact values.** Write `Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.` Do not write "show only active deals."
5. **Steps use only exact column names from the schema.** The drafter never invents a column.
6. **Every spec ships with a name check and a formula-backed count check.**

## What lint checks

`LintSpec` returns `pass`, `errors`, and `warnings`. A spec passes when there are no errors.

| Check | Result when it fails |
|---|---|
| The steps are valid JSON and the spec has at least one step | Error |
| Every step has a view name | Error |
| Step 1 contains `Name this view '<View name>'.` | Error |
| Every name in `columnsUsed` is a column of the table, matched exactly | Error |
| Every select value in a prompt exists in the column's options | Error, or a warning when the option list is incomplete |
| The spec groups rows and states no sort order | Error |
| The prompts total more than about 12,000 words | Error |
| A prompt asks for something the builder cannot do | Error |
| The final step renames the tab to the exact view name | Error |

Unsupported requests that lint catches are a Gantt chart, a 3D chart, a SQL join, a drag-and-drop mutation, a write-back to an outside API, a webhook, a Slack message, and an unbounded dump of a whole doc or workspace.

## Layout patterns

The drafter picks one of four patterns from the request and the column types.

| Pattern | Use it for |
|---|---|
| `OpenWorkByOwner` | Open items grouped by a person or owner, with totals |
| `PipelineByStage` | Items grouped by a stage or status select column |
| `Overdue` | Open items whose date is before today |
| `KpiHeaderGroupedList` | A row of summary cards above a grouped list |

## What the AI View builder handles

The embedded knowledge base records what the builder does reliably and where it guesses. It comes from testing the builder in Superhuman Docs on one day in November 2026, and the builder may change.

Reliable:

- card and list layouts
- grouping by a select, person, or lookup column
- KPI header cards for counts, sums, and weighted totals
- filters on select options, date comparisons, and blank values
- sorts, when you state them
- naming the view tab, when you state it in Step 1 and again in the final step
- status colors given as hex codes

Fragile, so the specs avoid it:

- tables it cannot see in full
- implicit view names
- ambiguous column references
- the order within a group when no sort is given

## Acceptance check types

| Type | What it verifies |
|---|---|
| `Name` | The tab carries the exact view name |
| `Count` | Row counts and sums, computed by a Docs formula on live data |
| `Filter` | Which rows must be excluded |
| `Sort` | The order inside each group, computed by the Pack |
| `Format` | Column formatting. The Pack does not generate this type yet, so add your own |
| `Layout` | The number of groups the view should show |

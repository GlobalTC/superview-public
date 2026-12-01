# The doc template

The author's working doc has the `Spec library` tables below, the `Deals` test table, and a `How to` page. Those schemas were read directly and copied with their exact column names and types. The `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` pages come from design notes and have not been built yet, so they are marked as `(reconstructed)`. Use the column names exactly as written, because the Pack writes to some of these columns by name.

A note on types: "Text" means a plain text column, "Number" a number column with no decimals, "Date" a date column, "Date and time" a date-time column, "Select list" a single-select column, and "Checkbox" a checkbox column.

## Page: How to

A plain canvas page with the seven-step loop, so anyone who opens the doc knows what to do:

1. Pick a target table and read its schema.
2. Write the request, including the view name.
3. Draft the spec.
4. Review the steps and the lint result.
5. Promote the spec to Ready.
6. Paste the one line into the AI View builder.
7. Run the acceptance checks and log the run.

## Page: Spec library, table: Spec steps (from the author's working doc)

This is the table the AI View builder reads, one row per step. The first 14 columns are the ones `AddSpecRows` writes, and their names must match exactly.

| Column | Type | What goes in it |
|---|---|---|
| Spec name | Text (display column) | The spec's identifier, the same on every step row. `DraftSpec` defaults it to "Table name — View name". |
| Step # | Number | Step order: 1, 2, 3, and so on. |
| View name | Text | The exact name the view tab must carry. |
| Prompt | Text | The instruction the builder follows for this step. |
| Target table | Text | The source table's name. |
| Columns used | Text | Comma-separated exact column names this step touches. |
| Acceptance checks | Text | What this step should produce, in plain words. |
| Status | Select list: Draft, Ready, Verified, Retired | Where the spec stands. `AddSpecRows` writes Draft. |
| Version | Number | The spec version. |
| Changed | Date | When this version was written. |
| Change note | Text | What changed in this version. |
| Schema hash | Text | The target table's hash when the spec was drafted. |
| Lint result | Text | The lint outcome `AddSpecRows` writes after running `LintSpec`: `PASS`, `PASS with n warning(s): …`, `FAIL: …`, or `NOT RUN: …`. `PromoteSpec` needs `PASS` on every step. |
| Draft input | Text | The raw request text behind the draft (hidden in views). |

The author's working doc adds these helper columns. None of them are required by the Pack.

| Column | Type | Formula or setup |
|---|---|---|
| OneLiner | Text formula | `SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>")` |
| Copy OneLiner | Button, blue | Action: `CopyToClipboard(SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>"))`. Disable if: `thisRow.[Step #] != 1` |
| OneLiner text | Text formula (hidden) | `thisRow.OneLiner` |
| Row modified | Date and time formula | `thisRow.Modified()` |
| Last generated | Date and time formula | `[Run log].Filter(CurrentValue.[Spec name] = thisRow.[Spec name].ToText()).[Run date].Max()` |
| Last activity | Date and time formula | `Max([Spec steps].Filter(CurrentValue.[Spec name] = thisRow.[Spec name]).[Row modified].Max(), [Spec steps].Filter(CurrentValue.[Spec name] = thisRow.[Spec name]).Changed.Max().ToDateTime(), [Run log].Filter(CurrentValue.[Spec name] = thisRow.[Spec name].ToText()).[Run date].Max().ToDateTime())` |
| Target table link | Link formula | A `SwitchIf` that maps each Target table name to that table's link in your doc, for example `SwitchIf(thisRow.[Target table].ToText() = "Deals", "<Deals table link>", ...)`. |
| AI draft | AI column (optional) | Notes call for an AI column whose prompt is `thisRow.[Draft input]`. Not finished yet, so treat it as optional. |

A few notes on those formulas:

- `SuperView::` assumes you name your Pack `SuperView`. If you pick another name, use that.
- When you insert a Pack formula, Docs may add your Pack account as the first argument. That's expected.
- The button is enabled only on Step 1, so each spec gets one Copy button.
- The links are the table links you copy from each table's menu. The Pack accepts both `docs.superhuman.com` and `coda.io` links, including the shortened table IDs browser links sometimes carry.

The default view of `Spec steps` groups by `Spec name`, sorts by `Last activity` (newest first) and then `Step #` (ascending), and hides `Draft input`, `AI draft`, and `OneLiner text`.

## Page: Spec library, table: Acceptance checks (from the author's working doc)

| Column | Type | What goes in it |
|---|---|---|
| Check | Text (display column) | A short label for the check. |
| Spec name | Select list of your spec names (text also works) | Which spec the check belongs to. |
| Check # | Number | Check order. |
| Check type | Select list: Name, Count, Filter, Sort, Format, Layout | The kind of check. |
| Expected (CFL or literal) | Text | The formula or literal from `DraftChecks` (its `expectedCfl` field). |
| Expected value | Text | The value that formula should produce on your live data. |

No Pack action writes to this table yet. `DraftChecks` returns the checks, and you add the rows. Design notes also list a "Check text" column; in the author's working doc, the `Check` display column plays that role.

## Page: Spec library, table: Run log (from the author's working doc)

| Column | Type | What goes in it |
|---|---|---|
| Run | Text (display column) | A label for the build. |
| Run date | Date | When you built the view. |
| Spec name | Text | The spec you built from. |
| Version | Number | The spec version you used. |
| Prompt rounds | Number | How many prompts the build took. The goal is 1. |
| View name correct | Checkbox | Whether the tab carried the exact view name. |
| Checks passed | Number | Checks that passed. |
| Checks total | Number | Checks you ran. |
| Notes | Text | Anything the builder did that surprised you. |

Design notes also call for `Target doc` (the doc where you built the view) and `Screenshot` (an image column). They're worth adding.

## Page: Spec library, table: Spec versions (reconstructed)

| Column | Type | What goes in it |
|---|---|---|
| Spec name | Text | The spec identifier. |
| Version | Number | The version number. |
| Snapshot | Text | All of the version's steps, as text. |
| Diff vs previous | Text | What changed since the prior version. |
| Approved by | Person | Who promoted it. |
| Date | Date | When it was promoted. |

`PromoteSpec` writes one row here each time it promotes a spec: `Spec name`, `Version`, `Snapshot`, `Diff vs previous`, and `Date`. It refuses to promote, and writes nothing, if it can't find this table, so create it before you wire the Promote button. Pass its URL as `versionsTableUrl`, or name it exactly `Spec versions` in the same doc as `Spec steps`. The Pack can't tell who clicked the button, so it leaves `Approved by` blank. Fill that in yourself or use a `Modified by()` formula. This table design is reconstructed and has not been tested in a live doc.

## Page: Targets, table: Targets (reconstructed)

| Column | Type | What goes in it |
|---|---|---|
| Target name | Text (display column) | A readable name, such as "Sales Deals". |
| Table URL | Link | The table's link, copied from the table's menu. |
| Doc ID | Text | The doc's ID. |
| Table ID | Text | The table's ID (`grid-...`). |
| Schema snapshot | Formula | `ReadSchema` on the Table URL. |
| Schema hash | Formula | `SchemaHash` on the Table URL. |
| Last read | Date and time | When the schema was last read. |
| Row count | Number | The table's row count. |

The how-to calls for a Refresh Schema button that reruns `ReadSchema`. Wire it however you like.

## Page: Requirements, table: Requests (reconstructed)

| Column | Type | What goes in it |
|---|---|---|
| Request | Text (display column) | A short title for the request. |
| Target | Relation to Targets | The table the view is for. |
| View name | Text (required) | The exact view name. |
| Audience | Text | Who will use the view. |
| Plain requirements | Text | The request in plain words. |
| Must show | Text | Columns that must appear. |
| Must exclude | Text | Exact values to leave out, such as Closed Won and Closed Lost. |
| Sort | Text | The sort within groups, such as "Close date ascending". |
| Status | Select list: New, Drafted, Built, Passed, Failed | Where the request stands. |
| Draft button | Button | Calls `DraftSpec` (returns steps, writes nothing), then `AddSpecRows` (lints and writes the rows). |
| Spec name | Relation to Spec steps | The spec this request produced. |

No tested formula has been published for the Draft button. Wire a button that calls `DraftSpec(tableUrl, requirements, viewName, specName, sort)` from this row (`DraftSpec` returns the steps and writes nothing), then passes the steps (as JSON text), a version number, and a change note to `AddSpecRows(specTableUrl, stepsJson, version, changeNote, [targetTableUrl])`. A Promote button works the same way with `PromoteSpec(specName, [lintPassed], specTableUrl, [versionsTableUrl])`; `specTableUrl` is required, and `lintPassed` cannot override a failing `Lint result`.

## Page: Drift (reconstructed)

A filtered view over `Targets` and `Spec steps`. It flags any target whose current `SchemaHash` differs from the `Schema hash` recorded on its `Ready` or `Verified` specs. When someone renames, removes, or retypes a column, the affected specs show up here for redrafting.

## Page: Metrics (reconstructed)

KPI cards for prompt rounds per build (SuperView compared with unassisted prompting), first-try pass rate (builds where every check passed on the first prompt), and the number of makers using it. No formulas have been written for these yet; build them from the `Run log`.

## Practice table: Deals (from the author's working doc)

This is the fictional table used for testing, and it's a good first target.

| Column | Type |
|---|---|
| Deal | Text (display column) |
| Account | Text |
| Owner | Select list: Ana Ruiz, Ben Cole, Cal Diaz, Dee Park |
| Stage | Select list: Prospect, Qualified, Proposal, Negotiation, Closed Won, Closed Lost |
| Amount | Currency (USD, no decimals) |
| Close date | Date |
| Probability | Percent |
| Next step | Text |

The 12 sample rows are in [fixtures/deals.rows.json](../fixtures/deals.rows.json) (and the column definitions are in [fixtures/deals.columns.json](../fixtures/deals.columns.json)). They include two `Closed Won` and two `Closed Lost` deals that an open-pipeline view must exclude, two open deals that are past due, and one open deal with a blank `Next step`.

## Copy this to build the doc

1. Create a new doc in Superhuman Docs.
2. Add a `How to` page with the seven steps above.
3. Add a `Spec library` page. Create `Spec steps` with the 14 Pack columns, using the exact names and types. Then add `Acceptance checks`, `Run log`, and `Spec versions`.
4. Build and connect your own copy of the Pack (see [README.md](../README.md#create-your-own-pack)), using your own Docs API token.
5. Add the `OneLiner` column and the `Copy OneLiner` button to `Spec steps`.
6. Add the `Targets` and `Requirements` pages, then wire the Draft and Promote buttons to `DraftSpec`, `AddSpecRows`, and `PromoteSpec`. Pass the `Spec steps` URL to `PromoteSpec` (it's required).
7. Add the `Drift` and `Metrics` pages when you have a few specs and runs to watch.
8. Test it on the `Deals` table. Request `"open deals grouped by owner with amount totals, exclude closed deals, sorted by close date"`, and name the view `"Pipeline by Owner"`. The spec should have three steps and pass lint, and the open count should be 8.

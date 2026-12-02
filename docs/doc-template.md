# Doc template

This is the reference for the tables in the orchestration doc: names, columns, types, and formulas. For the order to build them in, see [Build the orchestration doc](build-the-doc.md).

Use the column names exactly as written, because the Pack writes to some of them by name.

## Status of each table

| Page and table | Status |
|---|---|
| Spec library: `Spec steps`, `Acceptance checks`, `Run log` | Built in the author's working doc. Schemas were read from that doc |
| Practice table: `Deals` | Built in the author's working doc |
| Spec library: `Spec versions` | Reconstructed from design notes. Untested in a live doc |
| `Targets`, `Requests`, `Drift`, `Metrics` | Reconstructed from design notes. Untested in a live doc |

The Pack code for `Spec versions` is tested offline with a mocked API. What is untested is the table design in a live doc.

## Column types used below

- Text: a plain text column
- Number: a number column with no decimals
- Date: a date column
- Date and time: a date-time column
- Select list: a single-select column
- Checkbox: a checkbox column

## Page: How to

A canvas page with the seven steps, so anyone who opens the doc knows what to do:

1. Pick a target table and read its schema.
2. Write the request, including the view name.
3. Draft the spec.
4. Review the steps and the lint result.
5. Promote the spec to Ready.
6. Paste the one line into the AI View builder.
7. Run the acceptance checks and log the run.

## Table: Spec steps

The table the AI View builder reads, with one row per step. `AddSpecRows` writes the first 14 columns.

| Column | Type | What goes in it |
|---|---|---|
| Spec name | Text, display column | The spec's identifier, the same on every step row. `DraftSpec` defaults it to `Table name — View name` |
| Step # | Number | The step order: 1, 2, 3 |
| View name | Text | The exact name the view tab must carry |
| Prompt | Text | The instruction the builder follows for this step |
| Target table | Text | The source table's name |
| Columns used | Text | Comma-separated exact column names this step uses |
| Acceptance checks | Text | What this step should produce, in plain words |
| Status | Select list: Draft, Ready, Verified, Retired | Where the spec stands. `AddSpecRows` writes `Draft` |
| Version | Number | The spec version |
| Changed | Date | When this version was written |
| Change note | Text | What changed in this version |
| Schema hash | Text | The target table's hash when the spec was drafted |
| Lint result | Text | `PASS`, `PASS with n warning(s): ...`, `FAIL: ...`, or `NOT RUN: ...`. `PromoteSpec` needs `PASS` on every step |
| Draft input | Text | The raw request text behind the draft. Hide it in views |

### Helper columns

The author's working doc adds these columns. The Pack does not require any of them.

| Column | Type | Formula or setup |
|---|---|---|
| OneLiner | Text formula | `SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>")` |
| Copy OneLiner | Button | `CopyToClipboard(SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>"))`. Disable if `thisRow.[Step #] != 1` |
| OneLiner text | Text formula, hidden | `thisRow.OneLiner` |
| Row modified | Date and time formula | `thisRow.Modified()` |
| Last generated | Date and time formula | `[Run log].Filter(CurrentValue.[Spec name] = thisRow.[Spec name].ToText()).[Run date].Max()` |
| Last activity | Date and time formula | `Max([Spec steps].Filter(CurrentValue.[Spec name] = thisRow.[Spec name]).[Row modified].Max(), [Spec steps].Filter(CurrentValue.[Spec name] = thisRow.[Spec name]).Changed.Max().ToDateTime(), [Run log].Filter(CurrentValue.[Spec name] = thisRow.[Spec name].ToText()).[Run date].Max().ToDateTime())` |
| Target table link | Link formula | A `SwitchIf` that maps each `Target table` name to that table's link, for example `SwitchIf(thisRow.[Target table].ToText() = "Deals", "<Deals table link>", ...)` |
| AI draft | Docs AI column, optional | A prompt of `thisRow.[Draft input]`. Unfinished in the author's doc |

Notes:

- `SuperView::` assumes you named your Pack `SuperView`.
- The links are table links that you copy from each table's menu.
- The default view of `Spec steps` groups by `Spec name`, sorts by `Last activity` (newest first) and then `Step #` (ascending), and hides `Draft input`, `AI draft`, and `OneLiner text`.

## Table: Acceptance checks

| Column | Type | What goes in it |
|---|---|---|
| Check | Text, display column | A short label for the check |
| Spec name | Select list of your spec names, or text | Which spec the check belongs to |
| Check # | Number | The check order |
| Check type | Select list: Name, Count, Filter, Sort, Format, Layout | The kind of check |
| Expected (CFL or literal) | Text | The formula or literal from `DraftChecks`, in its `expectedCfl` field |
| Expected value | Text | The value that formula should produce on your live data |

No Pack action writes to this table. `DraftChecks` returns the checks, and you add the rows.

## Table: Run log

| Column | Type | What goes in it |
|---|---|---|
| Run | Text, display column | A label for the build |
| Run date | Date | When you built the view |
| Spec name | Text | The spec you built from |
| Version | Number | The spec version you used |
| Prompt rounds | Number | How many prompts the build took. The goal is 1 |
| View name correct | Checkbox | Whether the tab carried the exact view name |
| Checks passed | Number | Checks that passed |
| Checks total | Number | Checks you ran |
| Notes | Text | Anything the builder did that surprised you |

Two more columns are worth adding: `Target doc`, the doc where you built the view, and `Screenshot`, an image column.

## Table: Spec versions

Reconstructed. Untested in a live doc.

| Column | Type | What goes in it |
|---|---|---|
| Spec name | Text | The spec identifier |
| Version | Number | The version number |
| Snapshot | Text | All of the version's steps, as text |
| Diff vs previous | Text | What changed since the prior version |
| Approved by | Person | Who promoted it. The Pack leaves it blank |
| Date | Date | When it was promoted |

## Table: Targets

Reconstructed. Untested in a live doc.

| Column | Type | What goes in it |
|---|---|---|
| Target name | Text, display column | A readable name, such as "Sales Deals" |
| Table URL | Link | The table's link, copied from its menu |
| Doc ID | Text | The doc's ID |
| Table ID | Text | The table's ID, which starts with `grid-` |
| Schema snapshot | Formula | `ReadSchema` on the `Table URL` |
| Schema hash | Formula | `SchemaHash` on the `Table URL` |
| Last read | Date and time | When the schema was last read |
| Row count | Number | The table's row count |

Add a Refresh Schema button that reruns `ReadSchema`.

## Table: Requests

Reconstructed. Untested in a live doc.

| Column | Type | What goes in it |
|---|---|---|
| Request | Text, display column | A short title for the request |
| Target | Relation to `Targets` | The table the view is for |
| View name | Text, required | The exact view name |
| Audience | Text | Who will use the view |
| Plain requirements | Text | The request in plain words |
| Must show | Text | Columns that must appear |
| Must exclude | Text | Exact values to leave out, such as Closed Won and Closed Lost |
| Sort | Text | The sort within groups, such as "Close date ascending" |
| Status | Select list: New, Drafted, Built, Passed, Failed | Where the request stands |
| Draft button | Button | Calls `DraftSpec`, then `AddSpecRows`. See [Run the workflow](workflow.md#wire-the-draft-button) |
| Spec name | Relation to `Spec steps` | The spec this request produced |

## Page: Drift

Reconstructed. Untested in a live doc.

A filtered view over `Targets` and `Spec steps`. It flags any target whose current `SchemaHash` differs from the `Schema hash` recorded on its `Ready` or `Verified` specs. When someone renames, removes, or retypes a column, the affected specs appear here for redrafting.

## Page: Metrics

Reconstructed. Untested in a live doc.

Cards for:

- prompt rounds per build, with SuperView compared with unassisted prompting
- first-try pass rate, which is the share of builds where every check passed on the first prompt
- the number of makers using it

No formulas exist for these yet. Build them from `Run log`.

## Practice table: Deals

A fictional CRM table for testing. It is a good first target.

| Column | Type |
|---|---|
| Deal | Text, display column |
| Account | Text |
| Owner | Select list: Ana Ruiz, Ben Cole, Cal Diaz, Dee Park |
| Stage | Select list: Prospect, Qualified, Proposal, Negotiation, Closed Won, Closed Lost |
| Amount | Currency, USD, no decimals |
| Close date | Date |
| Probability | Percent |
| Next step | Text |

The 12 rows are in [fixtures/deals.rows.json](../fixtures/deals.rows.json), and in [templates/deals-sample.csv](../templates/deals-sample.csv) for pasting into a doc. The column definitions are in [fixtures/deals.columns.json](../fixtures/deals.columns.json).

Test the whole loop on this table. Request "open deals grouped by owner with amount totals, exclude closed deals, sorted by close date" and name the view "Pipeline by Owner". The spec has three steps and passes lint. The open count is 8, the open amount is 357,000, and the weighted open amount is 206,700.

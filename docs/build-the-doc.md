# Build the orchestration doc

This guide builds the doc that holds your targets, requests, specs, checks, and run log. The Pack writes into some of these tables, so column names must match exactly.

You can build a small version first and add pages later. The tutorial in [Getting started](getting-started.md) needs only four tables.

The full list of columns, types, and formulas is in [Doc template](doc-template.md). This guide covers the order to build them in.

## What the doc is made of

| Page | Tables | Needed for the first build |
|---|---|---|
| How to | none, a canvas page | No |
| Spec library | `Spec steps`, `Spec versions`, `Acceptance checks`, `Run log` | `Spec steps` and `Spec versions` |
| Targets | `Targets` | No |
| Requirements | `Requests` | No |
| Drift | a filtered view | No |
| Metrics | cards | No |

## Create the tables from the CSV templates

[templates/](../templates) has one CSV file per table, with the exact column names in the first row.

1. Create a new doc in Superhuman Docs.
2. For each file in `templates/`, create a table from the CSV. Name the table as shown in the table below.
3. Change each column to the type listed in [Doc template](doc-template.md). A CSV import may create plain text columns. Types matter for `Status`, `Version`, `Changed`, and the checkbox and date columns.

| File | Table name |
|---|---|
| `spec-steps.csv` | `Spec steps` |
| `spec-versions.csv` | `Spec versions` |
| `acceptance-checks.csv` | `Acceptance checks` |
| `run-log.csv` | `Run log` |
| `targets.csv` | `Targets` |
| `requests.csv` | `Requests` |
| `deals-sample.csv` | `Deals` |

The CSV files are a convenience. Their import into a new table has not been tested here. If an import does not work for you, create the columns by hand from the tables in [Doc template](doc-template.md).

## Set up `Spec steps`

`Spec steps` is the table the AI View builder reads. The Pack writes its first 14 columns by name:

`Spec name`, `Step #`, `View name`, `Prompt`, `Target table`, `Columns used`, `Acceptance checks`, `Status`, `Version`, `Changed`, `Change note`, `Schema hash`, `Lint result`, `Draft input`

Set `Status` to a select list with `Draft`, `Ready`, `Verified`, and `Retired`. Set `Version` to a number and `Changed` to a date. Make `Spec name` the display column.

## Add the one-line helper

Add a formula column named `OneLiner`:

```text
SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>")
```

Add a button column named `Copy OneLiner` that copies the same value:

```text
CopyToClipboard(SuperView::OneLiner(thisRow.[Spec name].ToText(), "<link to this Spec steps table>"))
```

Disable the button when `thisRow.[Step #] != 1`, so each spec has one copy button.

When you insert a Pack formula, Docs may add your Pack account as the first argument. That is expected.

## Set up `Spec versions`

`PromoteSpec` writes one row here each time it promotes a spec. It refuses to promote, and writes nothing, if it cannot find the table.

- Name the table exactly `Spec versions` in the same doc as `Spec steps`, or pass its link as `versionsTableUrl`.
- Use the columns `Spec name`, `Version`, `Snapshot`, `Diff vs previous`, `Approved by`, and `Date`.
- Leave `Approved by` for yourself. The Pack cannot see who clicked the button.

## Add the sample data

Create `Deals` from [templates/deals-sample.csv](../templates/deals-sample.csv) and set these types:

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

The 12 rows include two `Closed Won` and two `Closed Lost` deals that an open-pipeline view must leave out, two open deals past their close date, and one open deal with a blank `Next step`.

## Add the remaining pages

When you have a few specs, add the rest in this order:

1. `Acceptance checks` and `Run log`, so each build is recorded.
2. `Targets`, so you can read a table's schema and hash from one place.
3. `Requests`, so makers write requests in one table.
4. `Drift` and `Metrics`, once there are specs and runs to watch.

These pages are described in [Doc template](doc-template.md). The `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` designs are reconstructed from notes and have not been tested end to end in a live doc. Treat them as a starting point.

For a larger design that adds a suggested-views gallery, a request co-pilot, and a drift healer, see [Orchestration doc v2 design](orchestrator-architecture.md). That design is untested too.

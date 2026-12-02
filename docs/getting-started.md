# Getting started

In this tutorial you build one verified AI View, "Pipeline by Owner", from the sample Deals table. You start offline with no account, then install the Pack in your own Superhuman Docs account, build a small orchestration doc, and finish by pasting one line into the AI View builder.

When you finish, you have:

- the Pack source tested on your machine
- your own copy of the Pack, installed in a doc
- an orchestration doc with the tables the Pack writes to
- a spec that passed lint and is marked Ready
- a built view that you compared with computed counts

This page shows each step and what you should see. The how-to pages linked at each step carry the detail.

## Before you begin

You need:

- A Superhuman Docs account that can use the AI View builder. AI Views is a beta feature, and availability depends on your account.
- Permission to create a Pack in your workspace.
- A Docs API token for your account. You create it in your account settings. Keep it private.
- Git and a current Node.js with npm. The tests in this repository run on Node 24.

## 1. Clone the repository and run the tests

```bash
git clone https://github.com/GlobalTC/superview-public.git
cd superview-public/pack
npm install
npm test
npm run typecheck
npx coda validate src/pack.ts
```

You should see every test pass, no output from the typecheck, and `valid` from `coda validate`. These commands need no token and no network. The tests use a mocked fetcher and the sample tables in [fixtures/](../fixtures).

## 2. Look at the loop offline

The folder [examples/deals-pipeline-by-owner](../examples/deals-pipeline-by-owner) holds the real output of the Pack for the sample Deals table, one file per stage. Read them in order:

1. `03-analyze-intent.json` scores the request before drafting.
2. `05-spec-steps.json` is the three-step spec.
3. `06-lint-result.json` shows `"pass": true`.
4. `07-acceptance-checks.json` and `08-scorecard.json` hold the checks and the computed answers: 8 open deals worth $357,000.
5. `09-one-liner.txt` is the line you paste into the AI View builder.

You can produce the last file yourself:

```bash
npx coda execute src/pack.ts OneLiner "Deals — Pipeline by Owner" "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps"
```

You should see this sentence:

```text
Please follow the spec 'Deals — Pipeline by Owner' in the Spec steps table (https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps) to build the view.
```

## 3. Create and upload your own Pack

Register your token, create the Pack under the name `SuperView`, and upload it. The steps, and how to keep your token out of git, are in [Build and upload the Pack](build-the-pack.md).

When the upload finishes, your Pack appears in your workspace.

## 4. Build the orchestration doc

Create a new doc and add the tables from [Build the orchestration doc](build-the-doc.md). For this tutorial you need only four:

- `Deals`, the sample data. Paste [templates/deals-sample.csv](../templates/deals-sample.csv) and set the column types listed in that page.
- `Spec steps`, where the Pack writes the spec.
- `Spec versions`, where `PromoteSpec` writes its snapshot.
- `Run log`, for your own record of the build.

Column names must match exactly, because the Pack writes to them by name.

## 5. Install the Pack and connect your account

In the doc, open the Packs panel and add your `SuperView` Pack. Connect your account when asked, and paste your Docs API token. The Pack calls only the Docs API, and it uses your token to read the tables you point it at.

## 6. Read the schema

In a canvas cell, run the formula below with the link to your `Deals` table. Copy the link from the table's menu.

```text
SuperView::ReadSchema("<link to your Deals table>")
```

You should see an object with `tableName` set to `Deals`, eight columns, and `schemaHash` set to 16 hexadecimal characters. If your column types differ from the sample, the hash differs too. The hash is a fingerprint of column names and types, and nothing else.

## 7. Draft the spec

Run `DraftSpec` with the same link, the request, and the view name:

```text
SuperView::DraftSpec(
  "<link to your Deals table>",
  "open deals grouped by owner with amount totals, exclude closed deals, sorted by close date",
  "Pipeline by Owner"
)
```

You should see three steps. Step 1 names the table and includes the sentence `Name this view 'Pipeline by Owner'.` The last step repeats the view name, the sort, and the exclusions. The result matches [05-spec-steps.json](../examples/deals-pipeline-by-owner/05-spec-steps.json) except for `schemaHash`, which reflects your column types.

`DraftSpec` writes nothing. It only returns the steps.

## 8. Write the spec into the doc

Use `AddSpecRows` to write the steps into `Spec steps`. It lints the steps against the live `Deals` table first, then writes one row per step with `Status` set to `Draft` and the real lint result in `Lint result`.

You need a button that passes the steps to `AddSpecRows` as JSON text. [Run the workflow](workflow.md#draft-and-write-the-spec) shows how to wire one, and says which parts are untested.

You should see three new rows in `Spec steps`, each with `PASS` in `Lint result`.

## 9. Promote the spec

Run `PromoteSpec` with the spec name and the link to `Spec steps`. It checks that every step of the latest version shows `PASS`. It then writes a snapshot row to `Spec versions` and sets `Status` to `Ready` on the step rows.

You should see one new row in `Spec versions` and `Ready` in `Status`.

## 10. Build the view from one line

1. Run `SuperView::OneLiner("Deals — Pipeline by Owner", "<link to Spec steps>")` and copy the sentence.
2. Open the doc where the view should live. The spec can live in a different doc from the view.
3. Open the AI View builder, paste the sentence, choose your `Deals` table, and generate.

You should see a view with the tab name `Pipeline by Owner`, grouped by owner, with closed deals left out.

## 11. Check the result

Compare the view with the computed answers. Run `EvaluateChecks` with the steps and the table link. For the sample data you should see:

| Check | Expected value |
|---|---|
| View tab name | Pipeline by Owner |
| Open deals | 8 |
| Open amount | $357,000 |
| Weighted open amount | $206,700 |
| Open deals per owner | Ana Ruiz 3, Ben Cole 2, Cal Diaz 2, Dee Park 1 |

The count of overdue deals depends on today's date, because `Close date` values in the sample are fixed. The other numbers do not change.

Add a row to `Run log` with the number of prompts the build took, whether the tab name was right, and how many checks passed.

## Where to go next

- Learn the day-to-day loop, including drift and healing: [Run the workflow](workflow.md).
- Look up a formula: [Formula reference](formula-reference.md).
- Understand what the Pack checks and why: [Spec rules](spec-rules.md) and [Architecture](architecture.md).
- Something failed: [Troubleshooting](troubleshooting.md).

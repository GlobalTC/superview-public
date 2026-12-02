# Troubleshooting

Find your symptom, then follow the fix. Messages in quotes are the Pack's own wording.

## Setup and upload

**`coda validate` or the tests fail after `npm install`.**
Check your Node.js version. The tests in this repository run on Node 24. Delete `pack/node_modules` and run `npm install` again.

**The formula `SuperView::...` is not found in the doc.**
The Pack name in your doc differs from `SuperView`. Use the name your Pack has, or rename the Pack.

**The Pack asks for an account and rejects my token.**
Create a new Docs API token in your account settings and connect the account again. The Pack sends the token as a bearer token to `coda.io`.

**`git status` lists `.coda.json` or `.coda-pack.json`.**
Do not commit them. They hold your token and your Pack ID. Both are in `.gitignore`, so a listing means the file sits in a folder the ignore rules do not cover. Move it to `pack/` or `pack/src/`, or add its path to `.gitignore`.

## Reading a table

**"Couldn't find table ... in doc ... Copy the table's link from its menu and try again."**
The Pack could not match the name or ID to a table in that doc. Copy the table link from the table's menu and use it as the argument.

**"Table URL ... does not include a table identifier."**
You passed a doc link, not a table link. Use a link that ends in a table anchor such as `#_tugrid-...`.

**The schema has a warning about select options.**
The scan did not cover every row, so the option list may be incomplete. Lint reports an unseen option as a warning, not an error. Check the option name by hand.

**The schema shows no options for a select column.**
No row in the scan used any option, and the API gave none. Add a sample row for each option, or accept that lint cannot check option names for that column.

## Drafting and linting

**Lint says "Missing View name on spec steps."**
Pass a `viewName` to `DraftSpec`. It is required.

**Lint says "Step 1 prompt lacks mandatory naming instruction."**
Step 1 must contain `Name this view '<View name>'.` with the exact name. If you edited the prompt, restore the sentence.

**Lint says "Step N references unknown column."**
A step names a column that is not in the table. The name must match exactly, including case and spaces. After a rename, run `DiffSchemas` and `HealSpec`.

**Lint says a select value is "not in options for column".**
The prompt names an option the column does not have. Fix the spelling, or check whether the option exists.

**Lint says "Spec groups rows without specifying a sort order within groups."**
Add a sort within each group. Without it, the builder orders the rows at random.

**Lint says "Final step ... must rename the view tab".**
The last step must include `Rename the view tab to '<View name>' (do not leave the tab named 'AI view').`

**Lint says "Unsupported AI View feature or unbounded reference".**
The request asks for something the builder cannot do, such as a Gantt chart or a webhook, or it references more data than the builder can read. Narrow the request.

## Writing and promoting

**`Lint result` says `NOT RUN: ...`.**
`AddSpecRows` could not read the target table. Pass `targetTableUrl`, or make sure a table with the name in `Target table` exists in the same doc as `Spec steps`.

**`AddSpecRows` writes nothing, or a column stays empty.**
A column name in `Spec steps` differs from the one the Pack writes. Compare your columns with the list in [Doc template](doc-template.md#table-spec-steps).

**"Cannot promote ... lint has not passed on every step".**
At least one step of the latest version lacks `PASS` in `Lint result`. Fix the spec and add it again with `AddSpecRows`. The message lists the failing steps.

**"specTableUrl is required".**
Pass the link to `Spec steps` as the third argument of `PromoteSpec`.

**"Couldn't find a "Spec versions" table. ... Nothing was promoted."**
Create a table named exactly `Spec versions` in the same doc as `Spec steps`, or pass its link as `versionsTableUrl`.

**`Approved by` is blank.**
The Pack cannot see who clicked the button. Fill the column yourself, or use a `Modified by()` formula.

## Building the view

**The tab is named "AI view".**
The name did not reach the builder. Check that Step 1 and the final step both carry the naming sentence, and that you pasted the whole one-line sentence.

**The builder cannot find the spec.**
Check the link in the pasted sentence. It must open the `Spec steps` table, and you need access to the doc that holds it. Check that `Spec name` in the sentence matches the spec exactly.

**The groups come out in a different order than expected.**
Check that the spec states a sort within each group.

**The counts in the view differ from `EvaluateChecks`.**
Compare the exclusions. A common cause is a closed stage that the view includes. Check that you passed the table link, not schema JSON, to `EvaluateChecks`.

**The overdue count differs from the sample answer.**
The overdue count depends on today's date. Pass a `today` value such as `2026-11-16` to reproduce the sample.

## Drift

**A spec stopped matching its table.**
Compare the live `SchemaHash` with the hash on the spec. Then run `DiffSchemas` to see what changed, and `HealSpec` for renames.

**`HealSpec` says `healed` is false.**
The change is more than a rename, for example a removed column. Edit the request, redraft, and promote a new version.

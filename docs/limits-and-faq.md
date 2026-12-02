# Limits and FAQ

## Limits

SuperView is a working prototype. These are its known limits.

- A person still opens the AI View builder and pastes the line. No API, Pack, or integration can start the builder today.
- The Docs API does not return a column's full list of select options. The Pack takes options from the column format when the API gives them. Otherwise it scans rows in pages of 200, up to 2,000. An option that appears in no scanned row is unknown to the linter, which then reports a warning, not an error.
- Name, count, and filter checks compare against formula values. Sort order and layout are still checked by eye.
- The Pack calls only `coda.io`, and each formula call has about a one-minute limit. Very large tables are read only up to 2,000 rows.
- Lint cannot know everything the builder will do. A spec that passes lint can still produce a wrong view.
- `Approved by` stays blank, because a Pack cannot identify the user who clicked a button.
- The `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` pages are reconstructed from design notes and have not been tested end to end in a live doc.
- No tested Draft button formula is published here.
- The Pack has been tested offline against sample tables, including one that played no part in its design. It has not been measured across many real tables or makers.
- The AI View builder is a beta feature and may change. The knowledge base reflects its behavior in November 2026.

## FAQ

### Do I need a language model or an API key other than my Docs token?

No. The Pack uses fixed rules and calls only the Docs API with your token. If you use the optional Docs AI normalization column, that is a Docs feature in your doc, not a Pack call.

### Does SuperView see my data?

The Pack reads the tables you point it at, through the Docs API, using your token. It sends nothing to any other service.

### Why do I still paste a line?

Nothing outside the AI View builder can create or run an AI View. The one-line sentence is the smallest possible handoff. If Docs adds a way to trigger the builder, SuperView can call it directly.

### Can the spec and the view live in different docs?

Yes. The spec lives in the orchestration doc. The sentence you paste contains a link to it, and the builder follows that link.

### What if the builder gets it wrong?

Check the view against its acceptance checks and log the run. If a rule is missing, add it to the spec and draft a new version. The goal is one prompt per build, and the `Run log` records the real number.

### How is this different from a saved prompt?

A saved prompt is text. A spec is checked against your table's real columns, has acceptance checks computed from live data, is versioned, and is watched for schema drift.

### Which table types work?

The drafter has four layout patterns: open work by owner, pipeline by stage, overdue, and a KPI header with a grouped list. Tables that do not fit these patterns, such as non-pipeline tables, need more testing. Open an issue with an example.

### Can I change the rules?

Yes. The rules are in [pack/src/kb/](../pack/src/kb), each with tests. Change a rule, update its tests, and upload a new version.

### Is this an official Superhuman product?

No. It is one person's project. The author does not speak for Superhuman.

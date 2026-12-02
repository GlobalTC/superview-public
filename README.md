# SuperView

Build AI Views in Superhuman Docs that you can rebuild and verify.

The AI View builder can make a polished view from one sentence. SuperView keeps the definition of that view in a table, checks it against your data, and tells you when it no longer matches. It has two parts:

- **An orchestration doc.** An ordinary doc that holds your targets, requests, a versioned spec library, acceptance checks, a run log, and a drift page.
- **A companion Pack.** TypeScript source for a Superhuman Docs Pack that reads a table's schema, drafts a spec, lints it, generates acceptance checks, and writes rows into the doc.

You build the view by pasting one generated sentence into the AI View builder:

```text
Please follow the spec 'Deals — Pipeline by Owner' in the Spec steps table (<link>) to build the view.
```

The Pack uses fixed rules. It calls no outside AI service, and it talks only to the Docs API with your own token. The same request against the same table produces the same spec.

Background: [SuperView: AI views you can rebuild and verify](https://connect.superhuman.com/t/superview-ai-views-you-can-rebuild-and-verify/62213) on the Superhuman community, and [Why SuperView exists](docs/why-superview.md).

![The SuperView loop: read the table, write the request, draft, lint, promote, build, check, and watch for drift.](docs/figures/superview-loop.png)

## Status

SuperView is a working prototype. The Pack source has 90 passing offline tests. These parts are not finished:

- You still open the AI View builder and paste the line. Nothing outside the builder can start it.
- The `Targets`, `Requests`, `Spec versions`, `Drift`, and `Metrics` pages of the doc are reconstructed from design notes and have not been tested end to end in a live doc.
- No tested Draft button formula is published yet.

See [Limits and FAQ](docs/limits-and-faq.md) for the full list.

## Quickstart

You need Git and Node.js. No account or token is needed to run the tests.

```bash
git clone https://github.com/GlobalTC/superview-public.git
cd superview-public/pack
npm install
npm test
npx coda validate src/pack.ts
```

Next, read the real Pack output for the sample Deals table in [examples/deals-pipeline-by-owner](examples/deals-pipeline-by-owner). To run it in your own Superhuman Docs account, follow [Getting started](docs/getting-started.md).

## What you need to replicate it

| You need | Where it is |
|---|---|
| The Pack source and tests | [pack/](pack) |
| The steps to build and upload the Pack with your own token | [docs/build-the-pack.md](docs/build-the-pack.md) |
| Every table and column in the orchestration doc | [docs/doc-template.md](docs/doc-template.md) |
| CSV files with the column names, and a sample Deals table | [templates/](templates) |
| The order to build the doc in | [docs/build-the-doc.md](docs/build-the-doc.md) |
| The day-to-day loop, including drift and healing | [docs/workflow.md](docs/workflow.md) |
| A reference for all 14 formulas and actions | [docs/formula-reference.md](docs/formula-reference.md) |
| The rules every spec follows and what lint checks | [docs/spec-rules.md](docs/spec-rules.md) |
| Real output for each stage of the loop | [examples/](examples) |
| Fixes for common errors | [docs/troubleshooting.md](docs/troubleshooting.md) |

## The 14 building blocks

The Pack has 12 formulas and 2 actions. Actions run behind buttons.

| Group | Names |
|---|---|
| Read | `ReadSchema`, `SchemaHash` |
| Draft and check | `DraftSpec`, `DraftChecks`, `LintSpec` |
| Write | `AddSpecRows` (action), `PromoteSpec` (action) |
| Build | `OneLiner` |
| Plan | `RecommendViews`, `AnalyzeIntent`, `BuildNormalizationPrompt` |
| Drift | `DiffSchemas`, `HealSpec` |
| Verify | `EvaluateChecks` |

Parameters, results, and examples are in the [Formula reference](docs/formula-reference.md).

## Repository layout

```text
pack/          Pack source (src/), offline tests (test/), package.json
fixtures/      Sample Deals and Tasks tables used by the tests
examples/      Real Pack output for the Deals example, checked by a test
templates/     CSV column headers for the orchestration doc, and sample data
docs/          Guides, reference, and explanation
CHANGELOG.md   Release history
CONTRIBUTING.md
LICENSE        MIT
```

## Names you will meet

The Pack is built on `@superhuman/plugins-sdk`. The command-line tool is still called `coda`, and the API base URL is still `coda.io/apis/v1`. Those names stay in the code.

## About the Pack version

The source version in [pack/package.json](pack/package.json) is 0.3.0. This source has not been uploaded as a released Pack by the author, so the author's installed Pack still runs earlier code. The 0.3.0 changes are in [CHANGELOG.md](CHANGELOG.md).

## Feedback

Please open an issue if you try building SuperView. Reports are most useful for non-pipeline tables, for specs that pass lint but produce the wrong view, and for builds that need more than one prompt. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).

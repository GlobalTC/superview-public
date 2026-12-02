# Build and upload the Pack

This guide builds the companion Pack from source, uploads it to your own account, and keeps your token out of git. For a first walk-through with sample data, use [Getting started](getting-started.md).

The Pack source is in [pack/](../pack). It uses `@superhuman/plugins-sdk`. The command-line tool is still named `coda`, and the API base URL is still `https://coda.io/apis/v1`. Those names stay as they are in the code.

## Prerequisites

- Node.js and npm
- A Superhuman Docs account that can create Packs
- A Docs API token for that account

## Install and test

Run all commands from `pack/`.

```bash
npm install
npm test
npm run typecheck
npx coda validate src/pack.ts
```

`npm test` runs offline. It reads the fixtures in [fixtures/](../fixtures) and mocks the Docs API, so it needs no token.

To build the bundle locally, which is not required for upload, run:

```bash
npx coda build src/pack.ts --outputDir dist
```

`dist/` is ignored by git.

## Register your token

```bash
npx coda register
```

The command asks for your Docs API token and stores it in `.coda.json` in the current folder. Use your own token. Do not reuse someone else's.

## Create the Pack and upload it

Create the Pack once, with the name `SuperView`:

```bash
npx coda create src/pack.ts --name SuperView
```

The name matters. Formulas in your doc are written as `SuperView::DraftSpec(...)`, and the examples in these docs use that prefix. If you pick another name, use that name instead.

Upload a version:

```bash
npx coda upload src/pack.ts --notes "First upload"
```

`create` writes your Pack ID to `pack/src/.coda-pack.json`. `upload` reads it from there.

## Keep secrets out of git

The CLI writes two files you must never commit:

| File | Holds |
|---|---|
| `pack/.coda.json` | Your API token |
| `pack/src/.coda-pack.json` | Your Pack ID |

Both are in [.gitignore](../.gitignore). Before you commit, run `git status` and confirm neither file is listed.

## Install the Pack in a doc

1. Open the doc where you will run SuperView.
2. Add the `SuperView` Pack from the Packs panel.
3. Connect your account when asked. The Pack asks for a Docs API token, and it uses that token for every API call.

The Pack declares one network domain, `coda.io`, and calls no outside service. See [Architecture](architecture.md#why-the-pack-uses-no-outside-ai-service).

## Release a version for other people

A Pack you created is available to you for testing after `upload`. Other people can install only a released version. To release:

```bash
npx coda release src/pack.ts --notes "What changed"
```

The version number must be higher than any version you released before. Check Pack Studio for the current rules on sharing and permissions.

## Update the Pack after a code change

1. Change the source under `pack/src/`.
2. Run `npm test`, `npm run typecheck`, and `npx coda validate src/pack.ts`.
3. Run `npx coda upload src/pack.ts --notes "<what changed>"`.
4. Refresh the formulas in your doc if a parameter or result changed.

## Which source version is this

The version in [pack/package.json](../pack/package.json) is the source version. If you installed an earlier copy of this Pack, compare it with [CHANGELOG.md](../CHANGELOG.md) to see what changed. Version 0.3.0 changed several behaviors, for example `AddSpecRows` now writes the real lint result.

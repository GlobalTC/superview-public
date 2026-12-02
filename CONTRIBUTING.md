# Contributing

Issues and pull requests are welcome. Feedback is most useful when it covers:

- tables that are not pipelines
- specs that pass lint and still produce the wrong view
- builds that took more than one prompt
- a rule in [pack/src/kb/](pack/src/kb) that is wrong or missing

## Set up

Run these commands from `pack/`:

```bash
npm install
npm test
npm run typecheck
npx coda validate src/pack.ts
```

All four must pass before you open a pull request. No token is needed.

## Change the Pack

1. Add or change a test first. Tests use a mocked fetcher and the sample tables in `fixtures/`.
2. Make the change.
3. If the Pack's output for the Deals example changes, regenerate the example files with `UPDATE_EXAMPLES=1 npm test -- examples`, and review the diff.
4. Add an entry to [CHANGELOG.md](CHANGELOG.md).

## Keep private data out

- Never commit `.coda.json` or `.coda-pack.json`. They hold a token and a Pack ID.
- Use placeholders for document and table IDs in tests, fixtures, and docs, such as `_dYourDocId1`.
- Do not paste real data from your own docs into issues.

## Write the docs

The docs follow four modes: tutorial, how-to, reference, and explanation. Keep one mode per page. Use plain sentences, name each thing once, and give commands you ran.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).

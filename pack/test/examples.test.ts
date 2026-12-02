import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsRows from "../../fixtures/deals.rows.json";
import { draftChecksFromSchema, draftSpecFromSchema, evaluateChecksFromSchema } from "../src/draft";
import { diffSchemas, healSpecSteps } from "../src/drift";
import { analyzeIntentAgainstSchema, buildNormalizationPrompt } from "../src/intent";
import { lintSpecAgainstSchema } from "../src/lint";
import { generateOneLiner } from "../src/oneliner";
import { recommendViewsFromSchema } from "../src/recommend";
import { normalizeSchemaFromApi } from "../src/schema";

/**
 * The files under examples/deals-pipeline-by-owner/ are the real output of the Pack code
 * for the Deals fixture. This test fails when the code and the committed files disagree.
 * Regenerate them with: UPDATE_EXAMPLES=1 npm test -- examples
 */
const EXAMPLE_DIR = join(__dirname, "..", "..", "examples", "deals-pipeline-by-owner");
const TODAY = "2026-11-16";
const REQUIREMENTS =
  "open deals grouped by owner with amount totals, exclude closed deals, sorted by close date";
const VIEW_NAME = "Pipeline by Owner";
const SPEC_TABLE_URL = "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps";

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function buildSchema(columns: any[], rows: any[]) {
  return normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: columns,
    rawRows: rows,
    totalRowCount: rows.length,
  });
}

function generate(): Record<string, string> {
  const schema = buildSchema(dealsColumns.items as any[], dealsRows.items as any[]);

  const recommendations = recommendViewsFromSchema(schema);
  const analysis = analyzeIntentAgainstSchema(REQUIREMENTS, schema, VIEW_NAME);
  const normalizationPrompt = buildNormalizationPrompt(schema, REQUIREMENTS, VIEW_NAME);
  const steps = draftSpecFromSchema({ schema, requirements: REQUIREMENTS, viewName: VIEW_NAME, today: TODAY });
  const lint = lintSpecAgainstSchema(steps, schema);
  const checks = draftChecksFromSchema(steps, schema, TODAY);
  const scorecard = evaluateChecksFromSchema(steps, schema, TODAY);
  const oneLiner = generateOneLiner(steps[0].specName, SPEC_TABLE_URL);

  // Drift: someone renames the Owner column to Account Executive.
  const renamedColumns = (dealsColumns.items as any[]).map((c) =>
    c.name === "Owner" ? { ...c, name: "Account Executive" } : c,
  );
  const renamedRows = (dealsRows.items as any[]).map((r) => {
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(r.values)) {
      values[key === "Owner" ? "Account Executive" : key] = value;
    }
    return { ...r, values };
  });
  const driftedSchema = buildSchema(renamedColumns, renamedRows);
  const staleLint = lintSpecAgainstSchema(steps, driftedSchema);
  const diff = diffSchemas(schema, driftedSchema);
  const healed = healSpecSteps(steps, schema, driftedSchema);

  return {
    "request.json": json({
      tableUrl: "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
      requirements: REQUIREMENTS,
      viewName: VIEW_NAME,
      today: TODAY,
    }),
    "01-schema.json": json(schema),
    "02-recommend-views.json": json(recommendations),
    "03-analyze-intent.json": json(analysis),
    "04-normalization-prompt.txt": normalizationPrompt.endsWith("\n") ? normalizationPrompt : normalizationPrompt + "\n",
    "05-spec-steps.json": json(steps),
    "06-lint-result.json": json(lint),
    "07-acceptance-checks.json": json(checks),
    "08-scorecard.json": json(scorecard),
    "09-one-liner.txt": oneLiner + "\n",
    "10-drift-lint-before-heal.json": json(staleLint),
    "11-drift-diff.json": json(diff),
    "12-drift-healed.json": json(healed),
  };
}

describe("examples/deals-pipeline-by-owner matches the Pack output", () => {
  const files = generate();

  if (process.env.UPDATE_EXAMPLES === "1") {
    it("writes the example files", () => {
      for (const [name, content] of Object.entries(files)) {
        const path = join(EXAMPLE_DIR, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
      }
      expect(Object.keys(files).length).toBeGreaterThan(0);
    });
    return;
  }

  it("has every example file and each one equals the current output", () => {
    for (const [name, content] of Object.entries(files)) {
      const path = join(EXAMPLE_DIR, name);
      expect(existsSync(path), `${name} is missing. Run: UPDATE_EXAMPLES=1 npm test -- examples`).toBe(true);
      expect(readFileSync(path, "utf8"), `${name} is stale. Run: UPDATE_EXAMPLES=1 npm test -- examples`).toBe(content);
    }
  });

  it("reproduces the known answers in fixtures/deals.expected.json", () => {
    const scorecard = JSON.parse(files["08-scorecard.json"]);
    expect(scorecard.openRowCount).toBe(8);
    expect(scorecard.totalOpenAmount).toBe(357000);
    expect(scorecard.weightedOpenAmount).toBe(206700);
    expect(JSON.parse(files["06-lint-result.json"]).pass).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsRows from "../../fixtures/deals.rows.json";
import { draftSpecFromSchema } from "../src/draft";
import { lintSpecAgainstSchema, parseSchemaInput } from "../src/lint";
import { normalizeSchemaFromApi } from "../src/schema";

describe("lint: lintSpecAgainstSchema", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
    totalRowCount: dealsRows.items.length,
  });

  const validSteps = draftSpecFromSchema({
    schema: dealsSchema,
    requirements:
      "Open pipeline by owner with amount totals, exclude closed deals, sort by close date",
    viewName: "Pipeline by Owner",
    today: "2026-11-16",
  });

  it("passes cleanly on valid DraftSpec output (pass: true, errors: [])", () => {
    const result = lintSpecAgainstSchema(validSteps, dealsSchema);
    expect(result.pass).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("passes when steps and schema are provided as JSON strings", () => {
    const result = lintSpecAgainstSchema(
      JSON.stringify(validSteps),
      JSON.stringify(dealsSchema),
    );
    expect(result.pass).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("fails on missing view name (viewName: '')", () => {
    const badSteps = validSteps.map((s) => ({
      ...s,
      viewName: "",
    }));

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(result.errors.some((e) => e.includes("Missing View name"))).toBe(true);
  });

  it("fails when Step 1 lacks Name this view '<viewName>'.", () => {
    const badSteps = validSteps.map((s) => {
      if (s.step === 1) {
        return {
          ...s,
          prompt: s.prompt.replace("Name this view 'Pipeline by Owner'.", ""),
        };
      }
      return s;
    });

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes("Step 1 prompt lacks mandatory naming instruction: \"Name this view 'Pipeline by Owner'.\""),
      ),
    ).toBe(true);
  });

  it("fails when final step lacks the view tab rename instruction", () => {
    const lastIdx = validSteps.length - 1;
    const badSteps = validSteps.map((s, idx) => {
      if (idx === lastIdx) {
        return {
          ...s,
          prompt: s.prompt.replace(
            "Rename the view tab to 'Pipeline by Owner' (do not leave the tab named 'AI view').",
            "",
          ),
        };
      }
      return s;
    });

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes("Final step (Step 3) must rename the view tab to the exact View name"),
      ),
    ).toBe(true);
  });

  it("fails on unknown column 'Deal size'", () => {
    const badSteps = validSteps.map((s) => {
      if (s.step === 1) {
        return {
          ...s,
          columnsUsed: [...s.columnsUsed, "Deal size"],
        };
      }
      return s;
    });

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(result.errors.some((e) => e.includes('unknown column "Deal size"'))).toBe(true);
  });

  it("fails on select value 'Won' not in Stage options (which only has 'Closed Won')", () => {
    const badSteps = validSteps.map((s) => {
      if (s.step === 1) {
        return {
          ...s,
          prompt: `${s.prompt} Filter where Stage is 'Won'.`,
        };
      }
      return s;
    });

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some(
        (e) =>
          e.includes('references select value "Won" not in options for column "Stage"'),
      ),
    ).toBe(true);
  });

  it("downgrades an unseen select value to a warning when the option list is incomplete", () => {
    const partialSchema = normalizeSchemaFromApi({
      docId: "YourDocId1",
      tableId: "grid-DealsTable",
      tableName: "Deals",
      rawColumns: dealsColumns.items as any,
      rawRows: (dealsRows.items as any[]).slice(0, 5),
      totalRowCount: 500,
    });
    const stage = partialSchema.columns.find((c) => c.name === "Stage");
    expect(stage?.optionsComplete).toBe(false);
    expect(stage?.optionsSource).toBe("partial rows");
    expect(partialSchema.warnings?.some((w) => w.includes("Stage") && w.includes("5 of 500 rows"))).toBe(true);

    const steps = validSteps.map((s) =>
      s.step === 1 ? { ...s, prompt: `${s.prompt} Filter where Stage is 'On Hold'.` } : s,
    );
    const result = lintSpecAgainstSchema(steps, partialSchema);
    expect(result.errors.some((e) => e.includes("On Hold"))).toBe(false);
    expect(result.warnings.some((w) => w.includes('"On Hold"') && w.includes("incomplete"))).toBe(true);
  });

  it("fails on grouping without sort", () => {
    const badSteps = [
      {
        specName: "Group Without Sort",
        step: 1,
        viewName: "No Sort View",
        prompt:
          "Build a view of the 'Deals' table. Name this view 'No Sort View'. Show open deals grouped by Owner.",
        targetTable: "Deals",
        columnsUsed: ["Deal", "Owner"],
        acceptanceChecks: "Check",
        schemaHash: dealsSchema.schemaHash,
      },
    ];

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some((e) =>
        e.includes("Spec groups rows without specifying a sort order within groups"),
      ),
    ).toBe(true);
  });

  it("fails on unbounded table reference / prompt > 12,000 words", () => {
    // Generate a prompt exceeding 12,000 words
    const longPrompt = "word ".repeat(12050);
    const badSteps = [
      {
        specName: "Word Budget Exceeded",
        step: 1,
        viewName: "Budget Exceeded View",
        prompt: `Build a view of the 'Deals' table. Name this view 'Budget Exceeded View'. ${longPrompt}`,
        targetTable: "Deals",
        columnsUsed: ["Deal"],
        acceptanceChecks: "Check",
        schemaHash: dealsSchema.schemaHash,
      },
    ];

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some((e) => e.includes("exceeds the ~12000-word budget")),
    ).toBe(true);
  });

  it("fails on known unsupported AI View feature (e.g. gantt chart or unbounded table dump)", () => {
    const badSteps = [
      {
        specName: "Gantt Feature",
        step: 1,
        viewName: "Gantt View",
        prompt:
          "Build a view of the 'Deals' table. Name this view 'Gantt View'. Render an interactive gantt chart.",
        targetTable: "Deals",
        columnsUsed: ["Deal"],
        acceptanceChecks: "Check",
        schemaHash: dealsSchema.schemaHash,
      },
    ];

    const result = lintSpecAgainstSchema(badSteps, dealsSchema);
    expect(result.pass).toBe(false);
    expect(
      result.errors.some((e) => e.includes("Unsupported AI View feature")),
    ).toBe(true);
  });

  it("fails if steps input is empty or invalid", () => {
    const emptyResult = lintSpecAgainstSchema([], dealsSchema);
    expect(emptyResult.pass).toBe(false);
    expect(emptyResult.errors).toContain("Spec contains no steps.");

    const malformedResult = lintSpecAgainstSchema("invalid json", dealsSchema);
    expect(malformedResult.pass).toBe(false);
    expect(malformedResult.errors[0]).toContain("Failed to parse steps JSON");
  });

  it("parseSchemaInput handles NormalizedSchema object or JSON string", () => {
    expect(parseSchemaInput(dealsSchema)).toBe(dealsSchema);
    expect(parseSchemaInput(JSON.stringify(dealsSchema)).tableName).toBe("Deals");
    expect(() => parseSchemaInput(123 as any)).toThrow("Invalid schema input");
  });
});

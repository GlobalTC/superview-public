import { describe, expect, it } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsExpected from "../../fixtures/deals.expected.json";
import dealsRows from "../../fixtures/deals.rows.json";
import { draftSpecFromSchema, evaluateChecksFromSchema } from "../src/draft";
import { diffSchemas, healSpecSteps } from "../src/drift";
import { analyzeIntentAgainstSchema, buildNormalizationPrompt } from "../src/intent";
import { lintSpecAgainstSchema } from "../src/lint";
import { recommendViewsFromSchema } from "../src/recommend";
import { computeSchemaHash, NormalizedSchema, normalizeSchemaFromApi } from "../src/schema";

describe("orchestrator-intelligence: v2 capabilities", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
    totalRowCount: dealsRows.items.length,
  });

  describe("1. RecommendViews (recommendViewsFromSchema)", () => {
    const recs = recommendViewsFromSchema(dealsSchema);

    it("returns 4 ranked, schema-tailored view recommendations for Deals", () => {
      expect(recs.length).toBe(4);
      const patternIds = recs.map((r) => r.patternId);
      expect(patternIds).toContain("OpenWorkByOwner");
      expect(patternIds).toContain("PipelineByStage");
      expect(patternIds).toContain("Overdue");
      expect(patternIds).toContain("KpiHeaderGroupedList");
      expect(recs[0].confidence).toBeGreaterThanOrEqual(recs[recs.length - 1].confidence);
    });

    it("every recommendation produces a 100% lint-passing spec on 1-click draft", () => {
      for (const rec of recs) {
        const steps = draftSpecFromSchema({
          schema: dealsSchema,
          requirements: rec.sampleRequirements,
          viewName: rec.suggestedViewName,
          sort: rec.defaultSort,
          today: "2026-11-16",
        });
        const lint = lintSpecAgainstSchema(steps, dealsSchema);
        expect(lint.pass).toBe(true);
        expect(lint.errors).toEqual([]);
      }
    });
  });

  describe("2. AnalyzeIntent (analyzeIntentAgainstSchema)", () => {
    it("gives Ready status and high score for a clear, well-specified request", () => {
      const analysis = analyzeIntentAgainstSchema(
        "Open deals grouped by Owner with Amount totals, exclude closed deals, sorted by Close Date ascending",
        dealsSchema,
        "Pipeline by Owner",
      );
      expect(analysis.status).toBe("Ready");
      expect(analysis.readinessScore).toBeGreaterThanOrEqual(85);
      expect(analysis.selectedPattern).toBe("OpenWorkByOwner");
      expect(analysis.boundColumns.some((b) => b.includes("'Owner'"))).toBe(true);
      expect(analysis.inferredExclusions[0]).toContain("'Closed Won'");
      expect(analysis.feasibilityWarnings).toEqual([]);
    });

    it("flags Needs Clarification when View name is missing or unmapped column is quoted", () => {
      const analysis = analyzeIntentAgainstSchema(
        "Show deals by 'Territory Manager'",
        dealsSchema,
        "",
      );
      expect(analysis.status).toBe("Needs Clarification");
      expect(analysis.ambiguities.some((a) => a.includes("Missing explicit View name"))).toBe(true);
      expect(analysis.ambiguities.some((a) => a.includes("'Territory Manager'"))).toBe(true);
    });

    it("flags Blocked when an unsupported AI View feature is requested", () => {
      const analysis = analyzeIntentAgainstSchema(
        "Build a 3D chart and SQL join across all tables in workspace",
        dealsSchema,
        "3D Deals",
      );
      expect(analysis.status).toBe("Blocked");
      expect(analysis.feasibilityWarnings.length).toBeGreaterThan(0);
    });

    it("suggests a helper formula column when row-level weighted sorting is requested", () => {
      const analysis = analyzeIntentAgainstSchema(
        "Show open deals sorted by weighted amount per row",
        dealsSchema,
        "Weighted Deals",
      );
      expect(analysis.helperColumnSuggestions.length).toBeGreaterThan(0);
      expect(analysis.helperColumnSuggestions[0]).toContain("Weighted Amount");
    });
  });

  describe("3. Hybrid Coda AI Normalization Pipeline (BuildNormalizationPrompt -> DraftSpec)", () => {
    it("emits a schema-grounded prompt listing exact columns and select options", () => {
      const metaPrompt = buildNormalizationPrompt(
        dealsSchema,
        "Anything Ana or Ben owns that slipped past last week and isn't dead",
        "Slipped Rep Deals",
      );
      expect(metaPrompt).toContain('"Deals"');
      expect(metaPrompt).toContain('"Stage"');
      expect(metaPrompt).toContain('"Closed Won"');
      expect(metaPrompt).toContain('"Closed Lost"');
      expect(metaPrompt).toContain('"Close date"');
    });

    it("DraftSpec consumes normalized JSON intent from Coda AI and passes LintSpec", () => {
      const normalizedJson = JSON.stringify({
        patternId: "KpiHeaderGroupedList",
        viewName: "Executive Forecast",
        groupByColumn: "Owner",
        sortByColumn: "Amount",
        sortDirection: "desc",
        includeClosed: false,
        requirementsSummary:
          "Executive KPI summary with open count, Amount sum, and weighted pipeline grouped by Owner sorted by Amount descending.",
      });

      const steps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: normalizedJson,
        viewName: "",
        today: "2026-11-16",
      });

      expect(steps[0].viewName).toBe("Executive Forecast");
      expect(steps[0].patternId).toBe("KpiHeaderGroupedList");
      expect(steps[1].prompt).toContain("group by 'Amount' descending");

      const lint = lintSpecAgainstSchema(steps, dealsSchema);
      expect(lint.pass).toBe(true);
    });
  });

  describe("4. Active Drift Auto-Remediation (DiffSchemas & HealSpec)", () => {
    // Construct a drifted schema where 'Owner' -> 'Account Executive' and 'Closed Lost' -> 'Lost'
    const driftedColumns = dealsSchema.columns.map((c) => {
      if (c.name === "Owner") {
        return { ...c, name: "Account Executive" };
      }
      if (c.name === "Stage") {
        return {
          ...c,
          options: (c.options || []).map((o) => (o === "Closed Lost" ? "Lost" : o)),
        };
      }
      return c;
    });

    const driftedSchema: NormalizedSchema = {
      ...dealsSchema,
      columns: driftedColumns,
      schemaHash: computeSchemaHash(driftedColumns),
    };

    it("detects column rename and option rename in DiffSchemas", () => {
      const diff = diffSchemas(dealsSchema, driftedSchema);
      expect(diff.hashChanged).toBe(true);
      expect(diff.autoHealable).toBe(true);
      expect(diff.renamedColumns).toEqual([
        {
          columnId: "c-fixture03",
          from: "Owner",
          to: "Account Executive",
        },
      ]);
      expect(diff.optionChanges.length).toBe(1);
      expect(diff.optionChanges[0].column).toBe("Stage");
      expect(diff.optionChanges[0].renamedOptions).toEqual([
        { from: "Closed Lost", to: "Lost" },
      ]);
    });

    it("heals an existing spec across column and option drift so it passes LintSpec against the new schema", () => {
      const originalSteps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: "Open pipeline by owner with amount totals, sort by close date",
        viewName: "Pipeline by Owner",
        today: "2026-11-16",
      });

      // Verify original steps fail lint against driftedSchema before healing
      const preHealLint = lintSpecAgainstSchema(originalSteps, driftedSchema);
      expect(preHealLint.pass).toBe(false);

      // Heal spec
      const healed = healSpecSteps(originalSteps, dealsSchema, driftedSchema);
      expect(healed.healed).toBe(true);
      expect(healed.lintPass).toBe(true);
      expect(healed.lintErrors).toEqual([]);
      expect(healed.newSchemaHash).toBe(driftedSchema.schemaHash);

      // Verify healed prompts reference 'Account Executive' and 'Lost'
      expect(healed.steps[0].prompt).toContain("'Account Executive'");
      expect(healed.steps[0].prompt).toContain("'Lost'");
      expect(healed.steps[0].columnsUsed).toContain("Account Executive");
      expect(healed.steps[0].columnsUsed).not.toContain("Owner");
    });
  });

  describe("5. Closed-Loop Live QA Verification (EvaluateChecks)", () => {
    it("computes exact ground-truth scorecard matching deals.expected.json", () => {
      const steps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: "Open pipeline by owner with amount totals",
        viewName: "Pipeline by Owner",
        today: "2026-11-16",
      });

      const scorecard = evaluateChecksFromSchema(steps, dealsSchema, "2026-11-16");
      expect(scorecard.tableName).toBe("Deals");
      expect(scorecard.viewName).toBe("Pipeline by Owner");
      expect(scorecard.openRowCount).toBe(dealsExpected.openDeals);
      expect(scorecard.totalOpenAmount).toBe(dealsExpected.openAmount);
      expect(scorecard.weightedOpenAmount).toBe(dealsExpected.weightedOpen);
      expect(scorecard.overdueRowCount).toBe(dealsExpected.pastDueOpen.length);
      expect(scorecard.overdueItems).toEqual(dealsExpected.pastDueOpen);
      expect(scorecard.closedExcludedItems).toEqual(dealsExpected.closedExcluded);
      expect(scorecard.ownerBreakdownSummary).toContain("Ana Ruiz: 3 ($195,000)");
      expect(scorecard.checks.every((c) => typeof c.expectedValueText === "string")).toBe(true);
    });
  });
});

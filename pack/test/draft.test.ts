import { describe, expect, it, vi } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsRows from "../../fixtures/deals.rows.json";
import tasksColumns from "../../fixtures/tasks.columns.json";
import tasksRows from "../../fixtures/tasks.rows.json";
import {
  draftSpecFromSchema,
  executeDraftSpec,
  parseStepsInput,
} from "../src/draft";
import { normalizeSchemaFromApi } from "../src/schema";
import * as sdk from "@superhuman/plugins-sdk";

function createMockContext(fetchImpl: (req: sdk.FetchRequest) => Promise<any>) {
  const fetchMock = vi.fn(fetchImpl);
  const context = {
    fetcher: {
      fetch: fetchMock,
    },
  } as unknown as sdk.ExecutionContext;
  return { context, fetchMock };
}

describe("draft: draftSpecFromSchema & executeDraftSpec", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
    totalRowCount: dealsRows.items.length,
  });

  const validColumnNames = new Set(dealsSchema.columns.map((c) => c.name));

  describe("Open pipeline by owner with amount totals", () => {
    const requirements =
      "Open pipeline by owner with amount totals, exclude closed deals, sort by close date";
    const viewName = "Pipeline by Owner";

    const steps = draftSpecFromSchema({
      schema: dealsSchema,
      requirements,
      viewName,
      today: "2026-11-16",
    });

    it("generates steps with pattern OpenWorkByOwner", () => {
      expect(steps.length).toBeGreaterThanOrEqual(3);
      for (const step of steps) {
        expect(step.specName).toBe("Deals — Pipeline by Owner");
        expect(step.viewName).toBe("Pipeline by Owner");
        expect(step.targetTable).toBe("Deals");
        expect(step.schemaHash).toBe(dealsSchema.schemaHash);
      }
    });

    it("Step 1 prompt contains Name this view 'Pipeline by Owner'. and target table 'Deals'", () => {
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1).toBeDefined();
      expect(step1.prompt).toContain("Name this view 'Pipeline by Owner'.");
      expect(step1.prompt).toContain("'Deals'");
    });

    it("every columnsUsed across all steps is in the schema", () => {
      for (const step of steps) {
        expect(step.columnsUsed.length).toBeGreaterThan(0);
        for (const col of step.columnsUsed) {
          expect(validColumnNames.has(col)).toBe(true);
        }
      }
    });

    it("excludes 'Closed Won' and 'Closed Lost'", () => {
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("'Closed Won'");
      expect(step1.prompt).toContain("'Closed Lost'");
      expect(step1.prompt).toContain("Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.");
    });

    it("specifies sort order within groups", () => {
      const step2 = steps.find((s) => s.step === 2)!;
      expect(step2.prompt).toMatch(/sort rows within each 'Owner' group by 'Close date' ascending/i);
    });

    it("last step renames the view tab to the exact View name, restates exclusions, and checks the tab name", () => {
      const lastStep = steps[steps.length - 1];
      expect(lastStep.prompt).toContain(
        "Rename the view tab to 'Pipeline by Owner' (do not leave the tab named 'AI view').",
      );
      expect(lastStep.prompt).toContain("Name this view 'Pipeline by Owner'.");
      expect(lastStep.prompt).toContain("Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.");
      expect(lastStep.prompt).toContain("'Deals'");
      expect(lastStep.acceptanceChecks).toContain("View tab is named 'Pipeline by Owner' (not 'AI view')");
    });
  });

  describe("Overdue deals pattern", () => {
    const requirements = "Overdue deals";
    const viewName = "Overdue Deals";
    const today = "2026-11-16";

    const steps = draftSpecFromSchema({
      schema: dealsSchema,
      requirements,
      viewName,
      today,
    });

    it("selects Overdue pattern and uses Close date < '2026-11-16' in Step 1", () => {
      expect(steps[0].patternId).toBe("Overdue");
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Name this view 'Overdue Deals'.");
      expect(step1.prompt).toContain("Close date < '2026-11-16'");
      expect(step1.prompt).toContain("'Close date' is before 2026-11-16");
    });

    it("excludes closed stages in Overdue deals", () => {
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.");
      const lastStep = steps[steps.length - 1];
      expect(lastStep.prompt).toContain("Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.");
      expect(lastStep.prompt).toContain("Exclude rows where 'Close date' >= '2026-11-16'.");
    });

    it("ensures every columnsUsed is valid in schema", () => {
      for (const step of steps) {
        for (const col of step.columnsUsed) {
          expect(validColumnNames.has(col)).toBe(true);
        }
      }
    });
  });

  describe("PipelineByStage pattern", () => {
    it("generates a PipelineByStage spec when requirements specify by stage", () => {
      const steps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: "Pipeline by stage with amount totals",
        viewName: "Pipeline by Stage",
        today: "2026-11-16",
      });

      expect(steps[0].patternId).toBe("PipelineByStage");
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Name this view 'Pipeline by Stage'.");
      expect(step1.prompt).toContain("organized by 'Stage'");
      expect(step1.prompt).toContain("'Amount' totals");

      const step2 = steps.find((s) => s.step === 2)!;
      expect(step2.prompt).toContain("Group rows by 'Stage'");

      const lastStep = steps[steps.length - 1];
      expect(lastStep.prompt).toContain("Name this view 'Pipeline by Stage'.");
      expect(lastStep.prompt).toContain("Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'.");
    });
  });

  describe("KpiHeaderGroupedList pattern", () => {
    it("generates a KpiHeaderGroupedList spec when requirements mention KPI header card", () => {
      const steps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: "KPI header card with weighted pipeline totals by owner",
        viewName: "KPI Summary by Owner",
        today: "2026-11-16",
      });

      expect(steps[0].patternId).toBe("KpiHeaderGroupedList");
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Name this view 'KPI Summary by Owner'.");
      expect(step1.prompt).toContain("KPI header bar showing open row count");
      expect(step1.prompt).toContain("weighted pipeline ('Amount' * 'Probability')");

      const step2 = steps.find((s) => s.step === 2)!;
      expect(step2.prompt).toContain("Group rows by 'Owner'");
    });
  });

  describe("Tasks schema fixture", () => {
    const tasksSchema = normalizeSchemaFromApi({
      docId: "d12345",
      tableId: "grid-tasks",
      tableName: "Tasks",
      rawColumns: tasksColumns.items as any,
      rawRows: tasksRows.items as any,
      totalRowCount: tasksRows.items.length,
    });

    const taskColNames = new Set(tasksSchema.columns.map((c) => c.name));

    it("normalizes Tasks schema with display 'Task', owner 'Assignee', stage 'Status'", () => {
      expect(tasksSchema.tableName).toBe("Tasks");
      expect(tasksSchema.columns).toHaveLength(6);
      const displayCol = tasksSchema.columns.find((c) => c.display);
      expect(displayCol?.name).toBe("Task");

      const statusCol = tasksSchema.columns.find((c) => c.name === "Status");
      expect(statusCol?.type).toBe("select");
      expect(statusCol?.options).toContain("Completed");
      expect(statusCol?.options).toContain("In progress");
      expect(statusCol?.options).toContain("Blocked");
    });

    it("drafts an Open tasks by assignee spec", () => {
      const steps = draftSpecFromSchema({
        schema: tasksSchema,
        requirements: "Open work by assignee, sort by due date",
        viewName: "Team Tasks",
        today: "2026-11-16",
      });

      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Name this view 'Team Tasks'.");
      expect(step1.prompt).toContain("'Tasks'");
      expect(step1.prompt).toContain("grouped by 'Assignee'");
      // Excludes "Completed"
      expect(step1.prompt).toContain("Exclude rows where 'Status' is 'Completed'.");

      const step2 = steps.find((s) => s.step === 2)!;
      expect(step2.prompt).toContain("Group rows by 'Assignee'");

      for (const step of steps) {
        for (const col of step.columnsUsed) {
          expect(taskColNames.has(col)).toBe(true);
        }
      }
    });

    it("drafts an Overdue tasks spec", () => {
      const steps = draftSpecFromSchema({
        schema: tasksSchema,
        requirements: "Overdue tasks",
        viewName: "Overdue Tasks",
        today: "2026-11-16",
      });

      expect(steps[0].patternId).toBe("Overdue");
      const step1 = steps.find((s) => s.step === 1)!;
      expect(step1.prompt).toContain("Due date < '2026-11-16'");
      expect(step1.prompt).toContain("Exclude rows where 'Status' is 'Completed'.");
    });
  });

  describe("executeDraftSpec with mocked fetcher", () => {
    it("fetches schema and drafts steps", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) {
          return { status: 200, body: { items: dealsColumns.items, name: "Deals" }, headers: {} };
        }
        return { status: 200, body: { items: dealsRows.items, name: "Deals" }, headers: {} };
      });

      const steps = await executeDraftSpec(
        context,
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
        "Open pipeline by owner with amount totals, exclude closed deals, sort by close date",
        "Pipeline by Owner",
      );

      expect(fetchMock).toHaveBeenCalled();
      expect(steps.length).toBeGreaterThanOrEqual(3);
      expect(steps[0].viewName).toBe("Pipeline by Owner");
      expect(steps[0].prompt).toContain("Name this view 'Pipeline by Owner'.");
    });
  });

  describe("parseStepsInput helper", () => {
    it("parses array of step objects directly", () => {
      const input = [{ step: 1, viewName: "V1", prompt: "P1", specName: "S1", targetTable: "T", columnsUsed: [], acceptanceChecks: "", schemaHash: "" }];
      expect(parseStepsInput(input)).toEqual(input);
    });

    it("parses JSON string array", () => {
      const input = [{ step: 1, viewName: "V1", prompt: "P1", specName: "S1", targetTable: "T", columnsUsed: [], acceptanceChecks: "", schemaHash: "" }];
      expect(parseStepsInput(JSON.stringify(input))).toEqual(input);
    });

    it("parses JSON object with steps property", () => {
      const steps = [{ step: 1, viewName: "V1", prompt: "P1", specName: "S1", targetTable: "T", columnsUsed: [], acceptanceChecks: "", schemaHash: "" }];
      expect(parseStepsInput(JSON.stringify({ steps }))).toEqual(steps);
    });

    it("throws on invalid input", () => {
      expect(() => parseStepsInput(123 as any)).toThrow("Invalid steps input");
    });
  });
});

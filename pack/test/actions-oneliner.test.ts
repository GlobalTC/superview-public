import { describe, expect, it, vi } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsRows from "../../fixtures/deals.rows.json";
import {
  buildAddSpecRowsPayload,
  executeAddSpecRows,
  executePromoteSpec,
} from "../src/actions";
import { draftSpecFromSchema } from "../src/draft";
import { generateOneLiner } from "../src/oneliner";
import { normalizeSchemaFromApi } from "../src/schema";
import * as sdk from "@codahq/packs-sdk";

function createMockContext(fetchImpl: (req: sdk.FetchRequest) => Promise<any>) {
  const fetchMock = vi.fn(fetchImpl);
  const context = {
    fetcher: {
      fetch: fetchMock,
    },
  } as unknown as sdk.ExecutionContext;
  return { context, fetchMock };
}

describe("actions and oneliner", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
  });

  const steps = draftSpecFromSchema({
    schema: dealsSchema,
    requirements:
      "Open pipeline by owner with amount totals, exclude closed deals, sort by close date",
    viewName: "Pipeline by Owner",
    today: "2026-11-16",
  });

  const EXPECTED_14_COLUMNS = [
    "Spec name",
    "Step #",
    "View name",
    "Prompt",
    "Target table",
    "Columns used",
    "Acceptance checks",
    "Status",
    "Version",
    "Changed",
    "Change note",
    "Schema hash",
    "Lint result",
    "Draft input",
  ];

  describe("buildAddSpecRowsPayload", () => {
    it("builds the correct POST body containing all 14 column names", () => {
      const payload = buildAddSpecRowsPayload({
        steps,
        version: 1,
        changeNote: "Initial draft",
        changedDate: "2026-11-16",
        status: "Draft",
        lintResult: "PASS",
        draftInput: "Open pipeline by owner",
      });

      expect(payload.rows).toHaveLength(steps.length);

      for (let i = 0; i < payload.rows.length; i++) {
        const row = payload.rows[i];
        const step = steps[i];
        expect(row.cells).toHaveLength(14);

        const colMap = new Map<string, any>();
        for (const cell of row.cells) {
          colMap.set(cell.column, cell.value);
        }

        // Verify every one of the 14 columns exists
        for (const colName of EXPECTED_14_COLUMNS) {
          expect(colMap.has(colName)).toBe(true);
        }

        // Verify specific values
        expect(colMap.get("Spec name")).toBe(step.specName);
        expect(colMap.get("Step #")).toBe(step.step);
        expect(colMap.get("View name")).toBe(step.viewName);
        expect(colMap.get("Prompt")).toBe(step.prompt);
        expect(colMap.get("Target table")).toBe("Deals");
        expect(colMap.get("Status")).toBe("Draft");
        expect(colMap.get("Version")).toBe(1);
        expect(colMap.get("Changed")).toBe("2026-11-16");
        expect(colMap.get("Change note")).toBe("Initial draft");
        expect(colMap.get("Schema hash")).toBe(step.schemaHash);
        expect(colMap.get("Lint result")).toBe("PASS");
        expect(colMap.get("Draft input")).toBe("Open pipeline by owner");
      }
    });
  });

  describe("executeAddSpecRows with mocked fetcher", () => {
    it("posts rows to the Spec steps table with correct URL, method, and columns", async () => {
      let capturedRequest: sdk.FetchRequest | undefined;

      const { context, fetchMock } = createMockContext(async (req) => {
        capturedRequest = req;
        return {
          status: 200,
          body: { rows: [] },
          headers: {},
        };
      });

      const specTableUrl =
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps";

      const res = await executeAddSpecRows(
        context,
        specTableUrl,
        steps,
        1,
        "Initial generated spec",
        "2026-11-16",
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.addedCount).toBe(steps.length);
      expect(res.docId).toBe("YourDocId1");
      expect(res.tableId).toBe("grid-SpecSteps");
      expect(res.status).toBe("Draft");

      // Assert URL and method
      expect(capturedRequest).toBeDefined();
      expect(capturedRequest?.method).toBe("POST");
      expect(capturedRequest?.url).toBe(
        "https://coda.io/apis/v1/docs/YourDocId1/tables/grid-SpecSteps/rows",
      );

      // Assert body format and columns
      const parsedBody = JSON.parse(capturedRequest?.body as string);
      expect(parsedBody.rows).toHaveLength(steps.length);

      const firstRowCols = parsedBody.rows[0].cells.map((c: any) => c.column);
      expect(firstRowCols).toEqual(EXPECTED_14_COLUMNS);
    });

    it("throws a UserVisibleError if specTableUrl lacks a valid table ID", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));
      await expect(
        executeAddSpecRows(context, "https://coda.io/d/_dYourDocId1", steps, 1, "note"),
      ).rejects.toThrow(sdk.UserVisibleError);
    });
  });

  describe("executePromoteSpec", () => {
    it("promotes spec from Draft to Ready when lintPassed is true", async () => {
      const { context, fetchMock } = createMockContext(async () => ({
        status: 200,
        body: { rows: [] },
        headers: {},
      }));

      const res = await executePromoteSpec(
        context,
        "Deals — Pipeline by Owner",
        true,
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps",
      );

      expect(res.status).toBe("Ready");
      expect(res.promoted).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("rejects promotion with UserVisibleError when lintPassed is false", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));

      await expect(
        executePromoteSpec(context, "Deals — Pipeline by Owner", false),
      ).rejects.toThrow("Cannot promote spec \"Deals — Pipeline by Owner\" to Ready because LintSpec did not pass.");
    });
  });

  describe("OneLiner & generateOneLiner", () => {
    it("returns the exact expected string", () => {
      const specName = "Deals — Pipeline by Owner";
      const specTableUrl =
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps";

      const oneLiner = generateOneLiner(specName, specTableUrl);

      const expected =
        "Please follow the spec 'Deals — Pipeline by Owner' in the Spec steps table (https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps) to build the view.";

      expect(oneLiner).toBe(expected);
    });

    it("throws an error if specName or specTableUrl is missing", () => {
      expect(() => generateOneLiner("", "https://coda.io")).toThrow("specName is required");
      expect(() => generateOneLiner("Spec", "")).toThrow("specTableUrl is required");
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsExpected from "../../fixtures/deals.expected.json";
import dealsRows from "../../fixtures/deals.rows.json";
import {
  draftChecksFromSchema,
  executeDraftChecks,
} from "../src/draft";
import {
  evaluateSampleRows,
  parseCurrencyOrNumber,
} from "../src/kb/checks";
import { draftSpecFromSchema } from "../src/draft";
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

describe("checks: evaluateSampleRows & draftChecksFromSchema", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
    totalRowCount: dealsRows.items.length,
  });

  describe("parseCurrencyOrNumber", () => {
    it("parses numbers and formatted currency strings", () => {
      expect(parseCurrencyOrNumber(1234)).toBe(1234);
      expect(parseCurrencyOrNumber("$48,000")).toBe(48000);
      expect(parseCurrencyOrNumber("  $120,000 ")).toBe(120000);
      expect(parseCurrencyOrNumber("0.8")).toBe(0.8);
      expect(parseCurrencyOrNumber(null)).toBe(0);
      expect(parseCurrencyOrNumber(undefined)).toBe(0);
      expect(parseCurrencyOrNumber("invalid")).toBe(0);
    });
  });

  describe("evaluateSampleRows against deals.expected.json", () => {
    it("evaluates key metrics matching fixtures/deals.expected.json with today = '2026-11-16'", () => {
      const stats = evaluateSampleRows(dealsSchema, dealsSchema.sampleRows, "2026-11-16");

      // Truths from TASK-M1.md & deals.expected.json:
      // 8 open deals, $357,000 open, weighted $206,700
      expect(stats.openDeals).toBe(dealsExpected.openDeals);
      expect(stats.openDeals).toBe(8);

      expect(stats.openAmount).toBe(dealsExpected.openAmount);
      expect(stats.openAmount).toBe(357000);

      expect(stats.weightedOpen).toBe(dealsExpected.weightedOpen);
      expect(stats.weightedOpen).toBe(206700);

      // By owner: Ana Ruiz 3/$195k, Ben Cole 2/$86k, Cal Diaz 2/$67k, Dee Park 1/$9k
      expect(stats.openByOwner).toEqual(dealsExpected.openByOwner);
      expect(stats.openByOwner["Ana Ruiz"]).toEqual({ count: 3, amount: 195000 });
      expect(stats.openByOwner["Ben Cole"]).toEqual({ count: 2, amount: 86000 });
      expect(stats.openByOwner["Cal Diaz"]).toEqual({ count: 2, amount: 67000 });
      expect(stats.openByOwner["Dee Park"]).toEqual({ count: 1, amount: 9000 });

      // Past due open: Hooli enterprise, Stark data migration
      expect(stats.pastDueOpen).toEqual(dealsExpected.pastDueOpen);
      expect(stats.pastDueOpen).toEqual(["Hooli enterprise", "Stark data migration"]);

      // Closed excluded: Wayne analytics, Soylent seats, Cyberdyne support plan, Wonka pilot
      expect(stats.closedExcluded).toEqual(dealsExpected.closedExcluded);
      expect(stats.closedExcluded).toEqual([
        "Wayne analytics",
        "Soylent seats",
        "Cyberdyne support plan",
        "Wonka pilot",
      ]);

      // Blank next step open: Tyrell API tier
      expect(stats.blankNextStepOpen).toEqual(dealsExpected.blankNextStepOpen);
      expect(stats.blankNextStepOpen).toEqual(["Tyrell API tier"]);
    });
  });

  describe("draftChecksFromSchema for Pipeline by Owner", () => {
    const viewName = "Pipeline by Owner";
    const steps = draftSpecFromSchema({
      schema: dealsSchema,
      requirements:
        "Open pipeline by owner with amount totals, exclude closed deals, sort by close date",
      viewName,
      today: "2026-11-16",
    });

    const checks = draftChecksFromSchema(steps, dealsSchema, "2026-11-16");

    it("always includes a Name check for the exact view tab name with expectedValue === viewName", () => {
      const nameCheck = checks.find((c) => c.type === "Name");
      expect(nameCheck).toBeDefined();
      expect(nameCheck?.checkNo).toBe(1);
      expect(nameCheck?.expectedValue).toBe(viewName);
      expect(nameCheck?.expectedCfl).toBe(`"${viewName}"`);
      expect(nameCheck?.text).toContain(
        `View tab name is '${viewName}' (exact tab name, not 'AI view').`,
      );
    });

    it("includes Count checks matching deals.expected.json", () => {
      // Total open count check
      const totalCountCheck = checks.find(
        (c) => c.type === "Count" && c.text.includes("Total open rows"),
      );
      expect(totalCountCheck).toBeDefined();
      expect(totalCountCheck?.expectedValue).toBe(dealsExpected.openDeals);
      expect(totalCountCheck?.expectedValue).toBe(8);

      // Open amount check
      const amountCheck = checks.find(
        (c) => c.type === "Count" && c.text.includes("Total open 'Amount'"),
      );
      expect(amountCheck).toBeDefined();
      expect(amountCheck?.expectedValue).toBe(dealsExpected.openAmount);
      expect(amountCheck?.expectedValue).toBe(357000);

      // Weighted open check
      const weightedCheck = checks.find(
        (c) => c.type === "Count" && c.text.includes("Weighted open 'Amount'"),
      );
      expect(weightedCheck).toBeDefined();
      expect(weightedCheck?.expectedValue).toBe(dealsExpected.weightedOpen);
      expect(weightedCheck?.expectedValue).toBe(206700);

      // Open by owner check
      const ownerCheck = checks.find(
        (c) => c.type === "Count" && c.text.includes("grouped by 'Owner'"),
      );
      expect(ownerCheck).toBeDefined();
      expect(ownerCheck?.expectedValue).toEqual(dealsExpected.openByOwner);
    });

    it("includes Filter check asserting closed deals are excluded", () => {
      const filterCheck = checks.find((c) => c.type === "Filter");
      expect(filterCheck).toBeDefined();
      expect(filterCheck?.expectedValue).toEqual(dealsExpected.closedExcluded);
      expect(filterCheck?.text).toContain("Closed Won, Closed Lost");
    });

    it("includes Sort and Layout checks", () => {
      const sortCheck = checks.find((c) => c.type === "Sort");
      expect(sortCheck).toBeDefined();
      // Sort is computed by the Pack from the rows: expected open-row order within each Owner group.
      expect(sortCheck?.evaluatedBy).toBe("Pack");
      expect(sortCheck?.text).toContain("'Close date' ascending");
      expect(sortCheck?.expectedValue).toEqual({
        "Ana Ruiz": ["Hooli enterprise", "Acme platform renewal", "Tyrell API tier"],
        "Ben Cole": ["Stark data migration", "Globex pilot"],
        "Cal Diaz": ["Oscorp renewal", "Initech expansion"],
        "Dee Park": ["Umbrella security add-on"],
      });
      expect(sortCheck?.expectedValueText).toContain("Ana Ruiz: Hooli enterprise, Acme platform renewal, Tyrell API tier");

      // Layout uses only standard Docs functions (Filter, Unique, Count) and matches the computed group count.
      const layoutCheck = checks.find((c) => c.type === "Layout");
      expect(layoutCheck).toBeDefined();
      expect(layoutCheck?.evaluatedBy).toBe("Docs formula");
      expect(layoutCheck?.expectedCfl).toBe(
        '[Deals].Filter(CurrentValue.[Stage] != "Closed Won" AND CurrentValue.[Stage] != "Closed Lost").[Owner].Unique().Count()',
      );
      expect(layoutCheck?.expectedValue).toBe(4);
      expect(checks.some((c) => /GroupBy\(|Sort\(\[/.test(c.expectedCfl))).toBe(false);
    });
  });

  describe("draftChecksFromSchema for Overdue deals", () => {
    const viewName = "Overdue Deals";
    const steps = draftSpecFromSchema({
      schema: dealsSchema,
      requirements: "Overdue deals",
      viewName,
      today: "2026-11-16",
    });

    const checks = draftChecksFromSchema(steps, dealsSchema, "2026-11-16");

    it("includes Name check and Overdue Count check matching pastDueOpen", () => {
      const nameCheck = checks.find((c) => c.type === "Name");
      expect(nameCheck).toBeDefined();
      expect(nameCheck?.expectedValue).toBe("Overdue Deals");

      const overdueCountCheck = checks.find(
        (c) => c.type === "Count" && c.text.includes("Overdue open"),
      );
      expect(overdueCountCheck).toBeDefined();
      expect(overdueCountCheck?.expectedValue).toBe(dealsExpected.pastDueOpen.length);
      expect(overdueCountCheck?.expectedValue).toBe(2);

      const filterCheck = checks.find((c) => c.type === "Filter");
      expect(filterCheck).toBeDefined();
      expect(filterCheck?.expectedValue).toEqual(dealsExpected.pastDueOpen);
    });
  });

  describe("executeDraftChecks with mocked fetcher", () => {
    it("fetches schema and generates acceptance checks from steps JSON", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) {
          return { status: 200, body: { items: dealsColumns.items, name: "Deals" }, headers: {} };
        }
        return { status: 200, body: { items: dealsRows.items, name: "Deals" }, headers: {} };
      });

      const steps = draftSpecFromSchema({
        schema: dealsSchema,
        requirements: "Open pipeline by owner",
        viewName: "Pipeline by Owner",
        today: "2026-11-16",
      });

      const checks = await executeDraftChecks(
        context,
        JSON.stringify(steps),
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
      );

      expect(fetchMock).toHaveBeenCalled();
      expect(checks.length).toBeGreaterThan(0);
      expect(checks[0].type).toBe("Name");
      expect(checks[0].expectedValue).toBe("Pipeline by Owner");
    });
  });

  describe("today defaults to the current date", () => {
    it("uses the real current date when no today override is given", async () => {
      const { todayIso } = await import("../src/dates");
      const steps = draftSpecFromSchema({ schema: dealsSchema, requirements: "Overdue deals", viewName: "Overdue Deals" });
      const checks = draftChecksFromSchema(steps, dealsSchema);
      const count = checks.find((c) => c.type === "Count");
      expect(count?.expectedCfl).toContain(`ToDate("${todayIso()}")`);
      expect(JSON.stringify(steps)).not.toContain("2026-11-16");
    });
  });
});

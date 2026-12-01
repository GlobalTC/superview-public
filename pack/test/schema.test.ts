import { describe, expect, it, vi } from "vitest";
import dealsColumns from "../../fixtures/deals.columns.json";
import dealsExpected from "../../fixtures/deals.expected.json";
import dealsRows from "../../fixtures/deals.rows.json";
import dealsSelectOptions from "../../fixtures/deals.select-options.json";
import {
  computeSchemaHash,
  normalizeSchemaFromApi,
  readSchemaFromCoda,
  readSchemaHashFromCoda,
} from "../src/schema";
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

describe("schema: normalizeSchemaFromApi & computeSchemaHash", () => {
  it("normalizes the Deals fixture with 8 columns, display='Deal', Owner & Stage options derived, sampleRowCount=12", () => {
    const schema = normalizeSchemaFromApi({
      docId: "YourDocId1",
      tableId: "grid-DealsTable",
      tableName: "Deals",
      rawColumns: dealsColumns.items as any,
      rawRows: dealsRows.items as any,
    });

    expect(schema.docId).toBe("YourDocId1");
    expect(schema.tableId).toBe("grid-DealsTable");
    expect(schema.tableName).toBe("Deals");
    expect(schema.sampleRowCount).toBe(12);
    expect(schema.columns).toHaveLength(8);

    // Display column check
    const displayCol = schema.columns.find((c) => c.display);
    expect(displayCol).toBeDefined();
    expect(displayCol?.name).toBe("Deal");
    expect(displayCol?.type).toBe("text");

    // Owner select options check
    const ownerCol = schema.columns.find((c) => c.name === "Owner");
    expect(ownerCol).toBeDefined();
    expect(ownerCol?.type).toBe("select");
    expect(ownerCol?.options).toBeDefined();
    // Verify Owner select options match deals.select-options.json
    expect(new Set(ownerCol?.options)).toEqual(new Set(dealsSelectOptions.Owner));
    expect(ownerCol?.options).toHaveLength(dealsSelectOptions.Owner.length);

    // Stage select options check
    const stageCol = schema.columns.find((c) => c.name === "Stage");
    expect(stageCol).toBeDefined();
    expect(stageCol?.type).toBe("select");
    expect(stageCol?.options).toBeDefined();
    // Verify Stage select options match deals.select-options.json
    expect(new Set(stageCol?.options)).toEqual(new Set(dealsSelectOptions.Stage));
    expect(stageCol?.options).toHaveLength(dealsSelectOptions.Stage.length);

    // Schema hash should be computed and non-empty string
    expect(schema.schemaHash).toBeDefined();
    expect(typeof schema.schemaHash).toBe("string");
    expect(schema.schemaHash.length).toBe(16);
  });

  describe("computeSchemaHash", () => {
    it("is stable across column order", () => {
      const colsA = [
        { name: "Deal", type: "text" },
        { name: "Owner", type: "select" },
        { name: "Amount", type: "currency" },
        { name: "Stage", type: "select" },
      ];

      const colsB = [
        { name: "Stage", type: "select" },
        { name: "Deal", type: "text" },
        { name: "Amount", type: "currency" },
        { name: "Owner", type: "select" },
      ];

      const colsReversed = [...colsA].reverse();

      const hashA = computeSchemaHash(colsA);
      const hashB = computeSchemaHash(colsB);
      const hashRev = computeSchemaHash(colsReversed);

      expect(hashA).toBe(hashB);
      expect(hashA).toBe(hashRev);
    });

    it("changes when a column is renamed", () => {
      const originalCols = [
        { name: "Deal", type: "text" },
        { name: "Owner", type: "select" },
        { name: "Amount", type: "currency" },
      ];

      const renamedCols = [
        { name: "Deal Name", type: "text" },
        { name: "Owner", type: "select" },
        { name: "Amount", type: "currency" },
      ];

      const originalHash = computeSchemaHash(originalCols);
      const renamedHash = computeSchemaHash(renamedCols);

      expect(renamedHash).not.toBe(originalHash);
    });

    it("changes when a column's type changes", () => {
      const originalCols = [
        { name: "Deal", type: "text" },
        { name: "Amount", type: "currency" },
      ];

      const retypedCols = [
        { name: "Deal", type: "text" },
        { name: "Amount", type: "number" },
      ];

      const originalHash = computeSchemaHash(originalCols);
      const retypedHash = computeSchemaHash(retypedCols);

      expect(retypedHash).not.toBe(originalHash);
    });
  });

  describe("readSchemaFromCoda & readSchemaHashFromCoda with mocked fetcher", () => {
    it("fetches columns and rows with <= 2 fetches to Coda API v1", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) {
          return {
            status: 200,
            body: {
              items: dealsColumns.items,
              name: "Deals",
            },
            headers: {},
          };
        }
        if (req.url.includes("/rows")) {
          return {
            status: 200,
            body: {
              items: dealsRows.items,
              name: "Deals",
            },
            headers: {},
          };
        }
        throw new Error(`Unexpected URL: ${req.url}`);
      });

      const tableUrl = "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable";
      const schema = await readSchemaFromCoda(context, tableUrl);

      // Must be <= 2 fetches
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2);
      expect(fetchMock.mock.calls.length).toBe(2);

      // Verify request URLs
      const urls = fetchMock.mock.calls.map((c) => c[0].url);
      expect(urls[0]).toBe("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-DealsTable/columns");
      expect(urls[1]).toContain("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-DealsTable/rows");
      expect(urls[1]).toContain("useColumnNames=true");
      expect(urls[1]).toContain("valueFormat=simple");
      expect(urls[1]).toContain("limit=20");

      // Verify returned schema
      expect(schema.docId).toBe("YourDocId1");
      expect(schema.tableId).toBe("grid-DealsTable");
      expect(schema.tableName).toBe("Deals");
      expect(schema.sampleRowCount).toBe(12);
      expect(schema.columns).toHaveLength(8);
      expect(schema.schemaHash).toBeDefined();
    });

    it("readSchemaHashFromCoda returns the schema hash directly", async () => {
      const { context } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) {
          return {
            status: 200,
            body: { items: dealsColumns.items, name: "Deals" },
            headers: {},
          };
        }
        return {
          status: 200,
          body: { items: dealsRows.items, name: "Deals" },
          headers: {},
        };
      });

      const hash = await readSchemaHashFromCoda(
        context,
        "https://coda.io/d/_dYourDocId1/Sales-Deals_su123#_tugrid-DealsTable",
      );
      expect(typeof hash).toBe("string");
      expect(hash.length).toBe(16);
    });

    it("throws a UserVisibleError if table URL does not contain a table ID", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));
      await expect(
        readSchemaFromCoda(context, "https://coda.io/d/_dYourDocId1"),
      ).rejects.toThrow(sdk.UserVisibleError);
    });
  });
});

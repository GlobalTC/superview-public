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
    it("reads table metadata, columns and all rows, using the API's table name and row count", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) {
          return { status: 200, body: { items: dealsColumns.items }, headers: {} };
        }
        if (req.url.includes("/rows")) {
          return { status: 200, body: { items: dealsRows.items }, headers: {} };
        }
        if (req.url.endsWith("/tables/grid-DealsTable")) {
          return { status: 200, body: { name: "Deals", rowCount: 12 }, headers: {} };
        }
        throw new Error(`Unexpected URL: ${req.url}`);
      });

      const tableUrl = "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable";
      const schema = await readSchemaFromCoda(context, tableUrl);

      const urls = fetchMock.mock.calls.map((c) => c[0].url);
      expect(urls).toHaveLength(3);
      expect(urls[0]).toBe("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-DealsTable");
      expect(urls[1]).toContain("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-DealsTable/columns");
      expect(urls[2]).toContain("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-DealsTable/rows");
      expect(urls[2]).toContain("useColumnNames=true");
      expect(urls[2]).toContain("valueFormat=simple");
      expect(urls[2]).toContain("limit=200");

      expect(schema.docId).toBe("YourDocId1");
      expect(schema.tableId).toBe("grid-DealsTable");
      expect(schema.tableName).toBe("Deals");
      expect(schema.sampleRowCount).toBe(12);
      expect(schema.rowsScanned).toBe(12);
      expect(schema.totalRowCount).toBe(12);
      expect(schema.columns).toHaveLength(8);
      expect(schema.columns.find((c) => c.name === "Stage")?.optionsComplete).toBe(true);
      expect(schema.columns.find((c) => c.name === "Stage")?.optionsSource).toBe("all rows");
      expect(schema.warnings).toEqual([]);
      expect(schema.schemaHash).toBeDefined();
    });

    it("pages through rows beyond the first page so late select options are found", async () => {
      const first = (dealsRows.items as any[]).slice(0, 6);
      const second = (dealsRows.items as any[]).slice(6);
      const { context, fetchMock } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) return { status: 200, body: { items: dealsColumns.items }, headers: {} };
        if (req.url.includes("/rows")) {
          return req.url.includes("pageToken=p2")
            ? { status: 200, body: { items: second }, headers: {} }
            : { status: 200, body: { items: first, nextPageToken: "p2" }, headers: {} };
        }
        return { status: 200, body: { name: "Deals", rowCount: 12 }, headers: {} };
      });
      const schema = await readSchemaFromCoda(context, "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable");
      expect(fetchMock.mock.calls.filter((c) => c[0].url.includes("/rows"))).toHaveLength(2);
      expect(schema.rowsScanned).toBe(12);
      const stage = schema.columns.find((c) => c.name === "Stage");
      expect(new Set(stage?.options)).toEqual(new Set(dealsSelectOptions.Stage));
      expect(stage?.optionsComplete).toBe(true);
    });

    it("warns instead of pretending when the table has more rows than were read", async () => {
      const { context } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) return { status: 200, body: { items: dealsColumns.items }, headers: {} };
        if (req.url.includes("/rows")) return { status: 200, body: { items: dealsRows.items }, headers: {} };
        return { status: 200, body: { name: "Deals", rowCount: 5000 }, headers: {} };
      });
      const schema = await readSchemaFromCoda(context, "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable");
      const stage = schema.columns.find((c) => c.name === "Stage");
      expect(stage?.optionsComplete).toBe(false);
      expect(stage?.optionsSource).toBe("partial rows");
      expect(schema.warnings?.some((w) => w.includes("12 of 5000 rows"))).toBe(true);
    });

    it("uses the API table name, never a hard-coded name for a known table id", async () => {
      const { context } = createMockContext(async (req) => {
        if (req.url.includes("/columns")) return { status: 200, body: { items: dealsColumns.items }, headers: {} };
        if (req.url.includes("/rows")) return { status: 200, body: { items: [] }, headers: {} };
        return { status: 200, body: {}, headers: {} };
      });
      const schema = await readSchemaFromCoda(context, "YourDocId1/grid-DealsTable");
      expect(schema.tableName).toBe("grid-DealsTable");
      const normalized = normalizeSchemaFromApi({ docId: "d", tableId: "grid-DealsTable", rawColumns: [] });
      expect(normalized.tableName).toBe("grid-DealsTable");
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

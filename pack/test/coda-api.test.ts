import { describe, expect, it, vi } from "vitest";
import {
  CODA_API_BASE,
  codaGet,
  codaPost,
  parseCodaTableUrl,
} from "../src/coda-api";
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

describe("coda-api", () => {
  describe("parseCodaTableUrl", () => {
    it("parses https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable", () => {
      const parsed = parseCodaTableUrl(
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
      );
      expect(parsed.docId).toBe("YourDocId1");
      expect(parsed.tableId).toBe("grid-DealsTable");
      expect(parsed.rawUrl).toBe(
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
      );
    });

    it("parses https://coda.io/d/_dYourDocId1/Sales-Deals_su123#_tugrid-DealsTable", () => {
      const parsed = parseCodaTableUrl(
        "https://coda.io/d/_dYourDocId1/Sales-Deals_su123#_tugrid-DealsTable",
      );
      expect(parsed.docId).toBe("YourDocId1");
      expect(parsed.tableId).toBe("grid-DealsTable");
    });

    it("parses table IDs grid-DealsTable and grid-SpecSteps from various URL formats", () => {
      // 1. Target Deals table: grid-DealsTable
      const dealsUrl =
        "https://docs.superhuman.com/d/SuperView-Test_dYourDocId1/Deals_su123#Deals_tugrid-DealsTable";
      const parsedDeals = parseCodaTableUrl(dealsUrl);
      expect(parsedDeals.docId).toBe("YourDocId1");
      expect(parsedDeals.tableId).toBe("grid-DealsTable");
      expect(parsedDeals.tableNameHint).toBe("Deals");

      // 2. Spec steps table: grid-SpecSteps
      const specUrl =
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps";
      const parsedSpec = parseCodaTableUrl(specUrl);
      expect(parsedSpec.docId).toBe("YourDocId1");
      expect(parsedSpec.tableId).toBe("grid-SpecSteps");

      // 3. Shorthand syntax docId/tableId
      const shorthand1 = parseCodaTableUrl("YourDocId1/grid-DealsTable");
      expect(shorthand1.docId).toBe("YourDocId1");
      expect(shorthand1.tableId).toBe("grid-DealsTable");

      const shorthand2 = parseCodaTableUrl("YourDocId1:grid-SpecSteps");
      expect(shorthand2.docId).toBe("YourDocId1");
      expect(shorthand2.tableId).toBe("grid-SpecSteps");
    });

    it("parses API-style paths /docs/<docId>/tables/<tableId>", () => {
      const parsed = parseCodaTableUrl("/docs/YourDocId1/tables/grid-DealsTable");
      expect(parsed.docId).toBe("YourDocId1");
      expect(parsed.tableId).toBe("grid-DealsTable");
    });

    it("throws when given empty or invalid input", () => {
      expect(() => parseCodaTableUrl("")).toThrow("Table URL or identifier is required.");
      expect(() => parseCodaTableUrl("   ")).toThrow("Table URL or identifier is required.");
      expect(() => parseCodaTableUrl("https://example.com/invalid")).toThrow(
        "Could not extract Coda docId from URL",
      );
    });
  });

  describe("codaGet & codaPost fetch helpers", () => {
    it("codaGet performs a GET request with query params to CODA_API_BASE", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        return {
          status: 200,
          body: { success: true },
          headers: {},
        };
      });

      const res = await codaGet(context, "/docs/YourDocId1/tables", { limit: 10 });
      expect(res).toEqual({ success: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const call = fetchMock.mock.calls[0][0];
      expect(call.method).toBe("GET");
      expect(call.url).toBe(`${CODA_API_BASE}/docs/YourDocId1/tables?limit=10`);
      expect(call.headers?.["Content-Type"]).toBe("application/json");
    });

    it("codaPost performs a POST request with JSON stringified body to CODA_API_BASE", async () => {
      const { context, fetchMock } = createMockContext(async (req) => {
        return {
          status: 200,
          body: { rows: [] },
          headers: {},
        };
      });

      const bodyData = { rows: [{ cells: [{ column: "Deal", value: "Test" }] }] };
      const res = await codaPost(context, "/docs/YourDocId1/tables/grid-123/rows", bodyData);
      expect(res).toEqual({ rows: [] });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const call = fetchMock.mock.calls[0][0];
      expect(call.method).toBe("POST");
      expect(call.url).toBe(`${CODA_API_BASE}/docs/YourDocId1/tables/grid-123/rows`);
      expect(call.headers?.["Content-Type"]).toBe("application/json");
      expect(JSON.parse(call.body as string)).toEqual(bodyData);
    });
  });
});

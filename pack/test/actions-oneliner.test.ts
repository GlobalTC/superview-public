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
import { todayIso } from "../src/dates";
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

describe("actions and oneliner", () => {
  const dealsSchema = normalizeSchemaFromApi({
    docId: "YourDocId1",
    tableId: "grid-DealsTable",
    tableName: "Deals",
    rawColumns: dealsColumns.items as any,
    rawRows: dealsRows.items as any,
    totalRowCount: dealsRows.items.length,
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

  describe("buildAddSpecRowsPayload safeguards", () => {
    it("refuses to build rows without a real lint result (no default PASS)", () => {
      expect(() =>
        buildAddSpecRowsPayload({ steps, version: 1, changeNote: "x" } as any),
      ).toThrow(/lintResult is required/);
    });

    it("defaults Changed to the current date, not a pinned day", () => {
      const payload = buildAddSpecRowsPayload({ steps, version: 1, changeNote: "x", lintResult: "PASS" });
      const changed = payload.rows[0].cells.find((c) => c.column === "Changed")?.value;
      expect(changed).toBe(todayIso());
    });
  });

  // Routes Docs API calls for a doc that has Deals, Spec steps and Spec versions tables.
  function docRouter(opts: {
    specRows?: any[];
    tables?: { id: string; name: string }[];
    posts?: sdk.FetchRequest[];
    puts?: sdk.FetchRequest[];
  }) {
    const tables = opts.tables ?? [
      { id: "grid-DealsTable", name: "Deals" },
      { id: "grid-SpecSteps", name: "Spec steps" },
      { id: "grid-SpecVersions", name: "Spec versions" },
    ];
    return async (req: sdk.FetchRequest) => {
      const url = req.url;
      if (req.method === "POST") {
        opts.posts?.push(req);
        return { status: 202, body: {}, headers: {} };
      }
      if (req.method === "PUT") {
        opts.puts?.push(req);
        return { status: 202, body: {}, headers: {} };
      }
      if (/\/docs\/YourDocId1\/tables\?/.test(url)) return { status: 200, body: { items: tables }, headers: {} };
      if (url.endsWith("/tables/grid-DealsTable")) return { status: 200, body: { name: "Deals", rowCount: 12 }, headers: {} };
      if (url.includes("/tables/grid-DealsTable/columns")) return { status: 200, body: { items: dealsColumns.items }, headers: {} };
      if (url.includes("/tables/grid-DealsTable/rows")) return { status: 200, body: { items: dealsRows.items }, headers: {} };
      if (url.includes("/tables/grid-SpecSteps/rows")) return { status: 200, body: { items: opts.specRows ?? [] }, headers: {} };
      throw new Error(`Unexpected ${req.method} ${url}`);
    };
  }

  const specTableUrl = "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-SpecSteps";

  describe("executeAddSpecRows runs LintSpec and writes the real result", () => {
    it("lints against the target table URL and writes PASS only because lint passed", async () => {
      const posts: sdk.FetchRequest[] = [];
      const { context } = createMockContext(docRouter({ posts }));
      const res = await executeAddSpecRows(
        context,
        specTableUrl,
        steps,
        1,
        "Initial generated spec",
        "https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable",
        "2026-11-16",
      );
      expect(res.lintPass).toBe(true);
      expect(res.lintResult).toBe("PASS");
      expect(res.addedCount).toBe(steps.length);
      expect(res.tableId).toBe("grid-SpecSteps");
      expect(posts).toHaveLength(1);
      expect(posts[0].url).toBe("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-SpecSteps/rows");
      const body = JSON.parse(posts[0].body as string);
      expect(body.rows[0].cells.map((c: any) => c.column)).toEqual(EXPECTED_14_COLUMNS);
      expect(body.rows[0].cells.find((c: any) => c.column === "Lint result").value).toBe("PASS");
      expect(body.rows[0].cells.find((c: any) => c.column === "Changed").value).toBe("2026-11-16");
    });

    it("finds the target table by the steps' Target table name when no URL is given", async () => {
      const posts: sdk.FetchRequest[] = [];
      const { context, fetchMock } = createMockContext(docRouter({ posts }));
      const res = await executeAddSpecRows(context, specTableUrl, steps, 1, "note");
      expect(res.lintResult).toBe("PASS");
      expect(fetchMock.mock.calls.some((c) => c[0].url.includes("/tables/grid-DealsTable/columns"))).toBe(true);
    });

    it("writes FAIL with the lint errors when the spec does not lint", async () => {
      const posts: sdk.FetchRequest[] = [];
      const { context } = createMockContext(docRouter({ posts }));
      const bad = steps.map((st) => (st.step === 1 ? { ...st, columnsUsed: [...st.columnsUsed, "Region"] } : st));
      const res = await executeAddSpecRows(context, specTableUrl, bad, 2, "bad");
      expect(res.lintPass).toBe(false);
      expect(res.lintResult).toMatch(/^FAIL: .*unknown column "Region"/);
      const body = JSON.parse(posts[0].body as string);
      expect(body.rows[0].cells.find((c: any) => c.column === "Lint result").value).toMatch(/^FAIL/);
    });

    it("writes NOT RUN (never PASS) when the target table cannot be read", async () => {
      const posts: sdk.FetchRequest[] = [];
      const { context } = createMockContext(
        docRouter({ posts, tables: [{ id: "grid-SpecSteps", name: "Spec steps" }] }),
      );
      const res = await executeAddSpecRows(context, specTableUrl, steps, 1, "note");
      expect(res.lintPass).toBe(false);
      expect(res.lintResult).toMatch(/^NOT RUN/);
      expect(posts).toHaveLength(1);
    });

    it("throws a UserVisibleError if specTableUrl lacks a valid table ID", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));
      await expect(
        executeAddSpecRows(context, "https://coda.io/d/_dYourDocId1", steps, 1, "note"),
      ).rejects.toThrow(sdk.UserVisibleError);
    });
  });

  describe("executePromoteSpec", () => {
    const name = "Deals — Pipeline by Owner";
    const row = (id: string, version: number, step: number, prompt: string, lint: string) => ({
      id,
      values: { "Spec name": name, "Step #": step, Version: version, Prompt: prompt, "Columns used": "Deal, Owner", "Lint result": lint, Status: "Draft" },
    });
    const v1 = [row("i-1", 1, 1, "Old step one", "PASS"), row("i-2", 1, 2, "Step two", "PASS")];
    const v2 = [row("i-3", 2, 1, "New step one", "PASS"), row("i-4", 2, 2, "Step two", "PASS with 1 warning(s): w")];

    it("writes a Spec versions snapshot and sets Ready on the latest version's step rows", async () => {
      const posts: sdk.FetchRequest[] = [];
      const puts: sdk.FetchRequest[] = [];
      const { context } = createMockContext(docRouter({ specRows: [...v1, ...v2], posts, puts }));

      const res = await executePromoteSpec(context, name, undefined, specTableUrl);

      expect(res).toMatchObject({ status: "Ready", promoted: true, version: 2, updatedRows: 2, snapshotWritten: true });
      expect(posts).toHaveLength(1);
      expect(posts[0].url).toBe("https://coda.io/apis/v1/docs/YourDocId1/tables/grid-SpecVersions/rows");
      const cells = JSON.parse(posts[0].body as string).rows[0].cells;
      const get = (c: string) => cells.find((x: any) => x.column === c)?.value;
      expect(get("Spec name")).toBe(name);
      expect(get("Version")).toBe(2);
      expect(get("Snapshot")).toBe("Step 1: New step one [columns: Deal, Owner]\nStep 2: Step two [columns: Deal, Owner]");
      expect(get("Diff vs previous")).toBe("Changed step 1.");
      expect(get("Date")).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      expect(puts.map((p) => p.url)).toEqual([
        "https://coda.io/apis/v1/docs/YourDocId1/tables/grid-SpecSteps/rows/i-3",
        "https://coda.io/apis/v1/docs/YourDocId1/tables/grid-SpecSteps/rows/i-4",
      ]);
      for (const p of puts) {
        expect(JSON.parse(p.body as string)).toEqual({ row: { cells: [{ column: "Status", value: "Ready" }] } });
      }
    });

    it("refuses when any step's Lint result is not PASS, even if lintPassed is true", async () => {
      const posts: sdk.FetchRequest[] = [];
      const puts: sdk.FetchRequest[] = [];
      const failing = [row("i-5", 3, 1, "x", "PASS"), row("i-6", 3, 2, "y", "NOT RUN: no table")];
      const { context } = createMockContext(docRouter({ specRows: failing, posts, puts }));
      await expect(executePromoteSpec(context, name, true, specTableUrl)).rejects.toThrow(/lint has not passed on every step/);
      expect(posts).toHaveLength(0);
      expect(puts).toHaveLength(0);
    });

    it("refuses before writing anything when there is no Spec versions table", async () => {
      const posts: sdk.FetchRequest[] = [];
      const puts: sdk.FetchRequest[] = [];
      const { context } = createMockContext(
        docRouter({ specRows: v2, posts, puts, tables: [{ id: "grid-SpecSteps", name: "Spec steps" }] }),
      );
      await expect(executePromoteSpec(context, name, undefined, specTableUrl)).rejects.toThrow(/Spec versions/);
      expect(posts).toHaveLength(0);
      expect(puts).toHaveLength(0);
    });

    it("requires the Spec steps table URL", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));
      await expect(executePromoteSpec(context, name, true)).rejects.toThrow(/specTableUrl is required/);
    });

    it("rejects promotion with UserVisibleError when lintPassed is false", async () => {
      const { context } = createMockContext(async () => ({ status: 200, body: {}, headers: {} }));
      await expect(executePromoteSpec(context, name, false)).rejects.toThrow(
        'Cannot promote spec "Deals — Pipeline by Owner" to Ready because LintSpec did not pass.',
      );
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

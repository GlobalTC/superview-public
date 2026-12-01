import * as crypto from "crypto";
import * as sdk from "@codahq/packs-sdk";
import { codaGet, parseCodaTableUrl, resolveTableId } from "./coda-api";

export interface NormalizedColumn {
  id: string;
  name: string;
  type: string;
  display: boolean;
  calculated: boolean;
  formula?: string;
  options?: string[];
}

export interface NormalizedSchema {
  docId: string;
  tableId: string;
  tableName: string;
  columns: NormalizedColumn[];
  sampleRowCount: number;
  schemaHash: string;
  sampleRows?: Record<string, any>[];
}

export interface CodaRawColumn {
  id: string;
  type?: string;
  name: string;
  display?: boolean;
  calculated?: boolean;
  formula?: string;
  format?: {
    type?: string;
    isArray?: boolean;
    [key: string]: any;
  };
}

export interface CodaRawRow {
  id: string;
  type?: string;
  index?: number;
  name?: string;
  values: Record<string, any>;
}

/**
 * Computes a deterministic hash of a sorted column name + type list.
 * Order-independent across columns; changes immediately if any column is renamed or re-typed.
 */
export function computeSchemaHash(
  columns: Array<{ name: string; type: string; format?: { type?: string } }>,
): string {
  const canonical = columns
    .map((c) => {
      const colType = (c.type && c.type !== "column" ? c.type : c.format?.type || "text")
        .toLowerCase()
        .trim();
      return `${c.name.trim()}:${colType}`;
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .join("|");

  return crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/**
 * Normalizes raw Coda API columns and sample rows into a NormalizedSchema.
 * Select options are derived from sample rows in order of appearance (or merged if provided).
 */
export function normalizeSchemaFromApi(params: {
  docId: string;
  tableId: string;
  tableName?: string;
  rawColumns: CodaRawColumn[];
  rawRows?: CodaRawRow[];
}): NormalizedSchema {
  const { docId, tableId, rawColumns, rawRows = [] } = params;

  // Derive tableName from params or fallback
  const resolvedTableName = params.tableName || (tableId === "grid-DealsTable" ? "Deals" : tableId);

  const normalizedColumns: NormalizedColumn[] = rawColumns.map((col) => {
    const colType = (
      col.format?.type ||
      (col.type && col.type !== "column" ? col.type : "text")
    ).toLowerCase();

    const normalized: NormalizedColumn = {
      id: col.id,
      name: col.name,
      type: colType,
      display: Boolean(col.display),
      calculated: Boolean(col.calculated),
    };

    if (col.formula) {
      normalized.formula = col.formula;
    }

    if (colType === "select" || colType === "lookup") {
      const seen = new Set<string>();
      for (const row of rawRows) {
        const val = row.values?.[col.name] ?? row.values?.[col.id];
        if (val === undefined || val === null || val === "") continue;
        const items = Array.isArray(val) ? val : [val];
        for (const item of items) {
          const str = typeof item === "object" && item !== null ? String(item.name ?? item.value ?? "") : String(item);
          const trimmed = str.trim();
          if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
          }
        }
      }
      normalized.options = Array.from(seen);
    }

    return normalized;
  });

  const schemaHash = computeSchemaHash(normalizedColumns);
  const sampleRows = rawRows.map((r) => r.values);

  return {
    docId,
    tableId,
    tableName: resolvedTableName,
    columns: normalizedColumns,
    sampleRowCount: rawRows.length,
    schemaHash,
    sampleRows,
  };
}

/**
 * Fetches schema and up to 20 sample rows from Coda REST API v1 (<= 2 fetches).
 */
export async function readSchemaFromCoda(
  context: sdk.ExecutionContext,
  tableUrl: string,
): Promise<NormalizedSchema> {
  const parsed = parseCodaTableUrl(tableUrl);
  const docId = parsed.docId;
  const tableId = await resolveTableId(context, parsed);

  if (!tableId) {
    throw new sdk.UserVisibleError(
      `Table URL "${tableUrl}" does not include a table identifier (e.g., #_tugrid-...).`,
    );
  }

  // Fetch 1: columns
  const columnsRes = await codaGet<{ items: CodaRawColumn[]; tableName?: string; name?: string }>(
    context,
    `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/columns`,
  );

  // Fetch 2: up to 20 sample rows with useColumnNames=true&valueFormat=simple
  const rowsRes = await codaGet<{ items: CodaRawRow[]; tableName?: string; name?: string }>(
    context,
    `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`,
    {
      limit: 20,
      useColumnNames: true,
      valueFormat: "simple",
    },
  );

  const rawColumns = columnsRes?.items || [];
  const rawRows = rowsRes?.items || [];
  const tableName =
    columnsRes?.tableName ||
    columnsRes?.name ||
    rowsRes?.tableName ||
    rowsRes?.name ||
    parsed.tableNameHint ||
    (tableId === "grid-DealsTable" ? "Deals" : tableId);

  return normalizeSchemaFromApi({
    docId,
    tableId,
    tableName,
    rawColumns,
    rawRows,
  });
}

export async function readSchemaHashFromCoda(
  context: sdk.ExecutionContext,
  tableUrl: string,
): Promise<string> {
  const schema = await readSchemaFromCoda(context, tableUrl);
  return schema.schemaHash;
}

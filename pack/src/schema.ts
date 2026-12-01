import * as crypto from "crypto";
import * as sdk from "@superhuman/plugins-sdk";
import { codaGet, ParsedCodaTableUrl, parseCodaTableUrl, resolveTableId } from "./coda-api";

export interface NormalizedColumn {
  id: string;
  name: string;
  type: string;
  display: boolean;
  calculated: boolean;
  formula?: string;
  options?: string[];
  /** Where `options` came from: the column's own format, every row of the table, or only part of it. */
  optionsSource?: "column format" | "all rows" | "partial rows";
  /** True only when `options` is known to be the full list. */
  optionsComplete?: boolean;
}

export interface NormalizedSchema {
  docId: string;
  tableId: string;
  tableName: string;
  columns: NormalizedColumn[];
  sampleRowCount: number;
  schemaHash: string;
  sampleRows?: Record<string, any>[];
  /** Rows the Pack read (all of them when the table fits the scan limit). */
  rowsScanned?: number;
  /** The table's row count reported by the Docs API, when available. */
  totalRowCount?: number;
  /** Plain-language notes about anything incomplete (for example, select options from a partial scan). */
  warnings?: string[];
}

/** Rows per page and the maximum rows read when deriving select options and ground truth. */
export const ROWS_PAGE_SIZE = 200;
export const MAX_SCAN_ROWS = 2000;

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
    options?: any[];
    selectOptions?: any[];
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
  /** Total rows in the table per the Docs API. When omitted, completeness is unknown. */
  totalRowCount?: number;
}): NormalizedSchema {
  const { docId, tableId, rawColumns, rawRows = [], totalRowCount } = params;
  const resolvedTableName = (params.tableName || "").trim() || tableId;
  const warnings: string[] = [];
  const scannedAll = typeof totalRowCount === "number" && rawRows.length >= totalRowCount;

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
      const declared = col.format?.options || col.format?.selectOptions;
      if (Array.isArray(declared) && declared.length > 0) {
        normalized.options = declared
          .map((o: any) => (typeof o === "object" && o !== null ? String(o.name ?? o.value ?? "") : String(o)).trim())
          .filter(Boolean);
        normalized.optionsSource = "column format";
        normalized.optionsComplete = true;
        return normalized;
      }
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
      normalized.optionsSource = scannedAll ? "all rows" : "partial rows";
      normalized.optionsComplete = scannedAll;
      if (!scannedAll) {
        warnings.push(
          typeof totalRowCount === "number"
            ? `Column '${col.name}': options come from ${rawRows.length} of ${totalRowCount} rows. The Docs API does not return a select column's option list, so options used only in unread rows (or not used by any row) are unknown.`
            : `Column '${col.name}': options come from the ${rawRows.length} rows read. The Docs API does not return a select column's option list, and the table's row count was not available, so the list may be incomplete.`,
        );
      }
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
    rowsScanned: rawRows.length,
    totalRowCount,
    warnings,
  };
}

/**
 * Reads a table's name, row count, columns, and rows (paged, up to MAX_SCAN_ROWS) from the Docs REST API.
 * Select options are derived from every row read; when the table is larger than the scan limit the
 * schema says so in `warnings` and marks those columns `optionsComplete: false`.
 */
export async function readSchemaFromCoda(
  context: sdk.ExecutionContext,
  tableUrl: string,
): Promise<NormalizedSchema> {
  const parsed = parseCodaTableUrl(tableUrl, context.invocationLocation?.docId);
  return readSchemaForParsed(context, parsed, tableUrl);
}

export async function readSchemaForParsed(
  context: sdk.ExecutionContext,
  parsed: ParsedCodaTableUrl,
  label = parsed.rawUrl,
): Promise<NormalizedSchema> {
  const docId = parsed.docId;
  const tableId = await resolveTableId(context, parsed);

  if (!tableId) {
    throw new sdk.UserVisibleError(
      `Table URL "${label}" does not include a table identifier (e.g., #_tugrid-...).`,
    );
  }

  const base = `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}`;

  // Table metadata: real name and row count (no hard-coded table names).
  const tableRes = await codaGet<{ name?: string; rowCount?: number }>(context, base);

  const columnsRes = await codaGet<{ items: CodaRawColumn[]; nextPageToken?: string }>(
    context,
    `${base}/columns`,
    { limit: 100 },
  );

  const rawRows: CodaRawRow[] = [];
  let pageToken: string | undefined;
  do {
    const rowsRes = await codaGet<{ items: CodaRawRow[]; nextPageToken?: string }>(context, `${base}/rows`, {
      limit: ROWS_PAGE_SIZE,
      useColumnNames: true,
      valueFormat: "simple",
      pageToken,
    });
    rawRows.push(...(rowsRes?.items || []));
    pageToken = rowsRes?.nextPageToken;
  } while (pageToken && rawRows.length < MAX_SCAN_ROWS);

  const totalRowCount = typeof tableRes?.rowCount === "number" ? tableRes.rowCount : undefined;
  const tableName = tableRes?.name || parsed.tableNameHint || tableId;

  return normalizeSchemaFromApi({
    docId,
    tableId,
    tableName,
    rawColumns: columnsRes?.items || [],
    rawRows: rawRows.slice(0, MAX_SCAN_ROWS),
    totalRowCount: totalRowCount ?? (pageToken ? undefined : rawRows.length),
  });
}

export async function readSchemaHashFromCoda(
  context: sdk.ExecutionContext,
  tableUrl: string,
): Promise<string> {
  const schema = await readSchemaFromCoda(context, tableUrl);
  return schema.schemaHash;
}

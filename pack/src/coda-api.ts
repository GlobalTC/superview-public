import * as sdk from "@superhuman/plugins-sdk";

export const CODA_API_BASE = "https://coda.io/apis/v1";

export interface ParsedCodaTableUrl {
  docId: string;
  tableId?: string;
  tableNameHint?: string;
  rawUrl: string;
}

/**
 * Parses Coda / Superhuman Docs URLs or shorthand identifiers.
 * Supports:
 * - https://docs.superhuman.com/d/_dYourDocId1#_tugrid-DealsTable
 * - https://docs.superhuman.com/d/SuperView-Test_dYourDocId1/Deals_su...#_tugrid-DealsTable
 * - https://coda.io/d/_dYourDocId1/...
 * - https://coda.io/d/Doc-Name_dYourDocId1/Page_su...#Deals_tugrid-DealsTable
 * - Direct docId/tableId strings like "YourDocId1/grid-DealsTable"
 */
export function parseCodaTableUrl(input: string, fallbackDocId?: string): ParsedCodaTableUrl {
  const trimmed = (input || "").trim();
  if (!trimmed) {
    throw new Error("Table URL or identifier is required.");
  }

  let docId: string | undefined;
  let tableId: string | undefined;
  let tableNameHint: string | undefined;

  // 1. Extract docId from /d/..._d<docId> or /d/_d<docId> or /docs/<docId>
  const docSegmentMatch = trimmed.match(/\/d\/(?:[^/#?]*?_d|_d)([A-Za-z0-9_-]+)/);
  if (docSegmentMatch) {
    docId = docSegmentMatch[1];
  } else {
    const apiDocMatch = trimmed.match(/\/docs\/([A-Za-z0-9_-]+)/);
    if (apiDocMatch) {
      docId = apiDocMatch[1];
    }
  }

  // 2. Extract tableId from #..._tu(grid-... or table-...) or /tables/(grid-...) or query param
  const hashTableMatch = trimmed.match(/#([^_]*?)_tu((?:grid|table)-[A-Za-z0-9_-]+)/);
  if (hashTableMatch) {
    if (hashTableMatch[1]) {
      tableNameHint = decodeURIComponent(hashTableMatch[1]).replace(/-/g, " ").trim();
    }
    tableId = hashTableMatch[2];
  }

  if (!tableId) {
    const tuMatch = trimmed.match(/_tu([A-Za-z0-9_-]+)/);
    if (tuMatch) {
      tableId = tuMatch[1];
    }
  }

  if (!tableId) {
    const apiTableMatch = trimmed.match(/\/tables\/([A-Za-z0-9_-]+)/);
    if (apiTableMatch) {
      tableId = apiTableMatch[1];
    }
  }

  if (!tableId) {
    const gridMatch = trimmed.match(/\b((?:grid|table)-[A-Za-z0-9_-]+)\b/);
    if (gridMatch) {
      tableId = gridMatch[1];
    }
  }

  // Shorthand "docId/tableId" or "docId:tableId"
  if (!docId) {
    const shorthandMatch = trimmed.match(/^([A-Za-z0-9]{8,16})[/:]((?:grid|table)-[A-Za-z0-9_-]+)$/);
    if (shorthandMatch) {
      docId = shorthandMatch[1];
      tableId = shorthandMatch[2];
    }
  }

  // Fallback for bare docId if no URL scheme
  if (!docId && /^[A-Za-z0-9]{10}$/.test(trimmed)) {
    docId = trimmed;
  }

  // Fallback when Coda converts a same-doc table link into a table chip (passing the table name e.g. "Deals")
  if (!docId && fallbackDocId) {
    docId = fallbackDocId;
    if (!tableId && !tableNameHint) {
      tableNameHint = trimmed.replace(/\s*[•▸‣]\s*Table$/i, "").trim();
    }
  }

  if (!docId) {
    throw new Error(`Could not extract Coda docId from URL: "${trimmed}"`);
  }

  return {
    docId,
    tableId,
    tableNameHint,
    rawUrl: trimmed,
  };
}

export async function codaGet<T = any>(
  context: sdk.ExecutionContext,
  path: string,
  queryParams?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const url = sdk.withQueryParams(`${CODA_API_BASE}${path}`, queryParams || {});
  const response = await context.fetcher.fetch({
    method: "GET",
    url,
    headers: {
      "Content-Type": "application/json",
    },
  });
  return response.body as T;
}

export async function codaPost<T = any>(
  context: sdk.ExecutionContext,
  path: string,
  body: Record<string, any>,
): Promise<T> {
  const url = `${CODA_API_BASE}${path}`;
  const response = await context.fetcher.fetch({
    method: "POST",
    url,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return response.body as T;
}

export async function codaPut<T = any>(
  context: sdk.ExecutionContext,
  path: string,
  body: Record<string, any>,
): Promise<T> {
  const url = `${CODA_API_BASE}${path}`;
  const response = await context.fetcher.fetch({
    method: "PUT",
    url,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return response.body as T;
}

/**
 * Browser links often carry a shortened table id (e.g. "#Deals_tuTable" for grid-DealsTable).
 * Resolve any non-canonical id (or a bare table name hint) to the real API table id.
 */
export async function resolveTableId(
  context: sdk.ExecutionContext,
  parsed: ParsedCodaTableUrl,
): Promise<string | undefined> {
  const raw = parsed.tableId;
  if (raw && /^(grid|table)-/.test(raw)) return raw;
  if (!raw && !parsed.tableNameHint) return undefined;
  const res = await codaGet<{ items: { id: string; name: string }[] }>(
    context,
    `/docs/${encodeURIComponent(parsed.docId)}/tables`,
    { limit: 100 },
  );
  const items = res?.items || [];
  const lc = (s: string) => s.toLowerCase();
  const hit =
    (raw && items.find((t) => t.id.endsWith(raw))) ||
    (parsed.tableNameHint && items.find((t) => lc(t.name) === lc(parsed.tableNameHint!))) ||
    (raw && items.find((t) => lc(t.name) === lc(raw)));
  if (!hit) {
    throw new sdk.UserVisibleError(
      `Couldn't find table "${parsed.tableNameHint || raw}" in doc ${parsed.docId}. Copy the table's link from its menu and try again.`,
    );
  }
  return hit.id;
}

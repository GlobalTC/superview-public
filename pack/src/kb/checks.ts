/**
 * SuperView Embedded Knowledge Base: Acceptance-Check Generators & Evaluator
 * Generates Name, Count, Filter, Sort, Format, and Layout checks with CFL expressions
 * and evaluates expected values directly against sample rows when available.
 */

import { NormalizedSchema } from "../schema";
import { DraftedStep, LayoutPatternId, resolveSchemaRoles } from "./patterns";
import { partitionStageOptions } from "./types";
import { resolveToday } from "../dates";

export type CheckType = "Name" | "Count" | "Filter" | "Sort" | "Format" | "Layout";

export interface AcceptanceCheck {
  checkNo: number;
  type: CheckType;
  text: string;
  /** A Docs (CFL) formula you can paste into a canvas formula to get the expected value. Empty when the Pack computes the value itself. */
  expectedCfl: string;
  expectedValue?: any;
  expectedValueText?: string;
  /** "Docs formula" when expectedCfl is a computable formula, "Pack" when the Pack computed expectedValue from the table rows. */
  evaluatedBy?: "Docs formula" | "Pack";
}

export interface LiveQaScorecard {
  tableName: string;
  viewName: string;
  schemaHash: string;
  sampleRowCount: number;
  /** Rows the Pack read to compute this scorecard, and the table's total row count when known. */
  rowsScanned?: number;
  totalRowCount?: number;
  /** Honest notes about anything the scorecard could not see (for example, rows beyond the scan limit). */
  warnings?: string[];
  openRowCount: number;
  totalOpenAmount: number;
  weightedOpenAmount: number;
  overdueRowCount: number;
  overdueItems: string[];
  closedExcludedItems: string[];
  ownerBreakdownSummary: string;
  checks: AcceptanceCheck[];
}

export function formatExpectedValueText(val: any): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  if (Array.isArray(val)) {
    return val.join(", ");
  }
  if (typeof val === "object") {
    return Object.entries(val)
      .map(([k, v]: [string, any]) => {
        if (Array.isArray(v)) {
          return `${k}: ${v.join(", ")}`;
        }
        if (v && typeof v === "object" && "count" in v) {
          return `${k}: ${v.count} ($${Number(v.amount || 0).toLocaleString("en-US")})`;
        }
        return `${k}: ${JSON.stringify(v)}`;
      })
      .join(" | ");
  }
  return String(val);
}

export function parseCurrencyOrNumber(val: any): number {
  if (typeof val === "number") return val;
  if (typeof val !== "string") return 0;
  const cleaned = val.replace(/[$,\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export interface EvaluatedRowStats {
  openDeals: number;
  openAmount: number;
  weightedOpen: number;
  openByOwner: Record<string, { count: number; amount: number }>;
  pastDueOpen: string[];
  closedExcluded: string[];
  blankNextStepOpen: string[];
}

/**
 * Evaluates key metrics on sample rows using schema roles and an injected `today` date string.
 */
export function evaluateSampleRows(
  schema: NormalizedSchema,
  rows: Record<string, any>[] = schema.sampleRows || [],
  todayInput?: string,
): EvaluatedRowStats {
  const today = resolveToday(todayInput);
  const roles = resolveSchemaRoles(schema);
  const { closedOptions } = partitionStageOptions(roles.stageCol);
  const closedSet = new Set(closedOptions.map((o) => o.toLowerCase()));

  let openDeals = 0;
  let openAmount = 0;
  let weightedOpen = 0;
  const openByOwner: Record<string, { count: number; amount: number }> = {};
  const pastDueOpen: string[] = [];
  const closedExcluded: string[] = [];
  const blankNextStepOpen: string[] = [];

  for (const row of rows) {
    const displayVal = String(row[roles.displayCol.name] ?? "");
    const stageVal = roles.stageCol ? String(row[roles.stageCol.name] ?? "") : "";
    const isClosed = closedSet.has(stageVal.toLowerCase());

    if (isClosed) {
      closedExcluded.push(displayVal);
      continue;
    }

    openDeals += 1;
    const amt = roles.amountCol ? parseCurrencyOrNumber(row[roles.amountCol.name]) : 0;
    const prob = roles.probCol ? parseCurrencyOrNumber(row[roles.probCol.name]) : 1;
    openAmount += amt;
    weightedOpen += amt * prob;

    if (roles.ownerCol) {
      const owner = String(row[roles.ownerCol.name] ?? "Unassigned");
      if (!openByOwner[owner]) {
        openByOwner[owner] = { count: 0, amount: 0 };
      }
      openByOwner[owner].count += 1;
      openByOwner[owner].amount += amt;
    }

    if (roles.dateCol) {
      const dateStr = String(row[roles.dateCol.name] ?? "").trim();
      if (dateStr && dateStr < today) {
        pastDueOpen.push(displayVal);
      }
    }

    if (roles.nextStepCol) {
      const nextStepStr = String(row[roles.nextStepCol.name] ?? "").trim();
      if (!nextStepStr) {
        blankNextStepOpen.push(displayVal);
      }
    }
  }

  weightedOpen = Math.round(weightedOpen * 100) / 100;

  return {
    openDeals,
    openAmount,
    weightedOpen,
    openByOwner,
    pastDueOpen,
    closedExcluded,
    blankNextStepOpen,
  };
}

export function generateChecksForSpec(
  steps: DraftedStep[],
  schema: NormalizedSchema,
  todayInput?: string,
): AcceptanceCheck[] {
  const today = resolveToday(todayInput);
  const firstStep = steps[0];
  const viewName = firstStep?.viewName || "Untitled View";
  const tableName = schema.tableName || firstStep?.targetTable || "Table";
  const roles = resolveSchemaRoles(schema);
  const { closedOptions } = partitionStageOptions(roles.stageCol);

  const combinedPrompts = steps.map((s) => s.prompt).join(" ");
  const isOverdue =
    firstStep?.patternId === "Overdue" ||
    /\b(overdue|before\s+\d{4}-\d{2}-\d{2}|<\s*'\d{4}-\d{2}-\d{2}')\b/i.test(combinedPrompts);

  const stats = evaluateSampleRows(schema, schema.sampleRows || [], today);
  const hasSampleRows = (schema.sampleRows?.length || 0) > 0;

  const openFilterCfl =
    roles.stageCol && closedOptions.length > 0
      ? closedOptions.map((opt) => `CurrentValue.[${roles.stageCol!.name}] != "${opt}"`).join(" AND ")
      : "true";

  const checks: AcceptanceCheck[] = [];
  let checkNo = 1;

  // 1. Mandatory Name check (exact view tab name, not 'AI view')
  checks.push({
    checkNo: checkNo++,
    type: "Name",
    text: `View tab name is '${viewName}' (exact tab name, not 'AI view').`,
    expectedCfl: `"${viewName}"`,
    expectedValue: viewName,
  });

  if (isOverdue && roles.dateCol) {
    // Overdue Count check
    const overdueCfl = `[${tableName}].Filter(${openFilterCfl} AND CurrentValue.[${roles.dateCol.name}] < ToDate("${today}")).Count()`;
    checks.push({
      checkNo: checkNo++,
      type: "Count",
      text: `Overdue open ${tableName} count (${roles.dateCol.name} < ${today}).`,
      expectedCfl: overdueCfl,
      expectedValue: hasSampleRows ? stats.pastDueOpen.length : undefined,
    });

    checks.push({
      checkNo: checkNo++,
      type: "Filter",
      text: `Only overdue open rows are shown (${stats.pastDueOpen.join(", ") || "past due rows"}); closed rows (${closedOptions.join(", ")}) are excluded.`,
      expectedCfl: `[${tableName}].Filter(${openFilterCfl} AND CurrentValue.[${roles.dateCol.name}] < ToDate("${today}")).[${roles.displayCol.name}]`,
      expectedValue: hasSampleRows ? stats.pastDueOpen : undefined,
    });
  } else {
    // Open count check
    const countCfl = `[${tableName}].Filter(${openFilterCfl}).Count()`;
    checks.push({
      checkNo: checkNo++,
      type: "Count",
      text: `Total open rows in '${tableName}' excluding ${closedOptions.join(", ") || "closed"}.`,
      expectedCfl: countCfl,
      expectedValue: hasSampleRows ? stats.openDeals : undefined,
    });

    // Open amount sum check if amount column exists
    if (roles.amountCol) {
      const sumCfl = `[${tableName}].Filter(${openFilterCfl}).[${roles.amountCol.name}].Sum()`;
      checks.push({
        checkNo: checkNo++,
        type: "Count",
        text: `Total open '${roles.amountCol.name}' across open rows.`,
        expectedCfl: sumCfl,
        expectedValue: hasSampleRows ? stats.openAmount : undefined,
      });
    }

    // Weighted open check if both amount and probability exist
    if (roles.amountCol && roles.probCol) {
      const weightedCfl = `[${tableName}].Filter(${openFilterCfl}).FormulaMap(CurrentValue.[${roles.amountCol.name}] * CurrentValue.[${roles.probCol.name}]).Sum()`;
      checks.push({
        checkNo: checkNo++,
        type: "Count",
        text: `Weighted open '${roles.amountCol.name}' ('${roles.amountCol.name}' * '${roles.probCol.name}').`,
        expectedCfl: weightedCfl,
        expectedValue: hasSampleRows ? stats.weightedOpen : undefined,
      });
    }

    // Owner breakdown check if owner column exists
    if (roles.ownerCol) {
      const ownerCfl = `[${tableName}].Filter(${openFilterCfl}).[${roles.ownerCol.name}].Unique()`;
      checks.push({
        checkNo: checkNo++,
        type: "Count",
        text: `Open count and '${roles.amountCol?.name || "total"}' grouped by '${roles.ownerCol.name}'.`,
        expectedCfl: ownerCfl,
        expectedValue: hasSampleRows ? stats.openByOwner : undefined,
      });
    }

    // Filter check for closed rows excluded
    if (roles.stageCol && closedOptions.length > 0) {
      const closedFilterCfl = closedOptions
        .map((opt) => `CurrentValue.[${roles.stageCol!.name}] = "${opt}"`)
        .join(" OR ");
      checks.push({
        checkNo: checkNo++,
        type: "Filter",
        text: `Closed rows (${closedOptions.join(", ")}) are excluded from the view.`,
        expectedCfl: `[${tableName}].Filter(${closedFilterCfl}).[${roles.displayCol.name}]`,
        expectedValue: hasSampleRows ? stats.closedExcluded : undefined,
      });
    }
  }

  // Sort check: the Pack computes the expected row order per group from the table rows.
  // (Docs has no formula that verifies a view's on-screen sort, so this is evaluated by the Pack.)
  const groupCol = roles.ownerCol || roles.stageCol;
  const sortSpec = detectSortSpec(combinedPrompts, schema, roles.dateCol?.name || roles.amountCol?.name || roles.displayCol.name);
  const openRows = openRowsForChecks(schema, today, isOverdue);
  const expectedOrder = hasSampleRows
    ? computeExpectedOrder(openRows, groupCol?.name, sortSpec.column, sortSpec.ascending, roles.displayCol.name)
    : undefined;
  checks.push({
    checkNo: checkNo++,
    type: "Sort",
    text: `Rows within each ${groupCol ? `'${groupCol.name}' group` : "view"} are sorted by '${sortSpec.column}' ${sortSpec.ascending ? "ascending" : "descending"}.`,
    expectedCfl: "",
    expectedValue: expectedOrder,
    evaluatedBy: "Pack",
  });

  // Layout check: number of groups, computable with standard Docs formulas.
  if (groupCol) {
    const groups = Array.from(
      new Set(openRows.map((r) => String(r[groupCol.name] ?? "")).filter((v) => v !== "")),
    );
    checks.push({
      checkNo: checkNo++,
      type: "Layout",
      text: `Grouped by '${groupCol.name}': one group per distinct '${groupCol.name}' among the rows shown, with summary totals and all required columns displayed.`,
      expectedCfl: `[${tableName}].Filter(${isOverdue && roles.dateCol ? `${openFilterCfl} AND CurrentValue.[${roles.dateCol.name}] < ToDate("${today}")` : openFilterCfl}).[${groupCol.name}].Unique().Count()`,
      expectedValue: hasSampleRows ? groups.length : undefined,
      evaluatedBy: "Docs formula",
    });
  } else {
    checks.push({
      checkNo: checkNo++,
      type: "Layout",
      text: `Ungrouped list with all required columns displayed.`,
      expectedCfl: `[${tableName}].Filter(${openFilterCfl}).Count()`,
      expectedValue: hasSampleRows ? openRows.length : undefined,
      evaluatedBy: "Docs formula",
    });
  }

  return checks.map((c) => ({
    ...c,
    evaluatedBy: c.evaluatedBy || "Docs formula",
    expectedValueText: formatExpectedValueText(c.expectedValue),
  }));
}

/** Reads the within-group sort from the drafted prompts ("... by 'Close date' ascending"). */
export function detectSortSpec(
  combinedPrompts: string,
  schema: NormalizedSchema,
  fallbackColumn: string,
): { column: string; ascending: boolean } {
  const names = new Set((schema.columns || []).map((c) => c.name));
  const re = /sort(?:ed)?\s+(?:rows\s+)?(?:within\s+each\s+[^.]*?\s+)?by\s+'([^']+)'\s+(ascending|descending|asc|desc)/i;
  const m = combinedPrompts.match(re);
  if (m && names.has(m[1])) {
    return { column: m[1], ascending: !/^desc/i.test(m[2]) };
  }
  return { column: fallbackColumn, ascending: true };
}

function openRowsForChecks(schema: NormalizedSchema, today: string, overdueOnly: boolean): Record<string, any>[] {
  const roles = resolveSchemaRoles(schema);
  const { closedOptions } = partitionStageOptions(roles.stageCol);
  const closedSet = new Set(closedOptions.map((o) => o.toLowerCase()));
  return (schema.sampleRows || []).filter((row) => {
    const stageVal = roles.stageCol ? String(row[roles.stageCol.name] ?? "").toLowerCase() : "";
    if (closedSet.has(stageVal)) return false;
    if (overdueOnly && roles.dateCol) {
      const d = String(row[roles.dateCol.name] ?? "").trim();
      return Boolean(d) && d < today;
    }
    return true;
  });
}

function compareValues(a: any, b: any): number {
  const na = parseCurrencyOrNumber(a);
  const nb = parseCurrencyOrNumber(b);
  const numeric = /^\s*-?\$?\s*[\d,]+(\.\d+)?\s*$/; // numbers and currency, not ISO dates
  const aNum = typeof a === "number" || (typeof a === "string" && numeric.test(a));
  const bNum = typeof b === "number" || (typeof b === "string" && numeric.test(b));
  if (aNum && bNum) return na - nb;
  const sa = String(a ?? "");
  const sb = String(b ?? "");
  if (!sa && sb) return 1; // blanks last
  if (sa && !sb) return -1;
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/** Expected display-column order per group, e.g. { "Ana Ruiz": ["Acme", "Initech"] }. */
export function computeExpectedOrder(
  rows: Record<string, any>[],
  groupColName: string | undefined,
  sortColName: string,
  ascending: boolean,
  displayColName: string,
): Record<string, string[]> {
  const groups: Record<string, Record<string, any>[]> = {};
  for (const row of rows) {
    const key = groupColName ? String(row[groupColName] ?? "Unassigned") || "Unassigned" : "All rows";
    (groups[key] = groups[key] || []).push(row);
  }
  const out: Record<string, string[]> = {};
  for (const key of Object.keys(groups).sort()) {
    const sorted = [...groups[key]].sort((a, b) => {
      const c = compareValues(a[sortColName], b[sortColName]);
      return ascending ? c : -c;
    });
    out[key] = sorted.map((r) => String(r[displayColName] ?? ""));
  }
  return out;
}

/**
 * Pure core function for EvaluateChecks: computes a LiveQaScorecard with ground-truth values
 * evaluated directly against the target schema's sample rows.
 */
export function buildLiveQaScorecard(
  steps: DraftedStep[],
  schema: NormalizedSchema,
  todayInput?: string,
): LiveQaScorecard {
  const today = resolveToday(todayInput);
  const firstStep = steps[0];
  const viewName = firstStep?.viewName || "Untitled View";
  const tableName = schema.tableName || firstStep?.targetTable || "Table";
  const rows = schema.sampleRows || [];
  const stats = evaluateSampleRows(schema, rows, today);
  const checks = generateChecksForSpec(steps, schema, today);

  const ownerBreakdownSummary = formatExpectedValueText(stats.openByOwner);

  return {
    tableName,
    viewName,
    schemaHash: schema.schemaHash,
    sampleRowCount: rows.length,
    rowsScanned: schema.rowsScanned ?? rows.length,
    totalRowCount: schema.totalRowCount,
    warnings: scorecardWarnings(schema, rows.length),
    openRowCount: stats.openDeals,
    totalOpenAmount: stats.openAmount,
    weightedOpenAmount: stats.weightedOpen,
    overdueRowCount: stats.pastDueOpen.length,
    overdueItems: stats.pastDueOpen,
    closedExcludedItems: stats.closedExcluded,
    ownerBreakdownSummary,
    checks,
  };
}

function scorecardWarnings(schema: NormalizedSchema, rowCount: number): string[] {
  const warnings: string[] = [];
  if (typeof schema.totalRowCount === "number" && schema.totalRowCount > rowCount) {
    warnings.push(
      `Computed from ${rowCount} of ${schema.totalRowCount} rows (scan limit). Totals and counts cover only the rows read.`,
    );
  } else if (typeof schema.totalRowCount !== "number") {
    warnings.push(`Computed from the ${rowCount} rows supplied; the table's total row count was not available.`);
  }
  return warnings;
}

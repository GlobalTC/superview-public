/**
 * SuperView Embedded Knowledge Base: Acceptance-Check Generators & Evaluator
 * Generates Name, Count, Filter, Sort, Format, and Layout checks with CFL expressions
 * and evaluates expected values directly against sample rows when available.
 */

import { NormalizedSchema } from "../schema";
import { DraftedStep, LayoutPatternId, resolveSchemaRoles } from "./patterns";
import { partitionStageOptions } from "./types";

export type CheckType = "Name" | "Count" | "Filter" | "Sort" | "Format" | "Layout";

export interface AcceptanceCheck {
  checkNo: number;
  type: CheckType;
  text: string;
  expectedCfl: string;
  expectedValue?: any;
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
  today = "2026-11-16",
): EvaluatedRowStats {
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
  today = "2026-11-16",
): AcceptanceCheck[] {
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

  // 1. Mandatory Name check
  checks.push({
    checkNo: checkNo++,
    type: "Name",
    text: `View tab name is '${viewName}'.`,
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

  // Sort check
  const sortColName = roles.dateCol?.name || roles.amountCol?.name || roles.displayCol.name;
  checks.push({
    checkNo: checkNo++,
    type: "Sort",
    text: `Rows within each group are sorted by '${sortColName}' ascending.`,
    expectedCfl: `Sort([${tableName}].[${sortColName}], true)`,
    expectedValue: `${sortColName} ascending`,
  });

  // Layout check
  const groupColName = roles.ownerCol?.name || roles.stageCol?.name || roles.displayCol.name;
  checks.push({
    checkNo: checkNo++,
    type: "Layout",
    text: `Grouped layout by '${groupColName}' with summary totals and all required columns displayed.`,
    expectedCfl: `GroupBy([${tableName}], [${groupColName}])`,
    expectedValue: `Grouped by ${groupColName}`,
  });

  return checks;
}

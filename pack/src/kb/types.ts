/**
 * SuperView Embedded Knowledge Base: Column-Type -> Phrase Rules
 * Maps Coda normalized column types to explicit formatting, aggregation, and filter phrases.
 */

import { NormalizedColumn } from "../schema";

export type SupportedColumnType =
  | "text"
  | "select"
  | "currency"
  | "date"
  | "percent"
  | "person"
  | "lookup"
  | "checkbox"
  | "number";

export interface ColumnTypeRule {
  type: SupportedColumnType;
  displayPhrase: (colName: string) => string;
  aggregatePhrase: (colName: string) => string;
  filterGuidance: string;
  needsFormulaColumnWhen: string;
}

export const COLUMN_TYPE_RULES: Record<SupportedColumnType, ColumnTypeRule> = {
  text: {
    type: "text",
    displayPhrase: (col) => `show '${col}' as text`,
    aggregatePhrase: (col) => `count non-blank '${col}' rows`,
    filterGuidance: "Check for blank vs non-blank values explicitly.",
    needsFormulaColumnWhen: "Multi-field regex extraction or complex substring parsing is required.",
  },
  select: {
    type: "select",
    displayPhrase: (col) => `show '${col}' as a status pill`,
    aggregatePhrase: (col) => `count rows by '${col}' option`,
    filterGuidance: "Always list exact option names character-for-character.",
    needsFormulaColumnWhen: "Mapping 10+ raw statuses into custom roll-up buckets not in the select list.",
  },
  currency: {
    type: "currency",
    displayPhrase: (col) => `show '${col}' formatted as currency ($)`,
    aggregatePhrase: (col) => `sum '${col}' as a currency total`,
    filterGuidance: "Compare numeric values cleanly.",
    needsFormulaColumnWhen: "Multi-currency conversion with dynamic exchange rates is required.",
  },
  date: {
    type: "date",
    displayPhrase: (col) => `show '${col}' as a formatted date`,
    aggregatePhrase: (col) => `sort chronologically by '${col}'`,
    filterGuidance: "Compare against today's date (e.g. before today for overdue) and exclude closed items.",
    needsFormulaColumnWhen: "Business-day-only aging or fiscal-quarter offsets are needed.",
  },
  percent: {
    type: "percent",
    displayPhrase: (col) => `show '${col}' as a percentage`,
    aggregatePhrase: (col) => `weight totals using '${col}'`,
    filterGuidance: "Treat 0% as closed-lost and 100% as closed-won where applicable.",
    needsFormulaColumnWhen: "Weighted value (`Amount * Probability`) is needed per row in a native table view.",
  },
  person: {
    type: "person",
    displayPhrase: (col) => `show '${col}' as the assigned owner`,
    aggregatePhrase: (col) => `group by '${col}' and show count per person`,
    filterGuidance: "Match exact person display names.",
    needsFormulaColumnWhen: "Filtering by user's manager hierarchy.",
  },
  lookup: {
    type: "lookup",
    displayPhrase: (col) => `show linked '${col}' chip`,
    aggregatePhrase: (col) => `group by linked '${col}'`,
    filterGuidance: "Reference the display value of the linked row.",
    needsFormulaColumnWhen: "Chaining 3+ hop lookup properties.",
  },
  checkbox: {
    type: "checkbox",
    displayPhrase: (col) => `show '${col}' state`,
    aggregatePhrase: (col) => `count checked vs unchecked '${col}'`,
    filterGuidance: "Filter where column is true or false explicitly.",
    needsFormulaColumnWhen: "Compound boolean readiness scores across 5+ checkboxes.",
  },
  number: {
    type: "number",
    displayPhrase: (col) => `show numeric '${col}'`,
    aggregatePhrase: (col) => `sum or average '${col}'`,
    filterGuidance: "Use numeric comparisons.",
    needsFormulaColumnWhen: "Logarithmic or percentile ranking across the table.",
  },
};

export function describeColumnForPrompt(col: NormalizedColumn): string {
  const key = (col.type in COLUMN_TYPE_RULES ? col.type : "text") as SupportedColumnType;
  return COLUMN_TYPE_RULES[key].displayPhrase(col.name);
}

/**
 * Helper to find open vs closed select options on a Stage/Status-like column.
 */
export function partitionStageOptions(col?: NormalizedColumn): {
  openOptions: string[];
  closedOptions: string[];
} {
  if (!col || !col.options || col.options.length === 0) {
    return { openOptions: [], closedOptions: [] };
  }
  const openOptions: string[] = [];
  const closedOptions: string[] = [];
  for (const opt of col.options) {
    if (/^(closed|done|completed|cancelled|archived|won|lost)\b/i.test(opt.trim())) {
      closedOptions.push(opt);
    } else {
      openOptions.push(opt);
    }
  }
  return { openOptions, closedOptions };
}

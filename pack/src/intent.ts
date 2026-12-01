/**
 * SuperView Requirement Co-Pilot & Hybrid Coda AI Normalization Pipeline
 * - AnalyzeIntent: Real-time pre-draft diagnostic analysis of maker requirements against a schema.
 * - BuildNormalizationPrompt: Constrained meta-prompt for Coda AI column to normalize fuzzy requests into strict JSON.
 */

import { detectUnsupportedFeatures } from "./kb/capabilities";
import { LayoutPatternId, resolveSchemaRoles, selectLayoutPattern } from "./kb/patterns";
import { COLUMN_TYPE_RULES, partitionStageOptions, SupportedColumnType } from "./kb/types";
import { parseSchemaInput } from "./lint";
import { NormalizedSchema } from "./schema";

export type IntentReadinessStatus = "Ready" | "Needs Clarification" | "Blocked";

export interface IntentAnalysis {
  readinessScore: number;
  status: IntentReadinessStatus;
  selectedPattern: LayoutPatternId;
  boundColumns: string[];
  inferredExclusions: string[];
  resolvedSort: string;
  ambiguities: string[];
  feasibilityWarnings: string[];
  helperColumnSuggestions: string[];
}

export interface NormalizedIntentPayload {
  patternId?: LayoutPatternId;
  viewName?: string;
  groupByColumn?: string;
  sortByColumn?: string;
  sortDirection?: "asc" | "desc";
  includeClosed?: boolean;
  requirementsSummary?: string;
}

/**
 * Parses a NormalizedIntentPayload if the input string is JSON produced by the Coda AI normalization column.
 * Returns null if the input is plain natural-language text.
 */
export function tryParseNormalizedIntent(input: string): NormalizedIntentPayload | null {
  const trimmed = (input || "").trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      typeof parsed === "object" &&
      ("patternId" in parsed ||
        "groupByColumn" in parsed ||
        "sortByColumn" in parsed ||
        "requirementsSummary" in parsed)
    ) {
      return parsed as NormalizedIntentPayload;
    }
  } catch {
    // Plain text fallback
  }
  return null;
}

/**
 * Pure core function for AnalyzeIntent: inspects raw requirements + optional viewName against a NormalizedSchema.
 */
export function analyzeIntentAgainstSchema(
  requirements: string,
  schemaInput: string | NormalizedSchema,
  viewName?: string,
): IntentAnalysis {
  const schema = parseSchemaInput(schemaInput);
  const roles = resolveSchemaRoles(schema);
  const { openOptions, closedOptions } = partitionStageOptions(roles.stageCol);

  const rawReq = (requirements || "").trim();
  const cleanViewName = (viewName || "").trim();
  const normalizedPayload = tryParseNormalizedIntent(rawReq);

  const effectiveRequirements = normalizedPayload?.requirementsSummary || rawReq;
  const effectiveViewName = cleanViewName || normalizedPayload?.viewName || "";

  const selectedPattern: LayoutPatternId =
    normalizedPayload?.patternId ||
    selectLayoutPattern(effectiveRequirements, effectiveViewName, roles);

  const boundColumns: string[] = [];
  const inferredExclusions: string[] = [];
  const ambiguities: string[] = [];
  const feasibilityWarnings: string[] = [];
  const helperColumnSuggestions: string[] = [];

  // 1. Check unsupported features first
  const unsupported = detectUnsupportedFeatures(effectiveRequirements);
  for (const hit of unsupported) {
    feasibilityWarnings.push(hit);
  }

  // 2. Check viewName presence
  if (!effectiveViewName) {
    ambiguities.push(
      "Missing explicit View name: Coda's AI View builder defaults unnamed tabs to 'AI view'. Provide a required View name.",
    );
  }

  // 3. Check empty or overly terse requirements
  if (!effectiveRequirements) {
    ambiguities.push(
      "Requirements text is blank; SuperView will fall back to default pattern 'OpenWorkByOwner'.",
    );
  }

  // 4. Bind semantic roles and explicit column mentions
  boundColumns.push(`Primary display -> '${roles.displayCol.name}'`);

  const groupCol =
    (normalizedPayload?.groupByColumn &&
      schema.columns.find(
        (c) => c.name.toLowerCase() === normalizedPayload.groupByColumn!.toLowerCase(),
      )) ||
    (selectedPattern === "PipelineByStage"
      ? roles.stageCol || roles.ownerCol || roles.displayCol
      : roles.ownerCol || roles.stageCol || roles.displayCol);

  boundColumns.push(`Group by -> '${groupCol.name}'`);

  if (roles.amountCol) {
    boundColumns.push(`Metric / total -> '${roles.amountCol.name}' (${roles.amountCol.type})`);
  }
  if (roles.dateCol) {
    boundColumns.push(`Date horizon -> '${roles.dateCol.name}'`);
  }
  if (roles.probCol && selectedPattern === "KpiHeaderGroupedList") {
    boundColumns.push(`Weighting -> '${roles.probCol.name}'`);
  }

  // Also check if user mentioned any quoted or near-miss column names not in schema
  const quotedTokens = Array.from(effectiveRequirements.matchAll(/['"]([^'"]+)['"]/g)).map(
    (m) => m[1],
  );
  const colNamesLower = new Set(schema.columns.map((c) => c.name.toLowerCase()));
  const allOptionNamesLower = new Set<string>();
  for (const col of schema.columns) {
    for (const opt of col.options || []) {
      allOptionNamesLower.add(opt.toLowerCase());
    }
  }

  for (const token of quotedTokens) {
    const lower = token.toLowerCase();
    if (
      !colNamesLower.has(lower) &&
      !allOptionNamesLower.has(lower) &&
      lower !== effectiveViewName.toLowerCase() &&
      lower !== schema.tableName.toLowerCase()
    ) {
      ambiguities.push(
        `Referenced '${token}' does not match any column name or select option in '${schema.tableName}'. Valid columns: ${schema.columns.map((c) => c.name).join(", ")}.`,
      );
    }
  }

  // 5. Resolve exclusions & flag ambiguity if user didn't state open/closed preference
  const includeClosedExplicitly =
    normalizedPayload?.includeClosed === true ||
    /\b(include closed|all deals including closed|show closed)\b/i.test(effectiveRequirements);
  const excludeClosedExplicitly =
    normalizedPayload?.includeClosed === false ||
    /\b(open|active|exclude closed|without closed|overdue)\b/i.test(effectiveRequirements);

  if (roles.stageCol && closedOptions.length > 0) {
    if (!includeClosedExplicitly) {
      inferredExclusions.push(
        `Exclude '${roles.stageCol.name}' in (${closedOptions.map((o) => `'${o}'`).join(", ")}); include open (${openOptions.map((o) => `'${o}'`).join(", ")})`,
      );
      if (!excludeClosedExplicitly && effectiveRequirements.length > 0) {
        ambiguities.push(
          `Implicit open-items filter: automatically excluding closed '${roles.stageCol.name}' values (${closedOptions.join(", ")}). Say 'include closed' if all rows are wanted.`,
        );
      }
    } else {
      inferredExclusions.push("No closed-stage exclusion (all stages included per request).");
    }
  }

  if (selectedPattern === "Overdue" && roles.dateCol) {
    inferredExclusions.push(`Exclude rows where '${roles.dateCol.name}' >= today`);
  }

  // 6. Resolve sort order & flag ambiguity if not explicitly requested
  let sortCol = roles.dateCol || roles.amountCol || roles.displayCol;
  let sortDir: "asc" | "desc" = "asc";
  const hasExplicitSortInReq =
    Boolean(normalizedPayload?.sortByColumn) ||
    /\b(sort(?:ed)?\s+by|order(?:ed)?\s+by|ascending|descending|\basc\b|\bdesc\b)\b/i.test(
      effectiveRequirements,
    );

  if (normalizedPayload?.sortByColumn) {
    const matchedSort = schema.columns.find(
      (c) => c.name.toLowerCase() === normalizedPayload.sortByColumn!.toLowerCase(),
    );
    if (matchedSort) {
      sortCol = matchedSort;
      sortDir = normalizedPayload.sortDirection || "asc";
    }
  } else if (
    roles.dateCol &&
    /\b(close date|due date|date|chronological)\b/i.test(effectiveRequirements)
  ) {
    sortCol = roles.dateCol;
    sortDir = /\b(desc|newest|latest)\b/i.test(effectiveRequirements) ? "desc" : "asc";
  } else if (
    roles.amountCol &&
    /\b(amount|value|largest|highest|top)\b/i.test(effectiveRequirements)
  ) {
    sortCol = roles.amountCol;
    sortDir = /\b(asc|smallest|lowest)\b/i.test(effectiveRequirements) ? "asc" : "desc";
  }

  const resolvedSort = `${sortCol.name} ${sortDir}`;
  boundColumns.push(`Intra-group sort -> '${sortCol.name}' ${sortDir}`);

  if (!hasExplicitSortInReq) {
    ambiguities.push(
      `No explicit intra-group sort specified; defaulting to '${sortCol.name}' ${sortDir} within each '${groupCol.name}' group.`,
    );
  }

  // 7. Helper formula column suggestions based on column type rules and request cues
  if (
    /\b(weighted)\b/i.test(effectiveRequirements) &&
    /\b(sort|per row|column)\b/i.test(effectiveRequirements) &&
    roles.amountCol &&
    roles.probCol
  ) {
    helperColumnSuggestions.push(
      `Add a calculated formula column 'Weighted Amount' ([${roles.amountCol.name}] * [${roles.probCol.name}]) on '${schema.tableName}' if you want row-level weighted sorting (${COLUMN_TYPE_RULES.percent.needsFormulaColumnWhen})`,
    );
  }
  if (/\b(business days|working days|fiscal quarter)\b/i.test(effectiveRequirements) && roles.dateCol) {
    helperColumnSuggestions.push(
      `Add a helper formula column on '${schema.tableName}' for fiscal/business-day math (${COLUMN_TYPE_RULES.date.needsFormulaColumnWhen})`,
    );
  }
  if (/\b(exchange rate|eur|gbp|convert currency)\b/i.test(effectiveRequirements) && roles.amountCol) {
    helperColumnSuggestions.push(
      `Add a converted currency column on '${schema.tableName}' first (${COLUMN_TYPE_RULES.currency.needsFormulaColumnWhen})`,
    );
  }

  // Also surface column-type guidance if a non-standard calculation is hinted
  for (const col of schema.columns) {
    const key = (col.type in COLUMN_TYPE_RULES ? col.type : "text") as SupportedColumnType;
    if (key === "lookup" && /\b(manager's|grandparent|3-hop)\b/i.test(effectiveRequirements)) {
      helperColumnSuggestions.push(COLUMN_TYPE_RULES.lookup.needsFormulaColumnWhen);
    }
  }

  // 8. Compute readinessScore (0-100) and status
  let score = 100;
  if (feasibilityWarnings.length > 0) {
    score -= 60;
  }
  if (!effectiveViewName) {
    score -= 25;
  }
  if (!effectiveRequirements) {
    score -= 20;
  }
  score -= Math.min(30, ambiguities.length * 8);
  score = Math.max(0, Math.min(100, score));

  let status: IntentReadinessStatus = "Ready";
  if (feasibilityWarnings.length > 0) {
    status = "Blocked";
  } else if (!effectiveViewName || score < 80) {
    status = "Needs Clarification";
  }

  return {
    readinessScore: score,
    status,
    selectedPattern,
    boundColumns,
    inferredExclusions,
    resolvedSort,
    ambiguities,
    feasibilityWarnings,
    helperColumnSuggestions,
  };
}

/**
 * Pure core function for BuildNormalizationPrompt:
 * Generates a strict, schema-constrained meta-prompt for a Coda AI column in the Orchestration Doc.
 * Coda AI normalizes free-text user requests into a deterministic JSON object consumed by DraftSpec.
 */
export function buildNormalizationPrompt(
  schemaInput: string | NormalizedSchema,
  rawRequirements: string,
  viewName?: string,
): string {
  const schema = parseSchemaInput(schemaInput);
  const roles = resolveSchemaRoles(schema);

  const columnLines = schema.columns.map((c) => {
    const opts =
      c.options && c.options.length > 0 ? ` | options: [${c.options.map((o) => `"${o}"`).join(", ")}]` : "";
    return `- "${c.name}" (type: ${c.type}${c.display ? ", display column" : ""}${opts})`;
  });

  return [
    `You are the SuperView Intent Normalizer for Coda table "${schema.tableName}".`,
    `Translate the maker's plain-language request into a single valid JSON object using ONLY the exact column names and select options listed below.`,
    ``,
    `VERIFIED SCHEMA COLUMNS FOR "${schema.tableName}":`,
    ...columnLines,
    ``,
    `SUPPORTED LAYOUT PATTERNS:`,
    `- "OpenWorkByOwner" (grouped by owner/person with totals)`,
    `- "PipelineByStage" (grouped by stage/status select column)`,
    `- "Overdue" (items where date column < today)`,
    `- "KpiHeaderGroupedList" (top KPI summary banner + grouped list)`,
    ``,
    `MAKER INPUT:`,
    `- Requested View Name: "${(viewName || "").trim() || `${schema.tableName} View`}"`,
    `- Raw Requirements: "${(rawRequirements || "").trim()}"`,
    ``,
    `OUTPUT FORMAT (respond with raw JSON only, no markdown fences):`,
    `{`,
    `  "patternId": "OpenWorkByOwner" | "PipelineByStage" | "Overdue" | "KpiHeaderGroupedList",`,
    `  "viewName": "<exact view name>",`,
    `  "groupByColumn": "<exact column name from schema, default '${roles.ownerCol?.name || roles.stageCol?.name || roles.displayCol.name}'>",`,
    `  "sortByColumn": "<exact column name from schema, default '${roles.dateCol?.name || roles.amountCol?.name || roles.displayCol.name}'>",`,
    `  "sortDirection": "asc" | "desc",`,
    `  "includeClosed": false,`,
    `  "requirementsSummary": "<concise 1-sentence normalized summary referencing exact column names>"`,
    `}`,
  ].join("\n");
}

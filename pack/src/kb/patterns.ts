/**
 * SuperView Embedded Knowledge Base: Layout Patterns
 * Patterns: OpenWorkByOwner, Overdue, KpiHeaderGroupedList, PipelineByStage
 */

import { NormalizedColumn, NormalizedSchema } from "../schema";
import { resolveToday } from "../dates";
import {
  buildExclusionPhrase,
  buildFinalStepPhrase,
  buildGroupSortPhrase,
  buildStep1Opening,
} from "./phrases";
import { describeColumnForPrompt, partitionStageOptions } from "./types";

export type LayoutPatternId =
  | "OpenWorkByOwner"
  | "Overdue"
  | "KpiHeaderGroupedList"
  | "PipelineByStage";

export interface DraftedStep {
  specName: string;
  step: number;
  viewName: string;
  prompt: string;
  targetTable: string;
  columnsUsed: string[];
  acceptanceChecks: string;
  schemaHash: string;
  patternId?: LayoutPatternId;
}

export interface SchemaRoleMap {
  displayCol: NormalizedColumn;
  ownerCol?: NormalizedColumn;
  stageCol?: NormalizedColumn;
  amountCol?: NormalizedColumn;
  dateCol?: NormalizedColumn;
  probCol?: NormalizedColumn;
  accountCol?: NormalizedColumn;
  nextStepCol?: NormalizedColumn;
  allColumns: NormalizedColumn[];
}

export function resolveSchemaRoles(schema: NormalizedSchema): SchemaRoleMap {
  const cols = schema.columns;
  const displayCol =
    cols.find((c) => c.display) ||
    cols.find((c) => /^(deal|task|name|title|item)$/i.test(c.name)) ||
    cols[0];

  const ownerCol =
    cols.find((c) => /^(owner|assignee|rep|assigned to|lead)$/i.test(c.name)) ||
    cols.find((c) => c.type === "person");

  const stageCol =
    cols.find((c) => /^(stage|status|phase|state)$/i.test(c.name)) ||
    cols.find((c) => c.type === "select" && c.id !== ownerCol?.id);

  const amountCol =
    cols.find((c) => /^(amount|value|revenue|arr|price|budget)$/i.test(c.name)) ||
    cols.find((c) => c.type === "currency" || c.type === "number");

  const dateCol =
    cols.find((c) => /^(close date|due date|deadline|target date|date)$/i.test(c.name)) ||
    cols.find((c) => c.type === "date");

  const probCol =
    cols.find((c) => /^(probability|confidence|win rate|likelihood)$/i.test(c.name)) ||
    cols.find((c) => c.type === "percent");

  const accountCol = cols.find((c) => /^(account|company|client|customer|project)$/i.test(c.name));
  const nextStepCol = cols.find((c) => /^(next step|notes|action|follow up|summary)$/i.test(c.name));

  return {
    displayCol,
    ownerCol,
    stageCol,
    amountCol,
    dateCol,
    probCol,
    accountCol,
    nextStepCol,
    allColumns: cols,
  };
}

/**
 * Selects the best layout pattern from plain requirements and schema roles.
 */
export function selectLayoutPattern(
  requirements: string,
  viewName: string,
  roles: SchemaRoleMap,
): LayoutPatternId {
  const combined = `${requirements} ${viewName}`.toLowerCase();

  // 1. Overdue / past-due pattern
  if (/\b(overdue|past[- ]due|late|missed|before today|past close date)\b/i.test(combined)) {
    return "Overdue";
  }

  // 2. Explicit "by stage" pipeline board/list (when not explicitly "by owner")
  if (
    /\b(by stage|stage breakdown|each stage)\b/i.test(combined) &&
    !/\b(by owner|by rep|by assignee)\b/i.test(combined)
  ) {
    return "PipelineByStage";
  }

  // 3. Explicit KPI header + grouped list
  if (/\b(kpi|header card|summary banner|executive summary|weighted)\b/i.test(combined)) {
    return "KpiHeaderGroupedList";
  }

  // 4. Open work / pipeline by owner (includes "Open pipeline by owner with amount totals...")
  if (/\b(by owner|by rep|by assignee|owner|open work)\b/i.test(combined)) {
    return "OpenWorkByOwner";
  }

  // 5. Fallback if "pipeline" is mentioned without "by owner"
  if (/\b(pipeline|funnel)\b/i.test(combined) && roles.stageCol) {
    return "PipelineByStage";
  }

  return "OpenWorkByOwner";
}

export interface PatternBuildOptions {
  schema: NormalizedSchema;
  requirements: string;
  viewName: string;
  specName: string;
  sortOverride?: string;
  today?: string;
}

export function buildStepsForPattern(
  patternId: LayoutPatternId,
  options: PatternBuildOptions,
): DraftedStep[] {
  const { schema, requirements, viewName, specName, sortOverride } = options;
  const today = resolveToday(options.today);
  const roles = resolveSchemaRoles(schema);
  const { openOptions, closedOptions } = partitionStageOptions(roles.stageCol);

  // Determine whether closed items should be excluded (default true for open pipeline / overdue unless requirements ask to include closed)
  const includeClosedExplicitly = /\b(include closed|all deals including closed|show closed)\b/i.test(
    requirements,
  );
  const shouldExcludeClosed = !includeClosedExplicitly && closedOptions.length > 0;

  // Determine sort column and direction
  let sortCol = roles.dateCol || roles.amountCol || roles.displayCol;
  let sortDir: "asc" | "desc" = "asc";
  const sortHint = `${sortOverride || ""} ${requirements}`.toLowerCase();
  if (roles.dateCol && /\b(close date|due date|date|chronological)\b/i.test(sortHint)) {
    sortCol = roles.dateCol;
    sortDir = /\b(desc|newest|latest)\b/i.test(sortHint) ? "desc" : "asc";
  } else if (roles.amountCol && /\b(amount|value|largest|highest)\b/i.test(sortHint)) {
    sortCol = roles.amountCol;
    sortDir = /\b(asc|smallest|lowest)\b/i.test(sortHint) ? "asc" : "desc";
  }

  const uniqueCols = (cols: Array<NormalizedColumn | undefined>): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of cols) {
      if (c && !seen.has(c.name)) {
        seen.add(c.name);
        out.push(c.name);
      }
    }
    return out;
  };

  const exclusionPhrase =
    shouldExcludeClosed && roles.stageCol
      ? buildExclusionPhrase(roles.stageCol.name, closedOptions)
      : "No rows are excluded.";

  const openStageSummary =
    shouldExcludeClosed && roles.stageCol && openOptions.length > 0
      ? `Include only open '${roles.stageCol.name}' values (${openOptions.map((o) => `'${o}'`).join(", ")}). ${exclusionPhrase}`
      : exclusionPhrase;

  if (patternId === "Overdue") {
    const dateCol = roles.dateCol || roles.displayCol;
    const groupCol = roles.ownerCol || roles.stageCol || roles.displayCol;
    const step1Cols = uniqueCols([roles.displayCol, dateCol, roles.stageCol]);
    const step2Cols = uniqueCols([
      roles.displayCol,
      roles.accountCol,
      groupCol,
      roles.stageCol,
      roles.amountCol,
      dateCol,
      roles.nextStepCol,
    ]);
    const step3Cols = uniqueCols([roles.displayCol, groupCol, dateCol, roles.stageCol]);

    const sortSummary = `grouped by '${groupCol.name}', sorted by '${dateCol.name}' ascending within each group`;

    return [
      {
        specName,
        step: 1,
        viewName,
        prompt: `${buildStep1Opening(
          schema.tableName,
          viewName,
          `Show overdue items where '${dateCol.name}' is before ${today} (${dateCol.name} < '${today}').`,
        )} ${openStageSummary}`,
        targetTable: schema.tableName,
        columnsUsed: step1Cols,
        acceptanceChecks: `View tab is named '${viewName}'; only rows with '${dateCol.name}' < '${today}' and open '${roles.stageCol?.name || "status"}' are shown.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 2,
        viewName,
        prompt: `${buildGroupSortPhrase(groupCol.name, dateCol.name, "asc")} For each row, ${ step2Cols
          .map((colName) => {
            const c = schema.columns.find((x) => x.name === colName)!;
            return describeColumnForPrompt(c);
          })
          .join(", ")}.`,
        targetTable: schema.tableName,
        columnsUsed: step2Cols,
        acceptanceChecks: `Rows are grouped by '${groupCol.name}' and sorted by '${dateCol.name}' ascending within each group.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 3,
        viewName,
        prompt: buildFinalStepPhrase({
          viewName,
          targetTable: schema.tableName,
          sortSummary,
          exclusionSummary: `${exclusionPhrase} Exclude rows where '${dateCol.name}' >= '${today}'.`,
        }),
        targetTable: schema.tableName,
        columnsUsed: step3Cols,
        acceptanceChecks: `View tab is named '${viewName}' (not 'AI view'), sort order is ${sortSummary}, and closed or future-dated rows are excluded.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
    ];
  }

  if (patternId === "PipelineByStage") {
    const groupCol = roles.stageCol || roles.ownerCol || roles.displayCol;
    const step1Cols = uniqueCols([roles.displayCol, groupCol, roles.amountCol]);
    const step2Cols = uniqueCols([
      roles.displayCol,
      roles.accountCol,
      roles.ownerCol,
      groupCol,
      roles.amountCol,
      roles.dateCol,
      roles.probCol,
      roles.nextStepCol,
    ]);
    const step3Cols = uniqueCols([roles.displayCol, groupCol, sortCol]);
    const sortSummary = `grouped by '${groupCol.name}', sorted by '${sortCol.name}' ${sortDir === "desc" ? "descending" : "ascending"} within each group`;

    return [
      {
        specName,
        step: 1,
        viewName,
        prompt: `${buildStep1Opening(
          schema.tableName,
          viewName,
          `Show the open pipeline organized by '${groupCol.name}'${roles.amountCol ? ` with '${roles.amountCol.name}' totals` : ""}.`,
        )} ${openStageSummary}`,
        targetTable: schema.tableName,
        columnsUsed: step1Cols,
        acceptanceChecks: `View tab is named '${viewName}'; open rows from '${schema.tableName}' are included and closed stages are excluded.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 2,
        viewName,
        prompt: `${buildGroupSortPhrase(groupCol.name, sortCol.name, sortDir)} Display ${step2Cols
          .map((n) => `'${n}'`)
          .join(", ")}${roles.amountCol ? ` and show the sum of '${roles.amountCol.name}' and row count for each '${groupCol.name}' group` : ""}.`,
        targetTable: schema.tableName,
        columnsUsed: step2Cols,
        acceptanceChecks: `Grouped by '${groupCol.name}' with '${sortCol.name}' ${sortDir} sort within each group.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 3,
        viewName,
        prompt: buildFinalStepPhrase({
          viewName,
          targetTable: schema.tableName,
          sortSummary,
          exclusionSummary: exclusionPhrase,
        }),
        targetTable: schema.tableName,
        columnsUsed: step3Cols,
        acceptanceChecks: `View tab is named '${viewName}' (not 'AI view'), sorted by '${sortCol.name}' within each '${groupCol.name}' group, with closed stages excluded.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
    ];
  }

  if (patternId === "KpiHeaderGroupedList") {
    const groupCol = roles.ownerCol || roles.stageCol || roles.displayCol;
    const step1Cols = uniqueCols([
      roles.displayCol,
      roles.stageCol,
      roles.amountCol,
      roles.probCol,
    ]);
    const step2Cols = uniqueCols([
      roles.displayCol,
      roles.accountCol,
      groupCol,
      roles.stageCol,
      roles.amountCol,
      roles.dateCol,
      roles.probCol,
      roles.nextStepCol,
    ]);
    const step3Cols = uniqueCols([roles.displayCol, groupCol, sortCol, roles.stageCol]);
    const sortSummary = `grouped by '${groupCol.name}', sorted by '${sortCol.name}' ${sortDir === "desc" ? "descending" : "ascending"} within each group`;

    return [
      {
        specName,
        step: 1,
        viewName,
        prompt: `${buildStep1Opening(
          schema.tableName,
          viewName,
          `Include a KPI header bar showing open row count${roles.amountCol ? `, total '${roles.amountCol.name}'` : ""}${roles.amountCol && roles.probCol ? `, and weighted pipeline ('${roles.amountCol.name}' * '${roles.probCol.name}')` : ""}.`,
        )} ${openStageSummary}`,
        targetTable: schema.tableName,
        columnsUsed: step1Cols,
        acceptanceChecks: `View tab is named '${viewName}'; KPI header displays open count and totals; closed stages are excluded.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 2,
        viewName,
        prompt: `${buildGroupSortPhrase(groupCol.name, sortCol.name, sortDir)} Show ${step2Cols
          .map((n) => `'${n}'`)
          .join(", ")} and show group subtotals for '${ groupCol.name }'.`,
        targetTable: schema.tableName,
        columnsUsed: step2Cols,
        acceptanceChecks: `Rows are grouped by '${groupCol.name}' and sorted by '${sortCol.name}' ${sortDir} within each group.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
      {
        specName,
        step: 3,
        viewName,
        prompt: buildFinalStepPhrase({
          viewName,
          targetTable: schema.tableName,
          sortSummary,
          exclusionSummary: exclusionPhrase,
        }),
        targetTable: schema.tableName,
        columnsUsed: step3Cols,
        acceptanceChecks: `View tab is named '${viewName}' (not 'AI view'), sorted by '${sortCol.name}' within each '${groupCol.name}' group, with closed stages left out.`,
        schemaHash: schema.schemaHash,
        patternId,
      },
    ];
  }

  // Default: OpenWorkByOwner
  const groupCol = roles.ownerCol || roles.stageCol || roles.displayCol;
  const step1Cols = uniqueCols([roles.displayCol, groupCol, roles.stageCol, roles.amountCol]);
  const step2Cols = uniqueCols([
    roles.displayCol,
    roles.accountCol,
    groupCol,
    roles.stageCol,
    roles.amountCol,
    roles.dateCol,
    roles.probCol,
    roles.nextStepCol,
  ]);
  const step3Cols = uniqueCols([roles.displayCol, groupCol, sortCol, roles.stageCol]);
  const sortSummary = `grouped by '${groupCol.name}', sorted by '${sortCol.name}' ${sortDir === "desc" ? "descending" : "ascending"} within each group`;

  return [
    {
      specName,
      step: 1,
      viewName,
      prompt: `${buildStep1Opening(
        schema.tableName,
        viewName,
        `Show open work grouped by '${groupCol.name}'${roles.amountCol ? ` with '${roles.amountCol.name}' totals per '${groupCol.name}' and overall` : ""}.`,
      )} ${openStageSummary}`,
      targetTable: schema.tableName,
      columnsUsed: step1Cols,
      acceptanceChecks: `View tab is named '${viewName}'; targets '${schema.tableName}'; excludes closed stages (${closedOptions.join(", ") || "none"}).`,
      schemaHash: schema.schemaHash,
      patternId,
    },
    {
      specName,
      step: 2,
      viewName,
      prompt: `${buildGroupSortPhrase(groupCol.name, sortCol.name, sortDir)} For each '${groupCol.name}' group, show row count${roles.amountCol ? ` and sum of '${roles.amountCol.name}'` : ""}, and display columns: ${step2Cols
        .map((n) => `'${n}'`)
        .join(", ")}.`,
      targetTable: schema.tableName,
      columnsUsed: step2Cols,
      acceptanceChecks: `Grouped by '${groupCol.name}' with count${roles.amountCol ? ` and '${roles.amountCol.name}' sum` : ""} per owner; rows sorted by '${sortCol.name}' ${sortDir}.`,
      schemaHash: schema.schemaHash,
      patternId,
    },
    {
      specName,
      step: 3,
      viewName,
      prompt: buildFinalStepPhrase({
        viewName,
        targetTable: schema.tableName,
        sortSummary,
        exclusionSummary: exclusionPhrase,
      }),
      targetTable: schema.tableName,
      columnsUsed: step3Cols,
      acceptanceChecks: `View tab is named '${viewName}' (not 'AI view'), sorted by '${sortCol.name}' ${sortDir} within each '${groupCol.name}' group, and excludes ${closedOptions.join(", ") || "closed rows"}.`,
      schemaHash: schema.schemaHash,
      patternId,
    },
  ];
}

/**
 * SuperView Proactive Intelligence: Zero-Prompt Schema-First View Recommender
 * Inspects a normalized Coda table schema and recommends high-value AI Views
 * before the maker writes a single word of requirements.
 */

import * as sdk from "@superhuman/plugins-sdk";
import { LayoutPatternId, resolveSchemaRoles } from "./kb/patterns";
import { partitionStageOptions } from "./kb/types";
import { parseSchemaInput } from "./lint";
import { NormalizedSchema, readSchemaFromCoda } from "./schema";

export interface ViewRecommendation {
  id: string;
  patternId: LayoutPatternId;
  suggestedViewName: string;
  rationale: string;
  matchedColumns: string[];
  sampleRequirements: string;
  defaultSort: string;
  exclusionSummary: string;
  confidence: number;
}

/**
 * Pure core function: inspects a NormalizedSchema and returns ranked ViewRecommendations.
 */
export function recommendViewsFromSchema(
  schemaInput: string | NormalizedSchema,
): ViewRecommendation[] {
  const schema = parseSchemaInput(schemaInput);
  const roles = resolveSchemaRoles(schema);
  const { openOptions, closedOptions } = partitionStageOptions(roles.stageCol);

  const tableName = schema.tableName || "Items";
  const exclusionSummary =
    roles.stageCol && closedOptions.length > 0
      ? `Exclude '${roles.stageCol.name}' in (${closedOptions.map((o) => `'${o}'`).join(", ")})`
      : "Include all active rows";

  const recommendations: ViewRecommendation[] = [];

  // 1. Open Work / Pipeline by Owner (when owner column exists)
  if (roles.ownerCol) {
    const matchedCols = [
      roles.displayCol.name,
      roles.ownerCol.name,
      roles.stageCol?.name,
      roles.amountCol?.name,
      roles.dateCol?.name,
    ].filter((c): c is string => Boolean(c));

    const sortCol = roles.dateCol?.name || roles.amountCol?.name || roles.displayCol.name;
    const sortDir = roles.dateCol ? "asc" : roles.amountCol ? "desc" : "asc";

    recommendations.push({
      id: "rec-open-by-owner",
      patternId: "OpenWorkByOwner",
      suggestedViewName: `Open ${tableName} by ${roles.ownerCol.name}`,
      rationale: `Detected '${roles.ownerCol.name}' (${roles.ownerCol.type})${
        roles.amountCol ? ` and '${roles.amountCol.name}' (${roles.amountCol.type})` : ""
      }${
        roles.stageCol
          ? ` with ${openOptions.length} open and ${closedOptions.length} closed '${roles.stageCol.name}' options`
          : ""
      }. Ideal for 1:1 workload and rep pipeline reviews.`,
      matchedColumns: matchedCols,
      sampleRequirements: `Open ${tableName.toLowerCase()} grouped by ${roles.ownerCol.name}${
        roles.amountCol ? ` with ${roles.amountCol.name} totals` : ""
      }, exclude closed items, sorted by ${sortCol} ${sortDir}.`,
      defaultSort: `${sortCol} ${sortDir}`,
      exclusionSummary,
      confidence: roles.stageCol && roles.amountCol ? 98 : 90,
    });
  }

  // 2. Pipeline by Stage (when stage/status select column exists)
  if (roles.stageCol) {
    const matchedCols = [
      roles.displayCol.name,
      roles.stageCol.name,
      roles.ownerCol?.name,
      roles.amountCol?.name,
      roles.dateCol?.name,
      roles.probCol?.name,
    ].filter((c): c is string => Boolean(c));

    const sortCol = roles.amountCol?.name || roles.dateCol?.name || roles.displayCol.name;
    const sortDir = roles.amountCol ? "desc" : "asc";

    recommendations.push({
      id: "rec-pipeline-by-stage",
      patternId: "PipelineByStage",
      suggestedViewName: `${tableName} Pipeline by ${roles.stageCol.name}`,
      rationale: `Detected '${roles.stageCol.name}' (${
        (roles.stageCol.options || []).length || "select"
      } options)${
        roles.amountCol ? ` and '${roles.amountCol.name}'` : ""
      }. Gives a funnel breakdown across active stages (${
        openOptions.slice(0, 4).join(", ") || "open stages"
      }).`,
      matchedColumns: matchedCols,
      sampleRequirements: `Open pipeline grouped by ${roles.stageCol.name}${
        roles.amountCol ? ` with ${roles.amountCol.name} subtotals per stage` : ""
      }, exclude closed stages, sorted by ${sortCol} ${sortDir}.`,
      defaultSort: `${sortCol} ${sortDir}`,
      exclusionSummary,
      confidence: openOptions.length >= 2 ? 95 : 85,
    });
  }

  // 3. Overdue / At-Risk Items (when a date column exists)
  if (roles.dateCol) {
    const groupCol = roles.ownerCol || roles.stageCol || roles.displayCol;
    const matchedCols = [
      roles.displayCol.name,
      roles.dateCol.name,
      groupCol.name,
      roles.stageCol?.name,
      roles.amountCol?.name,
      roles.nextStepCol?.name,
    ].filter((c, i, arr): c is string => Boolean(c) && arr.indexOf(c) === i);

    recommendations.push({
      id: "rec-overdue",
      patternId: "Overdue",
      suggestedViewName: `Overdue ${tableName}`,
      rationale: `Detected date column '${roles.dateCol.name}'${
        roles.stageCol ? ` and status column '${roles.stageCol.name}'` : ""
      }. Surfaces slipped open items where '${roles.dateCol.name}' is before today.`,
      matchedColumns: matchedCols,
      sampleRequirements: `Overdue open ${tableName.toLowerCase()} where ${
        roles.dateCol.name
      } is before today, grouped by ${groupCol.name}, sorted by ${roles.dateCol.name} asc.`,
      defaultSort: `${roles.dateCol.name} asc`,
      exclusionSummary: `${exclusionSummary}; exclude future-dated rows`,
      confidence: 92,
    });
  }

  // 4. Executive KPI Header + Grouped Breakdown (when amount or probability exists)
  if (roles.amountCol) {
    const groupCol = roles.ownerCol || roles.stageCol || roles.displayCol;
    const matchedCols = [
      roles.displayCol.name,
      roles.amountCol.name,
      roles.probCol?.name,
      groupCol.name,
      roles.stageCol?.name,
      roles.dateCol?.name,
    ].filter((c, i, arr): c is string => Boolean(c) && arr.indexOf(c) === i);

    const sortCol = roles.amountCol.name;
    recommendations.push({
      id: "rec-kpi-header",
      patternId: "KpiHeaderGroupedList",
      suggestedViewName: `${tableName} Executive KPI Summary`,
      rationale: `Detected numeric/currency metric '${roles.amountCol.name}'${
        roles.probCol ? ` and probability '${roles.probCol.name}' for weighted forecasting` : ""
      }. Pairs top-level KPI summary cards with a grouped list by '${groupCol.name}'.`,
      matchedColumns: matchedCols,
      sampleRequirements: `Executive KPI summary header showing open count, total ${
        roles.amountCol.name
      }${
        roles.probCol ? `, and weighted ${roles.amountCol.name}` : ""
      }, with open rows grouped by ${groupCol.name} sorted by ${sortCol} desc.`,
      defaultSort: `${sortCol} desc`,
      exclusionSummary,
      confidence: roles.probCol ? 96 : 88,
    });
  }

  // Fallback if table has minimal columns (e.g. only display column)
  if (recommendations.length === 0) {
    recommendations.push({
      id: "rec-default-list",
      patternId: "OpenWorkByOwner",
      suggestedViewName: `${tableName} Overview`,
      rationale: `Standard structured view over '${tableName}' using primary column '${roles.displayCol.name}'.`,
      matchedColumns: schema.columns.map((c) => c.name),
      sampleRequirements: `Show all active rows in ${tableName} sorted by ${roles.displayCol.name} asc.`,
      defaultSort: `${roles.displayCol.name} asc`,
      exclusionSummary,
      confidence: 75,
    });
  }

  return recommendations.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Pack wrapper for RecommendViews: accepts either a schema JSON string or a Coda table URL.
 */
export async function executeRecommendViews(
  context: sdk.ExecutionContext,
  schemaOrTableUrl: string,
): Promise<ViewRecommendation[]> {
  const trimmed = (schemaOrTableUrl || "").trim();
  if (trimmed.startsWith("{")) {
    return recommendViewsFromSchema(trimmed);
  }
  const schema = await readSchemaFromCoda(context, trimmed);
  return recommendViewsFromSchema(schema);
}

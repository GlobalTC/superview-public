/**
 * SuperView Core Drafter: DraftSpec and DraftChecks
 * Pure functions (`draftSpecFromSchema`, `draftChecksFromSchema`) + Coda Pack formula wrappers.
 */

import * as sdk from "@superhuman/plugins-sdk";
import { tryParseNormalizedIntent } from "./intent";
import { AcceptanceCheck, buildLiveQaScorecard, generateChecksForSpec, LiveQaScorecard } from "./kb/checks";
import {
  buildStepsForPattern,
  DraftedStep,
  resolveSchemaRoles,
  selectLayoutPattern,
} from "./kb/patterns";
import { parseSchemaInput } from "./lint";
import { NormalizedSchema, readSchemaFromCoda } from "./schema";
import { resolveToday } from "./dates";

export interface DraftSpecOptions {
  schema: NormalizedSchema;
  requirements: string;
  viewName: string;
  specName?: string;
  sort?: string;
  today?: string;
}

/**
 * Pure core function: drafts ordered spec steps from a normalized schema and requirements.
 * Supports both raw natural-language requirements AND normalized JSON intent emitted by Coda AI.
 */
export function draftSpecFromSchema(options: DraftSpecOptions): DraftedStep[] {
  const {
    schema,
    requirements,
    viewName,
    specName,
    sort,
  } = options;
  const today = resolveToday(options.today);

  const normalizedIntent = tryParseNormalizedIntent(requirements || "");

  const trimmedViewName = (viewName || normalizedIntent?.viewName || "").trim();
  if (!trimmedViewName) {
    throw new Error("viewName is required to draft a SuperView spec.");
  }

  const resolvedSpecName =
    (specName || "").trim() || `${schema.tableName} — ${trimmedViewName}`;

  const effectiveRequirements = normalizedIntent
    ? [
        normalizedIntent.requirementsSummary || "",
        normalizedIntent.includeClosed ? "include closed" : "open items only",
      ]
        .filter(Boolean)
        .join(" ")
    : requirements || "";

  const effectiveSort =
    sort ||
    (normalizedIntent?.sortByColumn
      ? `${normalizedIntent.sortByColumn} ${normalizedIntent.sortDirection || "asc"}`
      : undefined);

  const roles = resolveSchemaRoles(schema);
  const patternId =
    normalizedIntent?.patternId ||
    selectLayoutPattern(effectiveRequirements, trimmedViewName, roles);

  return buildStepsForPattern(patternId, {
    schema,
    requirements: effectiveRequirements,
    viewName: trimmedViewName,
    specName: resolvedSpecName,
    sortOverride: effectiveSort,
    today,
  });
}

export function parseStepsInput(stepsInput: string | DraftedStep[]): DraftedStep[] {
  if (Array.isArray(stepsInput)) {
    return stepsInput;
  }
  if (typeof stepsInput === "string") {
    const trimmed = stepsInput.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && Array.isArray(parsed.steps)) {
      return parsed.steps;
    }
  }
  throw new Error("Invalid steps input: expected JSON array of step objects.");
}

/**
 * Pure core function: generates acceptance checks for a drafted spec against a normalized schema.
 */
export function draftChecksFromSchema(
  stepsInput: string | DraftedStep[],
  schema: NormalizedSchema,
  today?: string,
): AcceptanceCheck[] {
  const steps = parseStepsInput(stepsInput);
  return generateChecksForSpec(steps, schema, resolveToday(today));
}

/**
 * Pack formula wrapper for DraftSpec.
 */
export async function executeDraftSpec(
  context: sdk.ExecutionContext,
  tableUrl: string,
  requirements: string,
  viewName: string,
  specName?: string,
  sort?: string,
): Promise<DraftedStep[]> {
  const schema = await readSchemaFromCoda(context, tableUrl);
  return draftSpecFromSchema({
    schema,
    requirements,
    viewName,
    specName,
    sort,
    today: resolveToday(undefined, context.timezone),
  });
}

/**
 * Pack formula wrapper for DraftChecks.
 */
export async function executeDraftChecks(
  context: sdk.ExecutionContext,
  stepsJson: string,
  tableUrl: string,
): Promise<AcceptanceCheck[]> {
  const schema = await readSchemaFromCoda(context, tableUrl);
  return draftChecksFromSchema(stepsJson, schema, resolveToday(undefined, context.timezone));
}

/**
 * Pure core function: evaluates a LiveQaScorecard against a schema (with sampleRows).
 */
export function evaluateChecksFromSchema(
  stepsInput: string | DraftedStep[],
  schemaInput: string | NormalizedSchema,
  today?: string,
): LiveQaScorecard {
  const steps = parseStepsInput(stepsInput);
  const schema = parseSchemaInput(schemaInput);
  return buildLiveQaScorecard(steps, schema, resolveToday(today));
}

/**
 * Pack formula wrapper for EvaluateChecks: accepts either a schema JSON string or a Coda table URL.
 */
export async function executeEvaluateChecks(
  context: sdk.ExecutionContext,
  stepsJson: string,
  schemaOrTableUrl: string,
  today?: string,
): Promise<LiveQaScorecard> {
  const trimmed = (schemaOrTableUrl || "").trim();
  const schema = trimmed.startsWith("{")
    ? parseSchemaInput(trimmed)
    : await readSchemaFromCoda(context, trimmed);
  return evaluateChecksFromSchema(stepsJson, schema, resolveToday(today, context.timezone));
}

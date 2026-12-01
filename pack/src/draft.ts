/**
 * SuperView Core Drafter: DraftSpec and DraftChecks
 * Pure functions (`draftSpecFromSchema`, `draftChecksFromSchema`) + Coda Pack formula wrappers.
 */

import * as sdk from "@codahq/packs-sdk";
import { AcceptanceCheck, generateChecksForSpec } from "./kb/checks";
import {
  buildStepsForPattern,
  DraftedStep,
  resolveSchemaRoles,
  selectLayoutPattern,
} from "./kb/patterns";
import { NormalizedSchema, readSchemaFromCoda } from "./schema";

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
 */
export function draftSpecFromSchema(options: DraftSpecOptions): DraftedStep[] {
  const {
    schema,
    requirements,
    viewName,
    specName,
    sort,
    today = "2026-11-16",
  } = options;

  const trimmedViewName = (viewName || "").trim();
  if (!trimmedViewName) {
    throw new Error("viewName is required to draft a SuperView spec.");
  }

  const resolvedSpecName =
    (specName || "").trim() || `${schema.tableName} — ${trimmedViewName}`;

  const roles = resolveSchemaRoles(schema);
  const patternId = selectLayoutPattern(requirements || "", trimmedViewName, roles);

  return buildStepsForPattern(patternId, {
    schema,
    requirements: requirements || "",
    viewName: trimmedViewName,
    specName: resolvedSpecName,
    sortOverride: sort,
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
  today = "2026-11-16",
): AcceptanceCheck[] {
  const steps = parseStepsInput(stepsInput);
  return generateChecksForSpec(steps, schema, today);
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
  return draftChecksFromSchema(stepsJson, schema);
}

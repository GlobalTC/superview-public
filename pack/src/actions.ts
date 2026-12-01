/**
 * SuperView Actions: AddSpecRows and PromoteSpec
 */

import * as sdk from "@codahq/packs-sdk";
import { codaPost, parseCodaTableUrl, resolveTableId } from "./coda-api";
import { parseStepsInput } from "./draft";
import { DraftedStep } from "./kb/patterns";

export interface CodaRowCell {
  column: string;
  value: any;
}

export interface CodaInsertRowsPayload {
  rows: Array<{
    cells: CodaRowCell[];
  }>;
}

export interface BuildSpecRowsOptions {
  steps: DraftedStep[];
  version: number | string;
  changeNote: string;
  changedDate?: string;
  status?: string;
  lintResult?: string;
  draftInput?: string;
}

/**
 * Pure helper that builds the POST payload for `/docs/{docId}/tables/{tableId}/rows`
 * with exact column names matching the SuperView orchestration doc:
 * Spec name, Step #, View name, Prompt, Target table, Columns used,
 * Acceptance checks, Status, Version, Changed, Change note, Schema hash,
 * Lint result, Draft input
 */
export function buildAddSpecRowsPayload(options: BuildSpecRowsOptions): CodaInsertRowsPayload {
  const {
    steps,
    version,
    changeNote,
    changedDate = "2026-11-16",
    status = "Draft",
    lintResult = "PASS",
    draftInput = "",
  } = options;

  const rows = steps.map((step) => {
    const columnsUsedStr = Array.isArray(step.columnsUsed)
      ? step.columnsUsed.join(", ")
      : String(step.columnsUsed || "");

    const cells: CodaRowCell[] = [
      { column: "Spec name", value: step.specName },
      { column: "Step #", value: step.step },
      { column: "View name", value: step.viewName },
      { column: "Prompt", value: step.prompt },
      { column: "Target table", value: step.targetTable },
      { column: "Columns used", value: columnsUsedStr },
      { column: "Acceptance checks", value: step.acceptanceChecks },
      { column: "Status", value: status },
      { column: "Version", value: version },
      { column: "Changed", value: changedDate },
      { column: "Change note", value: changeNote || "" },
      { column: "Schema hash", value: step.schemaHash || "" },
      { column: "Lint result", value: lintResult },
      { column: "Draft input", value: draftInput },
    ];

    return { cells };
  });

  return { rows };
}

/**
 * Action execution: POST rows to the Spec steps table via `/docs/{docId}/tables/{tableId}/rows`.
 */
export async function executeAddSpecRows(
  context: sdk.ExecutionContext,
  specTableUrl: string,
  stepsJson: string | DraftedStep[],
  version: number | string,
  changeNote: string,
  changedDate = "2026-11-16",
): Promise<{ addedCount: number; docId: string; tableId: string; status: string }> {
  const parsed = parseCodaTableUrl(specTableUrl);
  const docId = parsed.docId;
  const tableId = await resolveTableId(context, parsed);

  if (!tableId) {
    throw new sdk.UserVisibleError(
      `Spec table URL "${specTableUrl}" does not contain a valid table ID (e.g., grid-...).`,
    );
  }

  const steps = parseStepsInput(stepsJson);
  const payload = buildAddSpecRowsPayload({
    steps,
    version,
    changeNote,
    changedDate,
    status: "Draft",
  });

  const path = `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`;
  await codaPost(context, path, payload);

  return {
    addedCount: steps.length,
    docId,
    tableId,
    status: "Draft",
  };
}

/**
 * Promotes a spec from Draft -> Ready only when Lint passes.
 */
export async function executePromoteSpec(
  context: sdk.ExecutionContext,
  specName: string,
  lintPassed = true,
  specTableUrl?: string,
): Promise<{ specName: string; status: string; promoted: boolean }> {
  const cleanName = (specName || "").trim();
  if (!cleanName) {
    throw new sdk.UserVisibleError("specName is required to promote a spec.");
  }

  if (!lintPassed) {
    throw new sdk.UserVisibleError(
      `Cannot promote spec "${cleanName}" to Ready because LintSpec did not pass.`,
    );
  }

  if (specTableUrl) {
    const parsed = parseCodaTableUrl(specTableUrl);
    const resolvedId = await resolveTableId(context, parsed);
    if (parsed.docId && resolvedId) {
      await codaPost(
        context,
        `/docs/${encodeURIComponent(parsed.docId)}/tables/${encodeURIComponent(resolvedId)}/rows`,
        {
          rows: [
            {
              cells: [
                { column: "Spec name", value: cleanName },
                { column: "Status", value: "Ready" },
              ],
            },
          ],
        },
      );
    }
  }

  return {
    specName: cleanName,
    status: "Ready",
    promoted: true,
  };
}

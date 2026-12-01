/**
 * SuperView Actions: AddSpecRows and PromoteSpec
 */

import * as sdk from "@superhuman/plugins-sdk";
import { codaGet, codaPost, codaPut, ParsedCodaTableUrl, parseCodaTableUrl, resolveTableId } from "./coda-api";
import { resolveToday } from "./dates";
import { parseStepsInput } from "./draft";
import { DraftedStep } from "./kb/patterns";
import { LintResult, lintSpecAgainstSchema } from "./lint";
import { NormalizedSchema, readSchemaForParsed } from "./schema";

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
  /** The real lint outcome text (see formatLintResult). Required: there is no default "PASS". */
  lintResult: string;
  changedDate?: string;
  status?: string;
  draftInput?: string;
}

/** Text written to the Lint result column. Starts with PASS only when LintSpec passed. */
export function formatLintResult(lint: LintResult): string {
  if (lint.pass) {
    return lint.warnings.length > 0
      ? `PASS with ${lint.warnings.length} warning(s): ${lint.warnings.join(" | ")}`
      : "PASS";
  }
  const warn = lint.warnings.length > 0 ? ` Warnings: ${lint.warnings.join(" | ")}` : "";
  return `FAIL: ${lint.errors.join(" | ")}${warn}`;
}

export function lintResultPassed(text: any): boolean {
  return typeof text === "string" && /^PASS\b/.test(text.trim());
}

/**
 * Lints steps against the target schema and adds a drift warning when a step's schema hash
 * no longer matches the live table.
 */
export function lintForAddSpecRows(steps: DraftedStep[], schema: NormalizedSchema): LintResult {
  const lint = lintSpecAgainstSchema(steps, schema);
  const stale = steps.filter((s) => s.schemaHash && s.schemaHash !== schema.schemaHash).map((s) => s.step);
  const warnings = [...lint.warnings];
  if (stale.length > 0) {
    warnings.push(
      `Schema hash changed since drafting (step ${stale.join(", ")}): drafted against a different version of '${schema.tableName}'. Run DiffSchemas/HealSpec or redraft.`,
    );
  }
  return { ...lint, warnings };
}

/**
 * Pure helper that builds the POST payload for `/docs/{docId}/tables/{tableId}/rows`
 * with exact column names matching the SuperView orchestration doc:
 * Spec name, Step #, View name, Prompt, Target table, Columns used,
 * Acceptance checks, Status, Version, Changed, Change note, Schema hash,
 * Lint result, Draft input
 */
export function buildAddSpecRowsPayload(options: BuildSpecRowsOptions): CodaInsertRowsPayload {
  const { steps, version, changeNote, status = "Draft", lintResult, draftInput = "" } = options;
  if (typeof lintResult !== "string" || !lintResult.trim()) {
    throw new Error("lintResult is required (run LintSpec first); AddSpecRows never assumes PASS.");
  }
  const changedDate = resolveToday(options.changedDate);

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

async function resolveSpecTable(
  context: sdk.ExecutionContext,
  specTableUrl: string,
): Promise<{ docId: string; tableId: string }> {
  const parsed = parseCodaTableUrl(specTableUrl, context.invocationLocation?.docId);
  const tableId = await resolveTableId(context, parsed);
  if (!tableId) {
    throw new sdk.UserVisibleError(
      `Spec table URL "${specTableUrl}" does not contain a valid table ID (e.g., grid-...).`,
    );
  }
  return { docId: parsed.docId, tableId };
}

/**
 * Action execution: lint the steps against the live target table, then POST rows to the
 * Spec steps table with the real Lint result.
 *
 * The target table comes from `targetTableUrl` when given; otherwise the Pack looks for a table
 * named like the steps' Target table in the Spec table's doc. If neither works, rows are still
 * written as Draft but Lint result says "NOT RUN" (never PASS), so PromoteSpec will refuse them.
 */
export async function executeAddSpecRows(
  context: sdk.ExecutionContext,
  specTableUrl: string,
  stepsJson: string | DraftedStep[],
  version: number | string,
  changeNote: string,
  targetTableUrl?: string,
  changedDate?: string,
): Promise<{ addedCount: number; docId: string; tableId: string; status: string; lintResult: string; lintPass: boolean }> {
  const { docId, tableId } = await resolveSpecTable(context, specTableUrl);
  const steps = parseStepsInput(stepsJson);
  if (steps.length === 0) {
    throw new sdk.UserVisibleError("stepsJson contains no steps.");
  }

  let lintResult: string;
  let lintPass = false;
  try {
    let parsedTarget: ParsedCodaTableUrl;
    if (targetTableUrl && targetTableUrl.trim()) {
      parsedTarget = parseCodaTableUrl(targetTableUrl, context.invocationLocation?.docId);
    } else {
      const targetName = (steps[0].targetTable || "").trim();
      if (!targetName) throw new Error("steps have no Target table and no targetTableUrl was given");
      parsedTarget = { docId, tableNameHint: targetName, rawUrl: targetName };
    }
    const schema = await readSchemaForParsed(context, parsedTarget);
    const lint = lintForAddSpecRows(steps, schema);
    lintPass = lint.pass;
    lintResult = formatLintResult(lint);
  } catch (err: any) {
    lintResult = `NOT RUN: couldn't read the target table to lint (${err?.message || String(err)}). Pass targetTableUrl and run AddSpecRows again.`;
  }

  const payload = buildAddSpecRowsPayload({
    steps,
    version,
    changeNote,
    changedDate: resolveToday(changedDate, context.timezone),
    status: "Draft",
    lintResult,
  });

  const path = `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`;
  await codaPost(context, path, payload);

  return {
    addedCount: steps.length,
    docId,
    tableId,
    status: "Draft",
    lintResult,
    lintPass,
  };
}

export interface SpecRow {
  id: string;
  values: Record<string, any>;
}

async function readSpecRows(
  context: sdk.ExecutionContext,
  docId: string,
  tableId: string,
  specName: string,
): Promise<SpecRow[]> {
  const rows: SpecRow[] = [];
  let pageToken: string | undefined;
  do {
    const res = await codaGet<{ items: SpecRow[]; nextPageToken?: string }>(
      context,
      `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`,
      {
        query: `${JSON.stringify("Spec name")}:${JSON.stringify(specName)}`,
        useColumnNames: true,
        valueFormat: "simple",
        limit: 200,
        pageToken,
      },
    );
    rows.push(...(res?.items || []));
    pageToken = res?.nextPageToken;
  } while (pageToken);
  // The API query is an exact match, but filter again in case a doc returns extra rows.
  return rows.filter((r) => String(r.values?.["Spec name"] ?? "").trim() === specName);
}

function versionNumber(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function stepNumber(r: SpecRow): number {
  const n = Number(r.values?.["Step #"]);
  return Number.isFinite(n) ? n : 0;
}

/** Plain-text snapshot of one version's steps, in step order. */
export function buildSnapshot(rows: SpecRow[]): string {
  return [...rows]
    .sort((a, b) => stepNumber(a) - stepNumber(b))
    .map((r) => {
      const cols = r.values?.["Columns used"] ? ` [columns: ${r.values["Columns used"]}]` : "";
      return `Step ${stepNumber(r)}: ${String(r.values?.["Prompt"] ?? "").trim()}${cols}`;
    })
    .join("\n");
}

/** Step-level diff between two snapshots' rows. */
export function diffVersions(previous: SpecRow[] | undefined, current: SpecRow[]): string {
  if (!previous || previous.length === 0) return "First version.";
  const prev = new Map(previous.map((r) => [stepNumber(r), String(r.values?.["Prompt"] ?? "").trim()]));
  const cur = new Map(current.map((r) => [stepNumber(r), String(r.values?.["Prompt"] ?? "").trim()]));
  const changes: string[] = [];
  for (const [n, prompt] of cur) {
    if (!prev.has(n)) changes.push(`Added step ${n}.`);
    else if (prev.get(n) !== prompt) changes.push(`Changed step ${n}.`);
  }
  for (const n of prev.keys()) {
    if (!cur.has(n)) changes.push(`Removed step ${n}.`);
  }
  return changes.length > 0 ? changes.sort().join(" ") : "No step changes.";
}

export interface PromoteResult {
  specName: string;
  version: number;
  status: string;
  promoted: boolean;
  updatedRows: number;
  snapshotWritten: boolean;
}

/**
 * Promotes the latest version of a spec from Draft to Ready.
 *
 * Gate: every step row of that version must carry a Lint result that starts with PASS (written by
 * AddSpecRows from a real LintSpec run). `lintPassed` can only block promotion (false); it can no
 * longer override a missing or failing lint, and it has no default.
 *
 * Effects: writes a snapshot row to the Spec versions table (Spec name, Version, Snapshot,
 * Diff vs previous, Date), then sets Status = Ready on each of that version's step rows.
 */
export async function executePromoteSpec(
  context: sdk.ExecutionContext,
  specName: string,
  lintPassed?: boolean,
  specTableUrl?: string,
  versionsTableUrl?: string,
): Promise<PromoteResult> {
  const cleanName = (specName || "").trim();
  if (!cleanName) {
    throw new sdk.UserVisibleError("specName is required to promote a spec.");
  }
  if (lintPassed === false) {
    throw new sdk.UserVisibleError(
      `Cannot promote spec "${cleanName}" to Ready because LintSpec did not pass.`,
    );
  }
  if (!specTableUrl || !specTableUrl.trim()) {
    throw new sdk.UserVisibleError(
      "specTableUrl is required: PromoteSpec checks each step's Lint result and updates the step rows in that table.",
    );
  }

  const { docId, tableId } = await resolveSpecTable(context, specTableUrl);
  const rows = (await readSpecRows(context, docId, tableId, cleanName)).filter(
    (r) => String(r.values?.["Status"] ?? "") !== "Retired",
  );
  if (rows.length === 0) {
    throw new sdk.UserVisibleError(`No step rows found for spec "${cleanName}" in the Spec steps table.`);
  }

  const versions = Array.from(new Set(rows.map((r) => versionNumber(r.values?.["Version"])).filter((v) => !isNaN(v)))).sort(
    (a, b) => a - b,
  );
  if (versions.length === 0) {
    throw new sdk.UserVisibleError(`Spec "${cleanName}" has no Version on its step rows.`);
  }
  const latest = versions[versions.length - 1];
  const current = rows.filter((r) => versionNumber(r.values?.["Version"]) === latest);
  const previousVersion = versions.length > 1 ? versions[versions.length - 2] : undefined;
  const previous =
    previousVersion === undefined ? undefined : rows.filter((r) => versionNumber(r.values?.["Version"]) === previousVersion);

  const failing = current.filter((r) => !lintResultPassed(r.values?.["Lint result"]));
  if (failing.length > 0) {
    const detail = failing
      .map((r) => `step ${stepNumber(r)}: ${String(r.values?.["Lint result"] ?? "(blank)").slice(0, 200)}`)
      .join("; ");
    throw new sdk.UserVisibleError(
      `Cannot promote "${cleanName}" v${latest}: lint has not passed on every step (${detail}). Fix the spec and add it again with AddSpecRows.`,
    );
  }

  // Resolve the Spec versions table before changing anything.
  const versionsParsed: ParsedCodaTableUrl =
    versionsTableUrl && versionsTableUrl.trim()
      ? parseCodaTableUrl(versionsTableUrl, context.invocationLocation?.docId)
      : { docId, tableNameHint: "Spec versions", rawUrl: "Spec versions" };
  let versionsTableId: string | undefined;
  try {
    versionsTableId = await resolveTableId(context, versionsParsed);
  } catch {
    versionsTableId = undefined;
  }
  if (!versionsTableId) {
    throw new sdk.UserVisibleError(
      `Couldn't find a "Spec versions" table. Add one (Spec name, Version, Snapshot, Diff vs previous, Date) or pass versionsTableUrl. Nothing was promoted.`,
    );
  }

  const today = resolveToday(undefined, context.timezone);
  await codaPost(
    context,
    `/docs/${encodeURIComponent(versionsParsed.docId)}/tables/${encodeURIComponent(versionsTableId)}/rows`,
    {
      rows: [
        {
          cells: [
            { column: "Spec name", value: cleanName },
            { column: "Version", value: latest },
            { column: "Snapshot", value: buildSnapshot(current) },
            { column: "Diff vs previous", value: diffVersions(previous, current) },
            { column: "Date", value: today },
          ],
        },
      ],
    },
  );

  for (const row of current) {
    await codaPut(
      context,
      `/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(row.id)}`,
      { row: { cells: [{ column: "Status", value: "Ready" }] } },
    );
  }

  return {
    specName: cleanName,
    version: latest,
    status: "Ready",
    promoted: true,
    updatedRows: current.length,
    snapshotWritten: true,
  };
}

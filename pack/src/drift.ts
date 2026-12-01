/**
 * SuperView Active Drift Auto-Remediation: DiffSchemas & HealSpec
 * Detects structural and option-level drift between two NormalizedSchemas
 * and automatically heals existing Spec steps to match the new schema.
 */

import { parseStepsInput } from "./draft";
import { DraftedStep } from "./kb/patterns";
import { lintSpecAgainstSchema, parseSchemaInput } from "./lint";
import { NormalizedColumn, NormalizedSchema } from "./schema";

export interface ColumnRename {
  columnId: string;
  from: string;
  to: string;
}

export interface ColumnTypeChange {
  column: string;
  fromType: string;
  toType: string;
}

export interface OptionRename {
  from: string;
  to: string;
}

export interface ColumnOptionDiff {
  column: string;
  addedOptions: string[];
  removedOptions: string[];
  renamedOptions: OptionRename[];
}

export interface SchemaDiff {
  hashChanged: boolean;
  oldHash: string;
  newHash: string;
  summary: string;
  addedColumns: string[];
  removedColumns: string[];
  renamedColumns: ColumnRename[];
  typeChanges: ColumnTypeChange[];
  optionChanges: ColumnOptionDiff[];
  autoHealable: boolean;
}

export interface HealedSpecResult {
  healed: boolean;
  newSchemaHash: string;
  changeSummary: string;
  lintPass: boolean;
  lintErrors: string[];
  steps: DraftedStep[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function diffOptionsForColumn(oldOpts: string[] = [], newOpts: string[] = []): {
  addedOptions: string[];
  removedOptions: string[];
  renamedOptions: OptionRename[];
} {
  const oldSet = new Set(oldOpts);
  const newSet = new Set(newOpts);

  const rawRemoved = oldOpts.filter((o) => !newSet.has(o));
  const rawAdded = newOpts.filter((o) => !oldSet.has(o));

  const renamedOptions: OptionRename[] = [];
  const pairedRemoved = new Set<string>();
  const pairedAdded = new Set<string>();

  // Pair removed -> added options when count matches or tokens overlap (e.g. "Closed" -> "Closed Lost")
  for (const rem of rawRemoved) {
    const remLower = rem.toLowerCase();
    const candidate = rawAdded.find(
      (add) =>
        !pairedAdded.has(add) &&
        (add.toLowerCase().includes(remLower) || remLower.includes(add.toLowerCase())),
    );
    if (candidate) {
      renamedOptions.push({ from: rem, to: candidate });
      pairedRemoved.add(rem);
      pairedAdded.add(candidate);
    }
  }

  // If exactly 1 removed and 1 added remain unpaired, pair them as a direct rename
  const remainingRemoved = rawRemoved.filter((r) => !pairedRemoved.has(r));
  const remainingAdded = rawAdded.filter((a) => !pairedAdded.has(a));
  if (remainingRemoved.length === 1 && remainingAdded.length === 1) {
    renamedOptions.push({ from: remainingRemoved[0], to: remainingAdded[0] });
    pairedRemoved.add(remainingRemoved[0]);
    pairedAdded.add(remainingAdded[0]);
  }

  return {
    addedOptions: rawAdded.filter((a) => !pairedAdded.has(a)),
    removedOptions: rawRemoved.filter((r) => !pairedRemoved.has(r)),
    renamedOptions,
  };
}

/**
 * Pure core function: computes a detailed structural and option-level diff between two schemas.
 */
export function diffSchemas(
  oldSchemaInput: string | NormalizedSchema,
  newSchemaInput: string | NormalizedSchema,
): SchemaDiff {
  const oldSchema = parseSchemaInput(oldSchemaInput);
  const newSchema = parseSchemaInput(newSchemaInput);

  const oldColsById = new Map<string, NormalizedColumn>();
  const oldColsByName = new Map<string, NormalizedColumn>();
  for (const c of oldSchema.columns || []) {
    if (c.id) oldColsById.set(c.id, c);
    oldColsByName.set(c.name, c);
  }

  const newColsById = new Map<string, NormalizedColumn>();
  const newColsByName = new Map<string, NormalizedColumn>();
  for (const c of newSchema.columns || []) {
    if (c.id) newColsById.set(c.id, c);
    newColsByName.set(c.name, c);
  }

  const renamedColumns: ColumnRename[] = [];
  const typeChanges: ColumnTypeChange[] = [];
  const optionChanges: ColumnOptionDiff[] = [];
  const matchedOldNames = new Set<string>();
  const matchedNewNames = new Set<string>();

  // 1. Match by column ID first (canonical Coda column rename detection)
  for (const [id, oldCol] of oldColsById.entries()) {
    const newCol = newColsById.get(id);
    if (newCol) {
      matchedOldNames.add(oldCol.name);
      matchedNewNames.add(newCol.name);
      if (oldCol.name !== newCol.name) {
        renamedColumns.push({
          columnId: id,
          from: oldCol.name,
          to: newCol.name,
        });
      }
      if (oldCol.type !== newCol.type) {
        typeChanges.push({
          column: newCol.name,
          fromType: oldCol.type,
          toType: newCol.type,
        });
      }
      if ((oldCol.options?.length || 0) > 0 || (newCol.options?.length || 0) > 0) {
        const optDiff = diffOptionsForColumn(oldCol.options, newCol.options);
        if (
          optDiff.addedOptions.length > 0 ||
          optDiff.removedOptions.length > 0 ||
          optDiff.renamedOptions.length > 0
        ) {
          optionChanges.push({
            column: newCol.name,
            ...optDiff,
          });
        }
      }
    }
  }

  // 2. Match any remaining columns by exact name (when IDs changed or were synthetic)
  for (const oldCol of oldSchema.columns || []) {
    if (matchedOldNames.has(oldCol.name)) continue;
    const newCol = newColsByName.get(oldCol.name);
    if (newCol && !matchedNewNames.has(newCol.name)) {
      matchedOldNames.add(oldCol.name);
      matchedNewNames.add(newCol.name);
      if (oldCol.type !== newCol.type) {
        typeChanges.push({
          column: newCol.name,
          fromType: oldCol.type,
          toType: newCol.type,
        });
      }
      if ((oldCol.options?.length || 0) > 0 || (newCol.options?.length || 0) > 0) {
        const optDiff = diffOptionsForColumn(oldCol.options, newCol.options);
        if (
          optDiff.addedOptions.length > 0 ||
          optDiff.removedOptions.length > 0 ||
          optDiff.renamedOptions.length > 0
        ) {
          optionChanges.push({
            column: newCol.name,
            ...optDiff,
          });
        }
      }
    }
  }

  // 3. Heuristic pairing for remaining unmatched columns of the same type
  const unmatchedOld = (oldSchema.columns || []).filter((c) => !matchedOldNames.has(c.name));
  const unmatchedNew = (newSchema.columns || []).filter((c) => !matchedNewNames.has(c.name));

  for (const oldCol of unmatchedOld) {
    const sameTypeCandidates = unmatchedNew.filter(
      (n) => !matchedNewNames.has(n.name) && n.type === oldCol.type,
    );
    if (sameTypeCandidates.length === 1) {
      const target = sameTypeCandidates[0];
      matchedOldNames.add(oldCol.name);
      matchedNewNames.add(target.name);
      renamedColumns.push({
        columnId: target.id || oldCol.id,
        from: oldCol.name,
        to: target.name,
      });
      if ((oldCol.options?.length || 0) > 0 || (target.options?.length || 0) > 0) {
        const optDiff = diffOptionsForColumn(oldCol.options, target.options);
        if (
          optDiff.addedOptions.length > 0 ||
          optDiff.removedOptions.length > 0 ||
          optDiff.renamedOptions.length > 0
        ) {
          optionChanges.push({
            column: target.name,
            ...optDiff,
          });
        }
      }
    }
  }

  const removedColumns = (oldSchema.columns || [])
    .filter((c) => !matchedOldNames.has(c.name))
    .map((c) => c.name);
  const addedColumns = (newSchema.columns || [])
    .filter((c) => !matchedNewNames.has(c.name))
    .map((c) => c.name);

  const hashChanged =
    oldSchema.schemaHash !== newSchema.schemaHash ||
    renamedColumns.length > 0 ||
    addedColumns.length > 0 ||
    removedColumns.length > 0 ||
    typeChanges.length > 0 ||
    optionChanges.length > 0;

  const summaryParts: string[] = [];
  if (renamedColumns.length > 0) {
    summaryParts.push(
      `Renamed columns: ${renamedColumns.map((r) => `'${r.from}' -> '${r.to}'`).join(", ")}`,
    );
  }
  if (addedColumns.length > 0) {
    summaryParts.push(`Added columns: ${addedColumns.map((c) => `'${c}'`).join(", ")}`);
  }
  if (removedColumns.length > 0) {
    summaryParts.push(`Removed columns: ${removedColumns.map((c) => `'${c}'`).join(", ")}`);
  }
  if (typeChanges.length > 0) {
    summaryParts.push(
      `Type changes: ${typeChanges.map((t) => `'${t.column}' (${t.fromType} -> ${t.toType})`).join(", ")}`,
    );
  }
  if (optionChanges.length > 0) {
    summaryParts.push(
      `Option changes in: ${optionChanges.map((o) => `'${o.column}'`).join(", ")}`,
    );
  }

  const summary =
    summaryParts.length > 0 ? summaryParts.join("; ") : "No structural or option drift detected.";

  const autoHealable = removedColumns.length === 0;

  return {
    hashChanged,
    oldHash: oldSchema.schemaHash,
    newHash: newSchema.schemaHash,
    summary,
    addedColumns,
    removedColumns,
    renamedColumns,
    typeChanges,
    optionChanges,
    autoHealable,
  };
}

/**
 * Pure core function: heals existing drafted spec steps against a new schema
 * by applying column renames, option renames, and updating the schemaHash,
 * then validating the healed steps with LintSpec.
 */
export function healSpecSteps(
  stepsInput: string | DraftedStep[],
  oldSchemaInput: string | NormalizedSchema,
  newSchemaInput: string | NormalizedSchema,
): HealedSpecResult {
  const steps = parseStepsInput(stepsInput);
  const oldSchema = parseSchemaInput(oldSchemaInput);
  const newSchema = parseSchemaInput(newSchemaInput);
  const diff = diffSchemas(oldSchema, newSchema);

  const renameMap = new Map<string, string>();
  for (const r of diff.renamedColumns) {
    renameMap.set(r.from, r.to);
  }

  const replaceTextTokens = (text: string, viewName?: string): string => {
    let updated = text;
    // 1. Replace renamed columns in single quotes, double quotes, or brackets
    for (const { from, to } of diff.renamedColumns) {
      const escapedFrom = escapeRegExp(from);
      updated = updated.replace(new RegExp(`'${escapedFrom}'`, "g"), `'${to}'`);
      updated = updated.replace(new RegExp(`"${escapedFrom}"`, "g"), `"${to}"`);
      updated = updated.replace(new RegExp(`\\[${escapedFrom}\\]`, "g"), `[${to}]`);
    }

    // 2. Replace renamed select options in quotes
    for (const optChange of diff.optionChanges) {
      for (const { from, to } of optChange.renamedOptions) {
        const escapedOpt = escapeRegExp(from);
        updated = updated.replace(new RegExp(`'${escapedOpt}'`, "g"), `'${to}'`);
        updated = updated.replace(new RegExp(`"${escapedOpt}"`, "g"), `"${to}"`);
      }
    }

    // 3. Replace table name if renamed (unless table name equals viewName)
    if (
      oldSchema.tableName &&
      newSchema.tableName &&
      oldSchema.tableName !== newSchema.tableName &&
      oldSchema.tableName !== viewName
    ) {
      const escapedTable = escapeRegExp(oldSchema.tableName);
      updated = updated.replace(new RegExp(`'${escapedTable}'`, "g"), `'${newSchema.tableName}'`);
      updated = updated.replace(new RegExp(`"${escapedTable}"`, "g"), `"${newSchema.tableName}"`);
    }

    return updated;
  };

  const healedSteps: DraftedStep[] = steps.map((step) => {
    const rawCols = Array.isArray(step.columnsUsed)
      ? step.columnsUsed
      : String(step.columnsUsed || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    const updatedCols = rawCols.map((c) => renameMap.get(c) || c);

    return {
      ...step,
      targetTable: newSchema.tableName || step.targetTable,
      columnsUsed: updatedCols,
      prompt: replaceTextTokens(step.prompt || "", step.viewName),
      acceptanceChecks: replaceTextTokens(step.acceptanceChecks || "", step.viewName),
      schemaHash: newSchema.schemaHash,
    };
  });

  const lintResult = lintSpecAgainstSchema(healedSteps, newSchema);

  return {
    healed: lintResult.pass,
    newSchemaHash: newSchema.schemaHash,
    changeSummary: diff.summary,
    lintPass: lintResult.pass,
    lintErrors: lintResult.errors,
    steps: healedSteps,
  };
}

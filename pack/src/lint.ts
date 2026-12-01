/**
 * SuperView Spec Linter: LintSpec
 * Rejects specs with:
 * - missing View name
 * - Step 1 lacking `Name this view '<viewName>'.`
 * - unknown column (in columnsUsed or referenced in prompt)
 * - select value not in column options
 * - grouping without explicit sort order
 * - unbounded table reference (> ~12k words or whole-table dump language)
 * - unsupported AI View feature
 */

import { parseStepsInput } from "./draft";
import { detectUnsupportedFeatures, MAX_PROMPT_WORD_BUDGET } from "./kb/capabilities";
import { DraftedStep } from "./kb/patterns";
import { buildTabRenamePhrase, buildViewNamingPhrase } from "./kb/phrases";
import { NormalizedColumn, NormalizedSchema } from "./schema";

export interface LintResult {
  pass: boolean;
  errors: string[];
  warnings: string[];
}

export function parseSchemaInput(schemaInput: string | NormalizedSchema): NormalizedSchema {
  if (typeof schemaInput === "object" && schemaInput !== null) {
    return schemaInput;
  }
  if (typeof schemaInput === "string") {
    return JSON.parse(schemaInput) as NormalizedSchema;
  }
  throw new Error("Invalid schema input: expected NormalizedSchema object or JSON string.");
}

function countWords(text: string): number {
  const trimmed = (text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Pure core function for LintSpec.
 */
export function lintSpecAgainstSchema(
  stepsInput: string | DraftedStep[],
  schemaInput: string | NormalizedSchema,
): LintResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let steps: DraftedStep[];
  let schema: NormalizedSchema;

  try {
    steps = parseStepsInput(stepsInput);
  } catch (err: any) {
    return {
      pass: false,
      errors: [`Failed to parse steps JSON: ${err?.message || String(err)}`],
      warnings: [],
    };
  }

  try {
    schema = parseSchemaInput(schemaInput);
  } catch (err: any) {
    return {
      pass: false,
      errors: [`Failed to parse schema JSON: ${err?.message || String(err)}`],
      warnings: [],
    };
  }

  if (!steps || steps.length === 0) {
    return {
      pass: false,
      errors: ["Spec contains no steps."],
      warnings: [],
    };
  }

  const colMap = new Map<string, NormalizedColumn>();
  const colMapLower = new Map<string, NormalizedColumn>();
  for (const col of schema.columns || []) {
    colMap.set(col.name, col);
    colMapLower.set(col.name.toLowerCase(), col);
  }

  // 1. Check View name presence across steps & Step 1 naming sentence
  const step1 = steps.find((s) => s.step === 1) || steps[0];
  const viewName = (step1.viewName || "").trim();

  if (!viewName) {
    errors.push("Missing View name on spec steps.");
  } else {
    const expectedNamingSentence = buildViewNamingPhrase(viewName);
    if (!step1.prompt || !step1.prompt.includes(expectedNamingSentence)) {
      errors.push(
        `Step 1 prompt lacks mandatory naming instruction: "${expectedNamingSentence}"`,
      );
    }
  }

  for (const step of steps) {
    if (!step.viewName || !step.viewName.trim()) {
      errors.push(`Step ${step.step} is missing viewName.`);
    }
  }

  // 2. Check columnsUsed against schema columns (exact match)
  for (const step of steps) {
    const used = Array.isArray(step.columnsUsed)
      ? step.columnsUsed
      : typeof (step as any).columnsUsed === "string"
        ? String((step as any).columnsUsed)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    for (const colName of used) {
      if (!colMap.has(colName)) {
        errors.push(`Step ${step.step} references unknown column "${colName}".`);
      }
    }
  }

  // 3. Check select option values referenced in prompts
  const selectColumns = (schema.columns || []).filter(
    (c) => (c.type === "select" || c.type === "lookup") && Array.isArray(c.options) && c.options.length > 0,
  );

  for (const step of steps) {
    const prompt = step.prompt || "";

    for (const selCol of selectColumns) {
      const validOptions = new Set(selCol.options!);
      const escapedCol = selCol.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      // Match patterns like:
      // - Stage is 'Won' / 'Stage' is 'Won' / Stage = 'Won' / Stage in ('Won', 'Lost')
      // - Exclude rows where 'Stage' is 'Closed Won', 'Closed Lost'
      const clauseRegex = new RegExp(
        `(?:'${escapedCol}'|\\b${escapedCol}\\b)\\s*(?:is\\s+not|is|in|=|!=|equals|values?\\s*\\()([^.;]+)`,
        "gi",
      );
      let match: RegExpExecArray | null;
      while ((match = clauseRegex.exec(prompt)) !== null) {
        const clause = match[1];
        const quotedValues = Array.from(clause.matchAll(/['"]([^'"]+)['"]/g)).map((m) => m[1]);
        for (const val of quotedValues) {
          // Ignore column names or table names or view names if they happen to appear
          if (
            val === selCol.name ||
            val === schema.tableName ||
            val === viewName ||
            colMap.has(val)
          ) {
            continue;
          }
          if (!validOptions.has(val)) {
            if (selCol.optionsComplete === false) {
              warnings.push(
                `Step ${step.step} references select value "${val}" for column "${selCol.name}", which was not seen in the rows read (known options: ${selCol.options!.join(", ")}). The option list is incomplete, so this could not be confirmed.`,
              );
            } else {
              errors.push(
                `Step ${step.step} references select value "${val}" not in options for column "${selCol.name}" (valid options: ${selCol.options!.join(", ")}).`,
              );
            }
          }
        }
      }
    }
  }

  // 4. Check grouping without sort
  const combinedPrompts = steps.map((s) => s.prompt || "").join("\n");
  const hasGrouping = /\b(group(?:ed|ing)?\s+by|by\s+each\s+group|for\s+each\s+group)\b/i.test(
    combinedPrompts,
  );
  const hasSort = /\b(sort(?:ed|ing)?\s+(?:rows\s+)?(?:within\s+each\s+[^.]*?\s+)?by|order(?:ed)?\s+by|ascending|descending)\b/i.test(
    combinedPrompts,
  );

  if (hasGrouping && !hasSort) {
    errors.push(
      "Spec groups rows without specifying a sort order within groups.",
    );
  }

  // 5. Check word count budget (~12k words) & unsupported features
  const totalWords = countWords(combinedPrompts);
  if (totalWords > MAX_PROMPT_WORD_BUDGET) {
    errors.push(
      `Spec prompt text exceeds the ~${MAX_PROMPT_WORD_BUDGET}-word budget (${totalWords} words).`,
    );
  }

  const unsupportedHits = detectUnsupportedFeatures(combinedPrompts);
  for (const hit of unsupportedHits) {
    errors.push(`Unsupported AI View feature or unbounded reference: ${hit}`);
  }

  // 6. Check last step renames the view tab to the exact View name
  const lastStep = steps[steps.length - 1];
  if (viewName && lastStep && steps.length > 1) {
    const expectedTabRename = buildTabRenamePhrase(viewName);
    if (!lastStep.prompt || !lastStep.prompt.includes(expectedTabRename)) {
      errors.push(
        `Final step (Step ${lastStep.step}) must rename the view tab to the exact View name: "${expectedTabRename}"`,
      );
    }
  }

  return {
    pass: errors.length === 0,
    errors,
    warnings,
  };
}

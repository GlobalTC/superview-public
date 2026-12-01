import * as sdk from "@superhuman/plugins-sdk";
import { executeAddSpecRows, executePromoteSpec } from "./actions";
import { executeDraftChecks, executeDraftSpec, executeEvaluateChecks } from "./draft";
import { diffSchemas, healSpecSteps } from "./drift";
import { analyzeIntentAgainstSchema, buildNormalizationPrompt } from "./intent";
import { lintSpecAgainstSchema } from "./lint";
import { generateOneLiner } from "./oneliner";
import { executeRecommendViews } from "./recommend";
import { readSchemaFromCoda, readSchemaHashFromCoda } from "./schema";

export const pack = sdk.newPack();

// Single network domain: coda.io
pack.addNetworkDomain("coda.io");

// Per-user authentication via Coda REST API v1 Bearer Token
pack.setUserAuthentication({
  type: sdk.AuthenticationType.HeaderBearerToken,
  instructionsUrl: "https://coda.io/account",
});

// Schemas for structured object returns
const ColumnInfoSchema = sdk.makeObjectSchema({
  properties: {
    id: { type: sdk.ValueType.String, description: "Column ID" },
    name: { type: sdk.ValueType.String, description: "Column name" },
    type: { type: sdk.ValueType.String, description: "Normalized column type" },
    display: { type: sdk.ValueType.Boolean, description: "Whether this is the display column" },
    calculated: { type: sdk.ValueType.Boolean, description: "Whether the column is calculated by formula" },
    formula: { type: sdk.ValueType.String, description: "Column formula if calculated" },
    options: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Select/lookup options: from the column format when the API provides it, otherwise derived from the rows read",
    },
    optionsSource: {
      type: sdk.ValueType.String,
      description: "Where options came from: column format, all rows, or partial rows",
    },
    optionsComplete: {
      type: sdk.ValueType.Boolean,
      description: "True only when options is known to be the full list",
    },
  },
  displayProperty: "name",
});

const TableSchemaObject = sdk.makeObjectSchema({
  properties: {
    docId: { type: sdk.ValueType.String, description: "Coda Doc ID" },
    tableId: { type: sdk.ValueType.String, description: "Coda Table ID" },
    tableName: { type: sdk.ValueType.String, description: "Table Name" },
    columns: {
      type: sdk.ValueType.Array,
      items: ColumnInfoSchema,
      description: "Normalized columns in the table",
    },
    sampleRowCount: { type: sdk.ValueType.Number, description: "Number of rows read" },
    schemaHash: { type: sdk.ValueType.String, description: "Stable SHA-256 prefix hash of sorted column names and types" },
    rowsScanned: { type: sdk.ValueType.Number, description: "Rows read (all rows up to the scan limit)" },
    totalRowCount: { type: sdk.ValueType.Number, description: "Table row count reported by the Docs API" },
    warnings: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "What the schema could not see, e.g. select options from a partial scan",
    },
  },
  displayProperty: "tableName",
});

const SpecStepSchema = sdk.makeObjectSchema({
  properties: {
    specName: { type: sdk.ValueType.String, description: "Spec name" },
    step: { type: sdk.ValueType.Number, description: "Step number (1-indexed)" },
    viewName: { type: sdk.ValueType.String, description: "Target View name" },
    prompt: { type: sdk.ValueType.String, description: "Step prompt for AI View builder" },
    targetTable: { type: sdk.ValueType.String, description: "Target table name" },
    columnsUsed: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Exact schema column names used in this step",
    },
    acceptanceChecks: { type: sdk.ValueType.String, description: "Summary acceptance checks for this step" },
    schemaHash: { type: sdk.ValueType.String, description: "Schema hash at draft time" },
  },
  displayProperty: "prompt",
});

const AcceptanceCheckSchema = sdk.makeObjectSchema({
  properties: {
    checkNo: { type: sdk.ValueType.Number, description: "Check sequence number" },
    type: { type: sdk.ValueType.String, description: "Check type (Name|Count|Filter|Sort|Format|Layout)" },
    text: { type: sdk.ValueType.String, description: "Human-readable check description" },
    expectedCfl: {
      type: sdk.ValueType.String,
      description: "Docs formula that computes the expected value (empty when the Pack computed it)",
    },
    evaluatedBy: { type: sdk.ValueType.String, description: "Docs formula or Pack" },
    expectedValueText: {
      type: sdk.ValueType.String,
      description: "Evaluated ground-truth expected value formatted as text",
    },
  },
  displayProperty: "text",
});

const LintResultSchema = sdk.makeObjectSchema({
  properties: {
    pass: { type: sdk.ValueType.Boolean, description: "Whether the spec passed all lint checks" },
    errors: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Blocking lint errors",
    },
    warnings: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Non-blocking lint warnings",
    },
  },
  displayProperty: "pass",
});

const ViewRecommendationSchema = sdk.makeObjectSchema({
  properties: {
    id: { type: sdk.ValueType.String, description: "Recommendation ID" },
    patternId: { type: sdk.ValueType.String, description: "Layout pattern identifier" },
    suggestedViewName: { type: sdk.ValueType.String, description: "Recommended View tab name" },
    rationale: { type: sdk.ValueType.String, description: "Why this view fits the table schema" },
    matchedColumns: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Exact schema columns matched by this recommendation",
    },
    sampleRequirements: {
      type: sdk.ValueType.String,
      description: "Ready-to-use requirement text for 1-click drafting",
    },
    defaultSort: { type: sdk.ValueType.String, description: "Recommended intra-group sort rule" },
    exclusionSummary: { type: sdk.ValueType.String, description: "Inferred closed/inactive exclusion rule" },
    confidence: { type: sdk.ValueType.Number, description: "Confidence score (0-100)" },
  },
  displayProperty: "suggestedViewName",
});

const IntentAnalysisSchema = sdk.makeObjectSchema({
  properties: {
    readinessScore: { type: sdk.ValueType.Number, description: "Pre-draft readiness score (0-100)" },
    status: { type: sdk.ValueType.String, description: "Readiness status (Ready | Needs Clarification | Blocked)" },
    selectedPattern: { type: sdk.ValueType.String, description: "Selected layout pattern" },
    boundColumns: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Inferred column role bindings against the schema",
    },
    inferredExclusions: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Inferred negative constraints / excluded select options",
    },
    resolvedSort: { type: sdk.ValueType.String, description: "Resolved intra-group sort rule" },
    ambiguities: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Ambiguities or defaults requiring maker confirmation",
    },
    feasibilityWarnings: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Unsupported AI View builder feature warnings",
    },
    helperColumnSuggestions: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Suggested source table formula columns when complex logic is needed",
    },
  },
  displayProperty: "status",
});

const ColumnRenameSchema = sdk.makeObjectSchema({
  properties: {
    columnId: { type: sdk.ValueType.String, description: "Coda column ID" },
    from: { type: sdk.ValueType.String, description: "Previous column name" },
    to: { type: sdk.ValueType.String, description: "New column name" },
  },
  displayProperty: "to",
});

const SchemaDiffSchema = sdk.makeObjectSchema({
  properties: {
    hashChanged: { type: sdk.ValueType.Boolean, description: "Whether schema drift occurred" },
    oldHash: { type: sdk.ValueType.String, description: "Baseline schema hash" },
    newHash: { type: sdk.ValueType.String, description: "Current live schema hash" },
    summary: { type: sdk.ValueType.String, description: "Human-readable drift summary" },
    addedColumns: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Newly added columns",
    },
    removedColumns: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Removed columns",
    },
    renamedColumns: {
      type: sdk.ValueType.Array,
      items: ColumnRenameSchema,
      description: "Detected column renames",
    },
    autoHealable: {
      type: sdk.ValueType.Boolean,
      description: "Whether drift can be automatically healed without human intervention",
    },
  },
  displayProperty: "summary",
});

const HealedSpecSchema = sdk.makeObjectSchema({
  properties: {
    healed: { type: sdk.ValueType.Boolean, description: "Whether the spec was cleanly healed and passed lint" },
    newSchemaHash: { type: sdk.ValueType.String, description: "Updated schema hash" },
    changeSummary: { type: sdk.ValueType.String, description: "Summary of applied schema healings" },
    lintPass: { type: sdk.ValueType.Boolean, description: "Whether LintSpec passed on the healed steps" },
    lintErrors: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Remaining lint errors, if any",
    },
    steps: {
      type: sdk.ValueType.Array,
      items: SpecStepSchema,
      description: "Healed spec step objects ready to write as the next version",
    },
  },
  displayProperty: "changeSummary",
});

const LiveQaScorecardSchema = sdk.makeObjectSchema({
  properties: {
    tableName: { type: sdk.ValueType.String, description: "Target table name" },
    viewName: { type: sdk.ValueType.String, description: "Expected View tab name" },
    schemaHash: { type: sdk.ValueType.String, description: "Schema hash" },
    sampleRowCount: { type: sdk.ValueType.Number, description: "Rows evaluated" },
    rowsScanned: { type: sdk.ValueType.Number, description: "Rows the Pack read" },
    totalRowCount: { type: sdk.ValueType.Number, description: "Table row count when known" },
    warnings: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Limits of this scorecard (e.g. rows beyond the scan limit)",
    },
    openRowCount: { type: sdk.ValueType.Number, description: "Expected open row count" },
    totalOpenAmount: { type: sdk.ValueType.Number, description: "Expected sum of open amount/metric column" },
    weightedOpenAmount: { type: sdk.ValueType.Number, description: "Expected weighted open total" },
    overdueRowCount: { type: sdk.ValueType.Number, description: "Expected overdue open row count" },
    overdueItems: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Display names of overdue open rows",
    },
    closedExcludedItems: {
      type: sdk.ValueType.Array,
      items: { type: sdk.ValueType.String },
      description: "Display names of closed rows that must be excluded",
    },
    ownerBreakdownSummary: {
      type: sdk.ValueType.String,
      description: "Formatted per-owner count and amount ground-truth summary",
    },
    checks: {
      type: sdk.ValueType.Array,
      items: AcceptanceCheckSchema,
      description: "Evaluated acceptance checks with live expected values",
    },
  },
  displayProperty: "viewName",
});

// 1. ReadSchema(tableUrl)
pack.addFormula({
  name: "ReadSchema",
  description: "Reads a table's name, row count, columns and rows (paged, up to 2,000), returning a normalized schema, hash, and warnings about anything incomplete.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "tableUrl",
      description: "Coda or Superhuman Docs table URL",
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: TableSchemaObject,
  execute: async ([tableUrl], context) => {
    return readSchemaFromCoda(context, tableUrl);
  },
});

// 2. SchemaHash(tableUrl)
pack.addFormula({
  name: "SchemaHash",
  description: "Returns a stable hash of the table's sorted column names and types for drift detection.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "tableUrl",
      description: "Coda or Superhuman Docs table URL",
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([tableUrl], context) => {
    return readSchemaHashFromCoda(context, tableUrl);
  },
});

// 3. DraftSpec(tableUrl, requirements, viewName, [specName], [sort])
pack.addFormula({
  name: "DraftSpec",
  description: "Binds plain requirements (or Coda AI normalized intent JSON) to exact schema column names, selects a layout pattern, and outputs ordered AI View spec steps.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "tableUrl",
      description: "Target table URL",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "requirements",
      description: "Plain-language requirements or normalized JSON intent for the view",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "viewName",
      description: "Exact name for the generated AI View tab (required)",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specName",
      description: "Optional spec identifier",
      optional: true,
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "sort",
      description: "Optional explicit sort rule within groups",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.Array,
  items: SpecStepSchema,
  execute: async ([tableUrl, requirements, viewName, specName, sort], context) => {
    return executeDraftSpec(context, tableUrl, requirements, viewName, specName, sort);
  },
});

// 4. DraftChecks(stepsJson, tableUrl)
pack.addFormula({
  name: "DraftChecks",
  description: "Generates acceptance checks (including Name check and CFL count checks) for a drafted spec.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "stepsJson",
      description: "JSON string of drafted spec steps",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "tableUrl",
      description: "Target table URL",
    }),
  ],
  resultType: sdk.ValueType.Array,
  items: AcceptanceCheckSchema,
  execute: async ([stepsJson, tableUrl], context) => {
    return executeDraftChecks(context, stepsJson, tableUrl);
  },
});

// 5. LintSpec(stepsJson, schemaJson)
pack.addFormula({
  name: "LintSpec",
  description: "Validates a drafted spec against a table schema, flagging missing View names, unknown columns, invalid select options, or missing group sorts.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "stepsJson",
      description: "JSON string of spec steps",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "schemaJson",
      description: "JSON string of normalized table schema",
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: LintResultSchema,
  execute: async ([stepsJson, schemaJson]) => {
    return lintSpecAgainstSchema(stepsJson, schemaJson);
  },
});

// 6. AddSpecRows(specTableUrl, stepsJson, version, changeNote)
pack.addFormula({
  name: "AddSpecRows",
  description: "Lints the steps against the live target table and writes them to the Spec steps table with Status=Draft and the real Lint result.",
  isAction: true,
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specTableUrl",
      description: "URL of the Spec steps table in the orchestration doc",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "stepsJson",
      description: "JSON string of drafted spec steps",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.Number,
      name: "version",
      description: "Spec version number",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "changeNote",
      description: "Version change note",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "targetTableUrl",
      description: "Optional URL of the target table to lint against. Without it, the Pack looks for the steps' Target table by name in the Spec table's doc.",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([specTableUrl, stepsJson, version, changeNote, targetTableUrl], context) => {
    const res = await executeAddSpecRows(context, specTableUrl, stepsJson, version, changeNote, targetTableUrl);
    return `Added ${res.addedCount} spec rows to ${res.tableId} (Status=${res.status}, Version=${version}, Lint result=${res.lintResult}).`;
  },
});

// 7. PromoteSpec(specName, [lintPassed], specTableUrl, [versionsTableUrl])
pack.addFormula({
  name: "PromoteSpec",
  description: "Promotes the latest version of a spec to Ready only if every step's Lint result is PASS: writes a Spec versions snapshot and sets Status=Ready on the step rows.",
  isAction: true,
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specName",
      description: "Name of the spec to promote",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.Boolean,
      name: "lintPassed",
      description: "Optional. Pass false to block promotion. It cannot override the Lint result on the step rows, and there is no default.",
      optional: true,
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specTableUrl",
      description: "Spec steps table URL (required: its rows are checked and updated). Optional only for argument order.",
      optional: true,
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "versionsTableUrl",
      description: "Optional Spec versions table URL. Without it, the Pack looks for a table named Spec versions in the same doc.",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([specName, lintPassed, specTableUrl, versionsTableUrl], context) => {
    const res = await executePromoteSpec(context, specName, lintPassed, specTableUrl, versionsTableUrl);
    return `Spec '${res.specName}' v${res.version} promoted to ${res.status}: ${res.updatedRows} step rows updated, snapshot written to Spec versions.`;
  },
});

// 8. OneLiner(specName, specTableUrl)
pack.addFormula({
  name: "OneLiner",
  description: "Returns the exact one-sentence instruction to paste into Coda's AI View builder.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specName",
      description: "Name of the spec",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specTableUrl",
      description: "URL of the Spec steps table",
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([specName, specTableUrl]) => {
    return generateOneLiner(specName, specTableUrl);
  },
});

// 9. RecommendViews(schemaOrTableUrl)
pack.addFormula({
  name: "RecommendViews",
  description: "Proactively inspects a table schema (JSON or table URL) and returns ranked, zero-prompt AI View recommendations tailored to its columns.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "schemaOrTableUrl",
      description: "Normalized schema JSON string from ReadSchema or a Coda table URL",
    }),
  ],
  resultType: sdk.ValueType.Array,
  items: ViewRecommendationSchema,
  execute: async ([schemaOrTableUrl], context) => {
    return executeRecommendViews(context, schemaOrTableUrl);
  },
});

// 10. AnalyzeIntent(requirements, schemaJson, [viewName])
pack.addFormula({
  name: "AnalyzeIntent",
  description: "Real-time Requirement Co-Pilot: analyzes maker requirements against a table schema before drafting, returning readiness score, bound columns, inferred exclusions, ambiguities, and feasibility warnings.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "requirements",
      description: "Plain-language requirements or normalized JSON intent",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "schemaJson",
      description: "Normalized schema JSON string from ReadSchema",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "viewName",
      description: "Optional proposed View name",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: IntentAnalysisSchema,
  execute: async ([requirements, schemaJson, viewName]) => {
    return analyzeIntentAgainstSchema(requirements, schemaJson, viewName);
  },
});

// 11. BuildNormalizationPrompt(schemaJson, rawRequirements, [viewName])
pack.addFormula({
  name: "BuildNormalizationPrompt",
  description: "Builds a schema-constrained meta-prompt for a Coda AI column so fuzzy natural-language requests are normalized into strict JSON before DraftSpec runs.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "schemaJson",
      description: "Normalized schema JSON string from ReadSchema",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "rawRequirements",
      description: "Maker's raw natural-language requirement text",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "viewName",
      description: "Optional proposed View name",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([schemaJson, rawRequirements, viewName]) => {
    return buildNormalizationPrompt(schemaJson, rawRequirements, viewName);
  },
});

// 12. DiffSchemas(oldSchemaJson, newSchemaJson)
pack.addFormula({
  name: "DiffSchemas",
  description: "Compares a spec's baseline schema against the current live schema to pinpoint renamed, added, or removed columns and select option changes.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "oldSchemaJson",
      description: "Baseline schema JSON recorded when the spec was drafted",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "newSchemaJson",
      description: "Current live schema JSON from ReadSchema",
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: SchemaDiffSchema,
  execute: async ([oldSchemaJson, newSchemaJson]) => {
    return diffSchemas(oldSchemaJson, newSchemaJson);
  },
});

// 13. HealSpec(stepsJson, oldSchemaJson, newSchemaJson)
pack.addFormula({
  name: "HealSpec",
  description: "Automatically heals a drifted spec by rewriting renamed columns and select options across all steps and re-validating with LintSpec.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "stepsJson",
      description: "JSON string of existing spec steps",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "oldSchemaJson",
      description: "Baseline schema JSON when the spec was drafted",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "newSchemaJson",
      description: "Current live schema JSON from ReadSchema",
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: HealedSpecSchema,
  execute: async ([stepsJson, oldSchemaJson, newSchemaJson]) => {
    return healSpecSteps(stepsJson, oldSchemaJson, newSchemaJson);
  },
});

// 14. EvaluateChecks(stepsJson, schemaOrTableUrl, [today])
pack.addFormula({
  name: "EvaluateChecks",
  description: "Computes a live QA ground-truth scorecard (exact open counts, sums, weighted totals, overdue items, and per-owner breakdowns) to compare directly against the built AI View.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "stepsJson",
      description: "JSON string of drafted spec steps",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "schemaOrTableUrl",
      description: "Normalized schema JSON (with sampleRows) or a Coda table URL",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "today",
      description: "Optional ISO date string (YYYY-MM-DD) for overdue evaluation",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.Object,
  schema: LiveQaScorecardSchema,
  execute: async ([stepsJson, schemaOrTableUrl, today], context) => {
    return executeEvaluateChecks(context, stepsJson, schemaOrTableUrl, today);
  },
});

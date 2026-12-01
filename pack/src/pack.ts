import * as sdk from "@codahq/packs-sdk";
import { executeAddSpecRows, executePromoteSpec } from "./actions";
import { executeDraftChecks, executeDraftSpec } from "./draft";
import { lintSpecAgainstSchema } from "./lint";
import { generateOneLiner } from "./oneliner";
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
      description: "Derived select/lookup options from sample rows",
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
    sampleRowCount: { type: sdk.ValueType.Number, description: "Number of sample rows read" },
    schemaHash: { type: sdk.ValueType.String, description: "Stable SHA-256 prefix hash of sorted column names and types" },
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
    expectedCfl: { type: sdk.ValueType.String, description: "CFL formula or literal expected expression" },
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

// 1. ReadSchema(tableUrl)
pack.addFormula({
  name: "ReadSchema",
  description: "Reads a Coda table's columns and up to 20 sample rows, returning a normalized schema and hash.",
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
  description: "Binds plain requirements to exact schema column names, selects a layout pattern, and outputs ordered AI View spec steps.",
  parameters: [
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "tableUrl",
      description: "Target table URL",
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "requirements",
      description: "Plain-language requirements for the view",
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
  description: "Writes drafted spec step rows to the Spec steps table with Status=Draft.",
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
  ],
  resultType: sdk.ValueType.String,
  execute: async ([specTableUrl, stepsJson, version, changeNote], context) => {
    const res = await executeAddSpecRows(context, specTableUrl, stepsJson, version, changeNote);
    return `Added ${res.addedCount} spec rows to ${res.tableId} (Status=${res.status}, Version=${version}).`;
  },
});

// 7. PromoteSpec(specName)
pack.addFormula({
  name: "PromoteSpec",
  description: "Promotes a spec from Draft to Ready when LintSpec passes.",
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
      description: "Whether LintSpec passed (defaults to true)",
      optional: true,
    }),
    sdk.makeParameter({
      type: sdk.ParameterType.String,
      name: "specTableUrl",
      description: "Optional Spec table URL to record promotion",
      optional: true,
    }),
  ],
  resultType: sdk.ValueType.String,
  execute: async ([specName, lintPassed = true, specTableUrl], context) => {
    const res = await executePromoteSpec(context, specName, lintPassed, specTableUrl);
    return `Spec '${res.specName}' promoted to ${res.status}.`;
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

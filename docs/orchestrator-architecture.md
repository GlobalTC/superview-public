# SuperView Orchestrator Doc v2 — Cognitive Workbench Architecture

> Complete structural, formula, and workflow blueprint for the **SuperView Orchestrator Doc v2** in Superhuman Docs (Coda), designed to surface and amplify the intelligence of the companion **SuperView Pack**.

> **Status: target design, untested.** This blueprint has not been built end to end. Only the `Spec steps`, `Acceptance checks`, and `Run log` tables and the `Deals` test table exist in a working doc, and the other pages are reconstructed from design notes. As of Pack 0.3.0, `AddSpecRows` writes `Lint result` itself after running `LintSpec`, so treat the `Lint result` formula below as an optional live re-check. `PromoteSpec` requires `PASS` on every step row, writes the `Spec versions` snapshot, and sets the existing rows to `Ready`. No Pack, API, or integration can trigger the AI View builder.

---

## 1. Design Philosophy: From Passive Ledger to Cognitive Workbench

In v1, the Orchestrator Doc acted as a passive database where makers manually typed requirements, clicked a draft button, and checked static rows.

In **v2 (Cognitive Workbench)**, the Orchestrator Doc actively collaborates with the maker at every stage of the view lifecycle by exposing six Pack intelligence surfaces directly inside Coda tables and canvas controls:

```mermaid
flowchart LR
    T["1. Targets Page<br/>ReadSchema + RecommendViews"] --> G["2. Suggested Views Gallery<br/>Zero-Prompt 1-Click Specs"]
    T --> R["3. Requirements Co-Pilot<br/>AnalyzeIntent + Coda AI Relay"]
    G --> S["4. Spec Library<br/>DraftSpec + LintSpec + PromoteSpec"]
    R --> S
    S --> D["5. Self-Healing Drift Engine<br/>DiffSchemas + HealSpec"]
    S --> Q["6. Closed-Loop Live QA<br/>EvaluateChecks Scorecard"]
```

---

## 2. Page-by-Page Table Schemas & CFL Formulas

### Page 1: Targets & Schema Intelligence (`Targets`)

Registers source Coda tables, snapshots their normalized schema and sample rows, and immediately synthesizes zero-prompt view recommendations.

#### Table 1A: `Targets`
| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Target name` | Text (Display) | User input (e.g., `Sales Deals`) | Human-readable table label |
| `Table URL` | URL | User input | Canonical URL to the target Coda table |
| `Schema snapshot` | Pack Object (`ReadSchema`) | `SuperView::ReadSchema(thisRow.[Table URL])` | Full normalized schema + 20 sample rows |
| `Schema JSON` | Text (Hidden) | `thisRow.[Schema snapshot].ToText()` | Serialized JSON passed to zero-fetch Pack formulas |
| `Doc ID` | Text | `thisRow.[Schema snapshot].docId` | Parsed source Coda Doc ID |
| `Table ID` | Text | `thisRow.[Schema snapshot].tableId` | Parsed source Coda grid ID (`grid-...`) |
| `Live schema hash` | Text | `SuperView::SchemaHash(thisRow.[Table URL])` | Live SHA-256 prefix hash for drift detection |
| `Columns summary` | Text | `thisRow.[Schema snapshot].columns.FormulaMap(CurrentValue.name + " (" + CurrentValue.type + ")").Join(", ")` | Instant visual inventory of columns and types |
| `Recommendations` | Pack Array (`RecommendViews`) | `SuperView::RecommendViews(thisRow.[Schema JSON])` | Ranked, zero-prompt view recommendations |
| `Last read` | Date/Time | `Modified(thisRow.[Schema snapshot])` | Timestamp of last schema refresh |

#### Table 1B: `Suggested Views Gallery` (Zero-Prompt Recommender)
Populated from `Targets.Recommendations` so makers can launch high-value views with **zero typing**:

| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Suggested view` | Text (Display) | `Recommendation.suggestedViewName` | Ready-to-use view tab title |
| `Target` | Lookup (`Targets`) | Parent target row | Source table reference |
| `Pattern` | Select / Chip | `Recommendation.patternId` | `OpenWorkByOwner`, `PipelineByStage`, `Overdue`, `KpiHeaderGroupedList` |
| `Confidence` | Percent / Bar | `Recommendation.confidence` | Schema fit score (0–100) |
| `Why this view fits` | Text | `Recommendation.rationale` | Explains which schema columns & select options triggered this recommendation |
| `Matched columns` | Text | `Recommendation.matchedColumns.Join(", ")` | Exact verified columns used |
| `Default sort` | Text | `Recommendation.defaultSort` | Recommended intra-group sort |
| `Exclusions` | Text | `Recommendation.exclusionSummary` | Inferred negative constraints |
| `1-Click Create Request` | Button | `AddRow(Requests, Requests.[Target], thisRow.Target, Requests.[View name], thisRow.[Suggested view], Requests.[Plain requirements], thisRow.Recommendation.sampleRequirements, Requests.[Sort], thisRow.[Default sort])` | Pre-fills a complete Request row and jumps to Requirements |

---

### Page 2: Requirements & Live Co-Pilot (`Requests`)

Combines **real-time deterministic pre-flight analysis** (`AnalyzeIntent`) with the **Hybrid Coda AI Normalization Relay** (`BuildNormalizationPrompt` → Coda AI → `DraftSpec`).

#### Table 2A: `Requests`
| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Request` | Text (Display) | `Format("{1} — {2}", thisRow.Target.[Target name], thisRow.[View name])` | Request identifier |
| `Target` | Lookup (`Targets`) | User selection | Target table lookup |
| `View name` | Text | User input (**Required**) | Exact title for the built AI View tab |
| `Audience` | Select | User input (`Sales Leadership`, `RevOps`, `Engineering`, `Exec`) | Primary consumer persona |
| `Plain requirements` | Text | User input | Natural-language description of the desired view |
| `Sort` | Text | Optional user input | Explicit sort override within groups |
| `Use AI Normalizer?` | Checkbox | Default `true` for messy free-text requests | Toggles the two-stage Coda AI + Pack relay |
| `Normalization meta-prompt` | Text (Hidden) | `SuperView::BuildNormalizationPrompt(thisRow.Target.[Schema JSON], thisRow.[Plain requirements], thisRow.[View name])` | Constrained schema-grounded prompt fed to Coda AI |
| `Normalized intent JSON` | **Coda AI Column** | Prompt: `thisRow.[Normalization meta-prompt]` | Normalizes messy user phrasing into strict schema-bound JSON |
| `Effective input` | Text (Hidden) | `If(thisRow.[Use AI Normalizer?] AND thisRow.[Normalized intent JSON].IsNotBlank(), thisRow.[Normalized intent JSON], thisRow.[Plain requirements])` | Input fed to `AnalyzeIntent` and `DraftSpec` |
| `Co-Pilot analysis` | Pack Object (`AnalyzeIntent`) | `SuperView::AnalyzeIntent(thisRow.[Effective input], thisRow.Target.[Schema JSON], thisRow.[View name])` | Live pre-draft diagnostic engine |
| `Readiness score` | Number / Progress | `thisRow.[Co-Pilot analysis].readinessScore` | 0–100 score before drafting |
| `Readiness status` | Status Chip | `thisRow.[Co-Pilot analysis].status` | `Ready`, `Needs Clarification`, or `Blocked` |
| `Column bindings` | Bulleted List | `thisRow.[Co-Pilot analysis].boundColumns.BulletedList()` | Shows exact schema column mappings in real time |
| `Inferred exclusions` | Text | `thisRow.[Co-Pilot analysis].inferredExclusions.Join("; ")` | Shows which closed/inactive options will be excluded |
| `Ambiguities & warnings` | Callout Text | `ListCombine(thisRow.[Co-Pilot analysis].feasibilityWarnings, thisRow.[Co-Pilot analysis].ambiguities, thisRow.[Co-Pilot analysis].helperColumnSuggestions).BulletedList()` | Warns about missing view names, unmapped columns, or needed helper formulas |
| `Drafted steps preview` | Pack Array (`DraftSpec`) | `SuperView::DraftSpec(thisRow.Target.[Table URL], thisRow.[Effective input], thisRow.[View name], thisRow.Request, thisRow.Sort)` | Live preview of the ordered spec steps |
| `Draft to Spec Library` | Button (`AddSpecRows`) | `SuperView::AddSpecRows([Spec steps Table URL], thisRow.[Drafted steps preview].ToText(), 1, "Initial draft from Co-Pilot", thisRow.Target.[Table URL])` | Lints against the target, then pushes steps into `Spec steps` with `Status = Draft` and the real `Lint result` |

---

### Page 3: Spec Library & Versioning (`Spec steps`, `Spec versions`)

Stores the modular, one-step-per-row instructions and enforces deterministic linting before promotion.

#### Table 3A: `Spec steps`
| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Spec name` | Text | Populated by `AddSpecRows` | Specification identifier |
| `Step #` | Number | `1, 2, 3...` | Execution order |
| `View name` | Text | Required view tab title | Enforced in Step 1 and Final Step |
| `Prompt` | Text (Display) | Step instruction text | Read by Coda's AI View builder |
| `Target table` | Text | Source table name | Matches `Targets.[Target name]` |
| `Columns used` | Text | Comma-separated exact column names | Verified against schema |
| `Acceptance checks` | Text | Step-level verification summary | Per-step QA expectation |
| `Status` | Select | `Draft`, `Ready`, `Verified`, `Retired` | Lifecycle state |
| `Version` | Number | Semantic integer (`1, 2, ...`) | Active spec version |
| `Schema hash` | Text | `schemaHash` at draft time | Baseline hash for drift detection |
| `Baseline schema JSON` | Text (Hidden) | Snapshot of `Target.[Schema JSON]` when drafted | Used by `DiffSchemas` and `HealSpec` |
| `Lint check` | Pack Object (`LintSpec`) | `SuperView::LintSpec([All steps JSON for Spec], [Target Schema JSON])` | Pure deterministic linter |
| `Lint result` | Text | `If(thisRow.[Lint check].pass, "PASS", "FAIL: " + thisRow.[Lint check].errors.Join("; "))` | Blocks promotion if any rule is violated |
| `Promote to Ready` | Button (`PromoteSpec`) | `SuperView::PromoteSpec(thisRow.[Spec name], thisRow.[Lint check].pass, [Spec steps Table URL])` | Snapshots to `Spec versions` and sets the step rows to `Ready`, only when every row's `Lint result` is `PASS` (`lintPassed` = false also blocks) |
| `OneLiner` | Text | `SuperView::OneLiner(thisRow.[Spec name], [Spec steps Table URL])` | Single sentence to paste into Coda's AI View builder |

---

### Page 4: Self-Healing Drift Engine (`Drift Monitor`)

Instead of merely alerting makers that a hash changed, the v2 Drift page pinpoints the exact column or option change (`DiffSchemas`) and offers **1-click auto-healing** (`HealSpec`).

#### Table 4A: `Drift Monitor` (Filtered view of active specs where `Baseline Schema Hash != Live Schema Hash`)
| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Spec name` | Text | Active `Ready` or `Verified` spec | Affected specification |
| `Target` | Lookup (`Targets`) | Linked Target row | Source table |
| `Hash at draft` | Text | Recorded `Schema hash` | Baseline hash |
| `Current live hash` | Text | `thisRow.Target.[Live schema hash]` | Live hash from `SchemaHash` |
| `Schema diff` | Pack Object (`DiffSchemas`) | `SuperView::DiffSchemas(thisRow.[Baseline schema JSON], thisRow.Target.[Schema JSON])` | Computes exact structural & option diff |
| `Drift summary` | Text | `thisRow.[Schema diff].summary` | E.g., `Renamed columns: 'Owner' -> 'Account Executive'; Option changes in: 'Stage'` |
| `Auto-healable?` | Checkbox | `thisRow.[Schema diff].autoHealable` | `true` when no required columns were deleted without replacement |
| `Healed preview` | Pack Object (`HealSpec`) | `SuperView::HealSpec(thisRow.[Spec steps JSON], thisRow.[Baseline schema JSON], thisRow.Target.[Schema JSON])` | Rewrites affected steps and re-validates with `LintSpec` |
| `Healed lint status` | Chip | `If(thisRow.[Healed preview].lintPass, "PASS (Ready to Heal)", "Manual Review Needed")` | Confirms healed steps pass all lint rules |
| `1-Click Heal & Bump Version` | Button | `SuperView::AddSpecRows([Spec steps Table URL], thisRow.[Healed preview].steps.ToText(), thisRow.Version + 1, "Auto-healed drift: " + thisRow.[Drift summary])` | Writes healed v+1 steps and logs the diff |

---

### Page 5: Closed-Loop Live QA Scorecard (`Acceptance checks`, `Run log`)

Eliminates manual formula checking by evaluating the spec's acceptance checks directly against the target table's live data via `EvaluateChecks`.

#### Table 5A: `Live QA Scorecards`
| Column Name | Coda Column Type | Formula / Configuration | Purpose |
|---|---|---|---|
| `Spec name` | Lookup (`Spec steps`) | Selected spec | Spec under verification |
| `Live scorecard` | Pack Object (`EvaluateChecks`) | `SuperView::EvaluateChecks(thisRow.[Spec steps JSON], thisRow.Target.[Schema JSON])` | Evaluates live ground-truth metrics |
| `Expected view tab name` | Text | `thisRow.[Live scorecard].viewName` | Must match the AI View tab title character-for-character |
| `Expected open row count` | Number | `thisRow.[Live scorecard].openRowCount` | Exact number of open rows that should appear |
| `Expected open total ($)` | Currency | `thisRow.[Live scorecard].totalOpenAmount` | Exact sum of the amount column across open rows |
| `Expected weighted total ($)` | Currency | `thisRow.[Live scorecard].weightedOpenAmount` | Exact weighted pipeline (`Amount * Probability`) |
| `Expected overdue count` | Number | `thisRow.[Live scorecard].overdueRowCount` | Count of open rows with date before today |
| `Expected per-owner breakdown` | Text | `thisRow.[Live scorecard].ownerBreakdownSummary` | E.g., `Ana Ruiz: 3 ($195,000) \| Ben Cole: 2 ($86,000)...` |
| `Must-exclude closed items` | Text | `thisRow.[Live scorecard].closedExcludedItems.Join(", ")` | Specific closed row names that must **not** appear in the built view |

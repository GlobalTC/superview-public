# SuperView Orchestration Doc — How-To Guide

> [!NOTE]
> This guide describes the **target design** for the SuperView Orchestration Doc. Several parts of this design (`Targets`, `Requests`, `Drift`, `Metrics`, and `Spec versions` snapshots) are not implemented by the Pack yet. See [README.md — Known gaps](../README.md#known-gaps) for the current implementation limits.

The **SuperView Orchestration Doc** serves as the central control plane for creating, versioning, executing, and auditing deterministic AI View specifications in Superhuman Docs (Coda).

By pairing this orchestration doc with the companion **SuperView Pack**, doc makers avoid trial-and-error AI prompting, ambiguous column hallucination, missing view names, and broken groupings. Every AI View is constructed from a structured, one-step-per-row specification derived directly from your live table schema.

---

## 1. The 7-Step Maker Workflow

Building a new AI View follows a deterministic seven-step lifecycle:

```mermaid
flowchart TD
    A["1. Pick Target"] --> B["2. Write Requirements"]
    B --> C["3. Draft Spec"]
    C --> D["4. Review & Lint"]
    D --> E["5. Mark Ready"]
    E --> F["6. Paste OneLiner into AI View Builder"]
    F --> G["7. Run QA Checks & Log"]
```

### Step 1: Pick Target
Navigate to the **Targets** page and register or select the table you want to view. 
- Paste the table URL (supports `docs.superhuman.com` or `coda.io`).
- Click **Refresh Schema** to trigger `ReadSchema(tableUrl)`.
- SuperView fetches the column names, data types, select options, sample rows, and generates a baseline `SchemaHash`.

### Step 2: Write Requirements
Go to the **Requirements** page and create a new request in the **Requests** table:
- **Target**: Select your target table from Step 1.
- **View name**: Enter the exact display name for the view (e.g., `Pipeline by Owner`). *This is required.*
- **Audience**: Specify who will consume the view (e.g., `Sales Leadership`, `Engineering Leads`).
- **Plain requirements**: Describe the desired view in natural language (e.g., *"Open deals grouped by owner with amount totals, exclude closed deals, sorted by close date"*).
- **Must show / Must exclude**: Specify mandatory columns and explicit exclusions (e.g., exclude `Closed Won` and `Closed Lost`).
- **Sort**: Define sort order within groups.

### Step 3: Draft
Click the **Draft** button on your requirement row. This executes `DraftSpec`:
- Binds requirements to real column names in the target schema.
- Selects an optimal layout pattern (e.g., `PipelineByStage`, `OpenWorkByOwner`, `Overdue`, `KpiHeaderGroupedList`).
- Writes ordered, step-per-row instructions into the **Spec steps** table with status `Draft`.
- Computes `DraftChecks` to prepare verifiable QA acceptance criteria.

### Step 4: Review & Lint
Inspect the generated steps in the **Spec library**:
- Review each step's prompt text and columns used.
- Check the **Lint result** column computed by `LintSpec(spec, schema)`.
- If the linter flags errors (e.g., missing intra-group sort, invalid select option, missing view name), adjust the requirement and redraft.

### Step 5: Mark Ready
When the spec is fully reviewed and passes linting with zero errors:
- Click **Promote Spec** (`PromoteSpec(specName)`).
- `PromoteSpec` posts a new row with `Status` set to `Ready`. (It does not update existing step rows, and versions are not snapshotted into **Spec versions** yet.)

### Step 6: Paste OneLiner into AI View Builder
Open the target Coda doc or page where the view should reside:
- Copy the formula-generated **OneLiner**:
  ```text
  Please follow the spec '<Spec name>' in the Spec steps table (<Table URL>) to build the view.
  ```
- Open Coda's in-doc **AI View builder** (click `+` or `/ai view`).
- Paste the `OneLiner` into the prompt input, select your target table, and click **Generate**.
- The AI View builder reads the cross-doc spec and executes the steps sequentially.

### Step 7: Run QA
Verify the newly created view against the **Acceptance checks** table:
- Confirm the view name matches the requirement exactly.
- Verify row counts, sums, and filter states against the computed CFL (Coda Formula Language) expected values.
- Log the results in the **Run log** (prompt rounds needed, name check passed, checks passed / total, screenshot).

---

## 2. Orchestration Doc Pages Reference

The orchestration doc is organized into six dedicated operational pages:

### (a) Targets Page
The catalog of source data tables across your organization.
- **Table Name**: `Targets`
- **Key Columns**:
  - `Target name`: Human-readable identifier (e.g., `Sales Deals`, `Sprint Tasks`).
  - `Table URL`: Full canonical URL to the source table in Coda or Superhuman Docs.
  - `Doc ID`: Parsed Coda document ID.
  - `Table ID`: Parsed Coda table grid ID (`grid-...`).
  - `Schema snapshot`: Structured JSON returned by the Pack formula `ReadSchema(tableUrl)`.
  - `Schema hash`: Stable hash returned by `SchemaHash(tableUrl)`.
  - `Last read`: Timestamp of the most recent schema refresh.
  - `Row count`: Sample or total row count from the target table.

### (b) Requirements Page
The intake workspace where makers define their view intentions.
- **Table Name**: `Requests`
- **Key Columns**:
  - `Request`: Title or identifier for the request.
  - `Target`: Lookup to the `Targets` table.
  - `View name`: Required view title to be applied to the view tab.
  - `Audience`: Primary persona consuming the view.
  - `Plain requirements`: Maker's unformatted natural language request.
  - `Must show`: Explicit column requirements.
  - `Must exclude`: Explicit exclusion rules (e.g., completed or archived items).
  - `Sort`: Explicit sort column and direction.
  - `Status`: Request lifecycle state (`New`, `Drafted`, `Built`, `Passed`, `Failed`).
  - `Draft button`: Action button triggering `DraftSpec` and `AddSpecRows`.
  - `Spec name`: Lookup to the generated specification.

### (c) Spec Library Page
The version-controlled repository of modular view specifications.
- **Table 1: `Spec steps`** (Granular, step-by-step instructions):
  - `Spec name`: Specification identifier.
  - `Step #`: Sequence order (Step 1, Step 2, ... Step N).
  - `Prompt`: Precise instruction for the AI View builder for this step.
  - `Target table`: Name of the source table.
  - `Columns used`: Comma-separated list of exact schema column names touched.
  - `Acceptance checks`: Checks verified by this step.
  - `Status`: Spec status (`Draft`, `Ready`, `Verified`, `Retired`).
  - `Version`: Semantic version integer (e.g., `1`, `2`).
  - `Changed`: Timestamp of latest edit.
  - `Change note`: Description of changes made in this version.
  - `View name`: Explicit name assigned to the view.
  - `Schema hash at draft`: Hash of the target schema when this spec was drafted.
  - `Lint result`: Pass/Fail status and diagnostics from `LintSpec`.
- **Table 2: `Spec versions`** (Immutable version history):
  - `Spec name`: Specification identifier.
  - `Version`: Version number.
  - `Snapshot`: Full text snapshot of all combined steps.
  - `Diff vs previous`: Textual or visual diff compared to prior version.
  - `Approved by`: User who promoted the spec to `Ready`.
  - `Date`: Timestamp of approval.

### (d) QA Page
The validation engine ensuring built views match specifications.
- **Table 1: `Acceptance checks`**:
  - `Spec name`: Specification identifier.
  - `Check #`: Numerical sequence.
  - `Check text`: Natural language description of what to verify.
  - `Check type`: Category (`Name`, `Count`, `Filter`, `Sort`, `Format`, `Layout`).
  - `Expected (CFL or literal)`: Formula expression or literal value to verify.
  - `Expected value`: Formula computed against the target table's live data.
- **Table 2: `Run log`**:
  - `Run date`: Timestamp when the maker built the view.
  - `Spec name`: Specification executed.
  - `Version`: Spec version used.
  - `Target doc`: Document where the view was generated.
  - `Prompt rounds needed`: Total number of prompts required (Target: `1`).
  - `View name correct?`: `Y` or `N`.
  - `Checks passed / total`: Count of passing checks (e.g., `6 / 6`).
  - `Notes`: Maker observations or unexpected AI behaviors.
  - `Screenshot`: Image capture of the completed view.

### (e) Drift Page
A proactive monitoring view alerting makers to broken specifications.
- **View Type**: Filtered formula view over `Targets` and `Spec steps`.
- **Logic**: Flags any target table whose current live `SchemaHash` differs from the `Schema hash at draft` recorded on `Ready` or `Verified` specs.
- **Action**: When a column is renamed, deleted, or altered in the underlying data table, the Drift page flags the spec for re-drafting before users run into build errors.

### (f) Metrics Page
High-level operational metrics tracking SuperView adoption and efficiency.
- **KPI Cards**:
  - **Prompt Rounds per Build**: Average rounds required using SuperView (Target: `1.0`) vs. control/unassisted prompting (Baseline: `3.0+`).
  - **First-Try Pass Rate**: Percentage of builds where all acceptance checks pass on prompt round 1 without follow-up intervention.
  - **Outside Maker Adoption**: Number of unique makers actively generating and promoting specs.

---

## 3. Key Prompt Rules & Best Practices

All SuperView specifications are built on five mandatory rules learned from iterative testing with Coda's AI View builder:

> [!IMPORTANT]
> **Rule 1: Step 1 Always Names the Table and View**  
> Coda's AI builder often defaults view tabs to generic labels like `"AI view"`. To prevent this, Step 1 must explicitly state the source table and contain the exact sentence:  
> `Name this view '<View name>'.`

> [!IMPORTANT]
> **Rule 2: Concluding Step Restates View Name, Sorting, and Exclusions**  
> The final step in every spec must reiterate the view name, explicitly remind the builder of intra-group sorting, and state what records to exclude. This counteracts context degradation on complex views.

> [!TIP]
> **Rule 3: Intra-Group Sorts are Mandatory**  
> When creating grouped views (such as cards grouped by Stage or Owner), the AI builder will leave the order within each card pile random unless explicitly instructed. Every grouped view spec must specify an intra-group sort (e.g., `sort by Close Date ascending within each owner`).

> [!NOTE]
> **Rule 4: Explicit Negative Constraints (Exclusions)**  
> LLMs handle positive filters better than ambiguous negative filters. Specs must name explicit values to omit (e.g., `"Exclude deals where Stage is 'Closed Won' or 'Closed Lost'"` rather than `"Show only active deals"`).

> [!NOTE]
> **Rule 5: Dual Acceptance Checks (Name + CFL Count)**  
> Every spec must generate at least:
> 1. A **Name check** verifying the view tab title.
> 2. A **Count check** with a CFL expression evaluated on the target table (e.g., `Deals.Filter(Stage != "Closed Won" AND Stage != "Closed Lost").Count()`).

# Templates

CSV files with the column names for each table in the orchestration doc. Each file holds one header row. Create a table from the file, then set the column types listed in [docs/doc-template.md](../docs/doc-template.md).

| File | Table | Written by the Pack |
|---|---|---|
| `spec-steps.csv` | `Spec steps` | `AddSpecRows`, `PromoteSpec` |
| `spec-versions.csv` | `Spec versions` | `PromoteSpec` |
| `acceptance-checks.csv` | `Acceptance checks` | You |
| `run-log.csv` | `Run log` | You |
| `targets.csv` | `Targets` | You |
| `requests.csv` | `Requests` | You |
| `deals-sample.csv` | `Deals`, the practice table, with 12 rows | You |

Column names must match exactly. The Pack writes to `Spec steps` and `Spec versions` by name.

Importing these files into a new table has not been tested here. If an import fails, create the columns by hand from [docs/doc-template.md](../docs/doc-template.md).

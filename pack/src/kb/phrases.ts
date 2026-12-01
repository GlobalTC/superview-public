/**
 * SuperView Embedded Knowledge Base: Proven Phrase Templates
 * Derived from test runs on <test doc>, Doc A (<doc id>) -> Doc B (<doc id>).
 */

export function buildViewNamingPhrase(viewName: string): string {
  return `Name this view '${viewName}'.`;
}

export function buildTabRenamePhrase(viewName: string): string {
  return `Rename the view tab to '${viewName}' (do not leave the tab named 'AI view').`;
}

export function buildStep1Opening(targetTable: string, viewName: string, summaryGoal: string): string {
  return `Build a view of the '${targetTable}' table. ${buildViewNamingPhrase(viewName)} ${summaryGoal}`.trim();
}

export function buildExclusionPhrase(columnName: string, excludedValues: string[]): string {
  if (!excludedValues.length) {
    return "Do not exclude any rows unless filtered above.";
  }
  const quoted = excludedValues.map((v) => `'${v}'`).join(", ");
  return `Exclude rows where '${columnName}' is ${quoted}.`;
}

export function buildGroupSortPhrase(groupColumn: string, sortColumn: string, direction: "asc" | "desc" = "asc"): string {
  const dirText = direction === "desc" ? "descending" : "ascending";
  return `Group rows by '${groupColumn}' and sort rows within each '${groupColumn}' group by '${sortColumn}' ${dirText}.`;
}

export function buildFinalStepPhrase(params: {
  viewName: string;
  targetTable: string;
  sortSummary: string;
  exclusionSummary: string;
}): string {
  const { viewName, targetTable, sortSummary, exclusionSummary } = params;
  return (
    `Final verification for '${targetTable}': ${buildTabRenamePhrase(viewName)} ${buildViewNamingPhrase(viewName)} ` +
    `Confirm the sort order (${sortSummary}) and ensure excluded rows are left out (${exclusionSummary}).`
  );
}

export function buildOneLinerPhrase(specName: string, specTableUrl: string): string {
  return `Please follow the spec '${specName}' in the Spec steps table (${specTableUrl}) to build the view.`;
}

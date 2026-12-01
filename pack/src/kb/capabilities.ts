/**
 * SuperView Embedded Knowledge Base: AI View Builder Capabilities & Limits
 * Verified against Superhuman Docs / Coda AI View builder behavior (2026-11-16).
 */

export interface BuilderCapability {
  id: string;
  name: string;
  supported: boolean;
  notes: string;
}

export const MAX_PROMPT_WORD_BUDGET = 12000;
export const MAX_SAFE_TABLE_ROWS_INLINE = 250;

export const SUPPORTED_CAPABILITIES: BuilderCapability[] = [
  {
    id: "card_list_layouts",
    name: "Card and list layouts",
    supported: true,
    notes: "AI View builder natively renders clean grouped lists, summary cards, and detail rows.",
  },
  {
    id: "grouping",
    name: "Grouping by select, person, or lookup column",
    supported: true,
    notes: "Always pair grouping with an explicit sort order within each group.",
  },
  {
    id: "kpi_cards",
    name: "KPI header cards (count, sum, weighted totals)",
    supported: true,
    notes: "Works reliably when exact column names and exclusion rules are stated.",
  },
  {
    id: "filters",
    name: "Filtering by select options, date comparisons, and blank/non-blank values",
    supported: true,
    notes: "Must use exact option names from the column's select options.",
  },
  {
    id: "sorts",
    name: "Sorting rows and groups (ascending/descending)",
    supported: true,
    notes: "Must be explicitly stated whenever rows are listed or grouped.",
  },
  {
    id: "explicit_view_naming",
    name: "Naming the view tab via explicit instruction",
    supported: true,
    notes: "Must include `Name this view '<View name>'.` in Step 1 and restate in the final step.",
  },
  {
    id: "hex_colors",
    name: "Status/badge colors using hex codes",
    supported: true,
    notes: "Hex colors and semantic tones work for pills and callouts.",
  },
];

export const UNSUPPORTED_OR_FRAGILE_FEATURES: Array<{
  id: string;
  pattern: RegExp;
  reason: string;
}> = [
  {
    id: "unbounded_table_dump",
    pattern: /\b(entire\s+doc|all\s+tables\s+in\s+workspace|unbounded\s+table|dump\s+all\s+rows\s+over\s+12,?000\s+words)\b/i,
    reason: "AI View builder context cannot reliably ingest unbounded table dumps exceeding ~12,000 words.",
  },
  {
    id: "pivot_gantt_custom_chart",
    pattern: /\b(gantt\s+chart|3d\s+chart|interactive\s+kanban\s+drag-and-drop\s+mutation|sql\s+join)\b/i,
    reason: "Unsupported AI View visualization or mutation primitive.",
  },
  {
    id: "cross_doc_mutation",
    pattern: /\b(write\s+back\s+to\s+external\s+api|trigger\s+webhook|send\s+slack\s+message)\b/i,
    reason: "AI View builder builds read/display views and cannot execute external network side effects.",
  },
];

export function detectUnsupportedFeatures(promptText: string): string[] {
  const hits: string[] = [];
  for (const rule of UNSUPPORTED_OR_FRAGILE_FEATURES) {
    if (rule.pattern.test(promptText)) {
      hits.push(`${rule.id}: ${rule.reason}`);
    }
  }
  return hits;
}

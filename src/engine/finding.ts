/**
 * Finding model for ContractSage.
 *
 * A finding is the unit of an audit report: one issue, one code location,
 * one piece of evidence. The `source` field is the honesty label —
 * `detector` for deterministic findings, `llm` for reviewer-suggested
 * ones (which must cite a real file:line before they count).
 *
 * Ported from the Arbiter ContractSage Python spec
 * (build/src/contractsage/finding.py). Zero dependencies, erasable
 * TypeScript only (no enums, no parameter properties) so the same file
 * runs under Node's type stripping and inside the Forge runtime.
 */

export type Severity = "Critical" | "High" | "Medium" | "Low";
export type FindingSource = "detector" | "llm";
export type Confidence = "high" | "medium" | "low";

export const SEVERITIES: readonly Severity[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
];

const SEVERITY_RANK: Record<Severity, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

/** Short code per detector, used in finding IDs (CS-<CODE>-<nnn>). */
export const DETECTOR_CODES: Record<string, string> = {
  reentrancy: "REENT",
  unchecked_call: "UCHECK",
  tx_origin: "TXORIG",
  selfdestruct: "SELFDEST",
  delegatecall: "DELCALL",
  unprotected: "UNPROT",
  weak_random: "WEAKRAND",
  overflow: "OVERFLOW",
  uninit_storage: "UNINIT",
  zero_address: "ZEROADDR",
  llm_review: "LLM",
};

export interface Finding {
  id: string;
  detector: string;
  severity: Severity;
  title: string;
  file: string;
  line: number;
  snippet: string;
  description: string;
  recommendation: string;
  source: FindingSource;
  confidence: Confidence;
  llmNote?: string;
}

export function makeFinding(partial: Partial<Finding> & {
  detector: string;
  severity: Severity;
  title: string;
  file: string;
  line: number;
  snippet: string;
  description: string;
  recommendation: string;
}): Finding {
  return {
    id: "",
    source: "detector",
    confidence: "high",
    ...partial,
  };
}

/** Deterministic order: severity, then file, then line, then title. */
export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    const rank =
      (SEVERITY_RANK[a.severity] ?? 99) - (SEVERITY_RANK[b.severity] ?? 99);
    if (rank !== 0) return rank;
    if (a.file !== b.file) return a.file < b.file ? -1 : 1;
    if (a.line !== b.line) return a.line - b.line;
    if (a.title !== b.title) return a.title < b.title ? -1 : 1;
    return 0;
  });
}

/**
 * Assign stable IDs (CS-<CODE>-<nnn>) in deterministic order.
 * The counter is per detector, so adding a new detector never
 * renumbers another detector's findings.
 */
export function assignIds(findings: Finding[]): Finding[] {
  const ordered = sortFindings(findings);
  const counters: Record<string, number> = {};
  for (const f of ordered) {
    const code = DETECTOR_CODES[f.detector] ?? "GEN";
    counters[code] = (counters[code] ?? 0) + 1;
    f.id = `CS-${code}-${String(counters[code]).padStart(3, "0")}`;
  }
  return ordered;
}

export type SeverityCounts = Record<Severity, number> & { total: number };

export function severityCounts(findings: Finding[]): SeverityCounts {
  const counts: SeverityCounts = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    total: findings.length,
  };
  for (const f of findings) {
    counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  }
  return counts;
}

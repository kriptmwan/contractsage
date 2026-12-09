/**
 * Audit pipeline: collect Solidity files, run all detectors, snapshot
 * each file's SHA-256, assign stable finding IDs, summarize.
 *
 * The detector never hallucinates: every finding carries its file,
 * line, verbatim snippet, and the SHA-256 of the exact source it
 * came from.
 */

import {
  assignIds,
  severityCounts,
  type Finding,
  type SeverityCounts,
} from "./finding";
import { runAllDetectors } from "./detectors";
import { sha256Hex } from "./sha256";
import { createFileContext } from "./solidity";

export const TOOL_NAME = "contractsage";
export const TOOL_VERSION = "0.1.0";

export interface AuditFile {
  relpath: string;
  source: string;
}

export interface FileReport {
  relpath: string;
  sha256: string;
  findings: Finding[];
}

export interface AuditReport {
  tool: string;
  version: string;
  target: string;
  timestamp: string;
  files: FileReport[];
  /** All findings, ID-assigned, in deterministic order. */
  findings: Finding[];
  counts: SeverityCounts;
}

/**
 * Audit a set of files. `target` is a label for the report (path or
 * repo URL). Returns the full report; throws nothing for clean files
 * (an empty findings list is a valid result).
 */
export function auditFiles(target: string, files: AuditFile[]): AuditReport {
  const allFindings: Finding[] = [];
  const fileReports: FileReport[] = [];

  for (const f of files) {
    const ctx = createFileContext(f.relpath, f.source);
    const findings = runAllDetectors(ctx);
    allFindings.push(...findings);
    fileReports.push({
      relpath: f.relpath,
      sha256: sha256Hex(f.source),
      findings: [], // filled below, after ID assignment
    });
  }

  const assigned = assignIds(allFindings);
  for (const fr of fileReports) {
    fr.findings = assigned.filter((f) => f.file === fr.relpath);
  }

  return {
    tool: TOOL_NAME,
    version: TOOL_VERSION,
    target,
    timestamp: new Date().toISOString(),
    files: fileReports,
    findings: assigned,
    counts: severityCounts(assigned),
  };
}

/** Audit a single Solidity source string. */
export function auditSource(
  relpath: string,
  source: string,
): AuditReport {
  return auditFiles(relpath, [{ relpath, source }]);
}

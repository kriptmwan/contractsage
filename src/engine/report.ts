/**
 * Report rendering: Markdown (human-readable) and JSON (machine-readable).
 * The Markdown report is what a judge reads in 30 seconds: a severity
 * summary, then each finding with file:line, snippet, and fix.
 */

import type { AuditReport } from "./scanner";
import type { Finding } from "./finding";

export function renderJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

function severityBadge(severity: string): string {
  return severity.toUpperCase();
}

function renderFinding(f: Finding): string {
  const lines = [
    `### ${f.id} — ${f.title} [${severityBadge(f.severity)}]`,
    ``,
    `- **Detector:** \`${f.detector}\` (${f.source}, confidence: ${f.confidence})`,
    `- **Location:** \`${f.file}:${f.line}\``,
    `- **Code:**`,
    ``,
    "```solidity",
    f.snippet,
    "```",
    ``,
    f.description,
    ``,
    `**Recommendation:** ${f.recommendation}`,
    ``,
  ];
  return lines.join("\n");
}

export function renderMarkdown(report: AuditReport): string {
  const out: string[] = [];
  out.push(`# ContractSage Audit Report`);
  out.push(``);
  out.push(`- **Target:** \`${report.target}\``);
  out.push(`- **Tool:** ${report.tool} v${report.version}`);
  out.push(`- **Scanned:** ${report.timestamp}`);
  out.push(`- **Files:** ${report.files.length}`);
  out.push(``);
  out.push(`## Summary`);
  out.push(``);
  out.push(`| Severity | Count |`);
  out.push(`| --- | ---: |`);
  for (const sev of ["Critical", "High", "Medium", "Low"] as const) {
    out.push(`| ${sev} | ${report.counts[sev]} |`);
  }
  out.push(`| **Total** | **${report.counts.total}** |`);
  out.push(``);
  out.push(`## Files`);
  out.push(``);
  for (const f of report.files) {
    out.push(`- \`${f.relpath}\` — sha256 \`${f.sha256.slice(0, 16)}…\` (${f.findings.length} findings)`);
  }
  out.push(``);
  if (report.findings.length === 0) {
    out.push(`## Findings`);
    out.push(``);
    out.push(`No findings. The detectors found nothing to flag in the scanned source.`);
    out.push(``);
    return out.join("\n");
  }
  out.push(`## Findings`);
  out.push(``);
  for (const f of report.findings) {
    out.push(renderFinding(f));
  }
  return out.join("\n");
}

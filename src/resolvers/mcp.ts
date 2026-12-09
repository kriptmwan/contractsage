/**
 * ContractSage Rovo MCP action handlers — PLAIN functions, one per
 * action in manifest.yml (`rovo:mcp` tools).
 *
 * These are NOT Resolver definitions. The Rovo MCP runtime invokes an
 * action's function module with the action inputs as the payload
 * directly (see the official "Read Jira issues with a Rovo MCP tool"
 * tutorial: `export async function getIssue(payload) {...}`). A
 * Resolver dispatcher (resolver.getDefinitions()) expects the UI Kit
 * bridge shape {call: {functionKey, payload}} and would fail here.
 *
 * Every handler returns a plain string: that is what the agent relays
 * to the user. Findings come only from the deterministic engine via
 * the shared service layer — nothing is invented here.
 */

import { fetch } from "@forge/api";
import { kvs } from "@forge/kvs";

import type { AuditReport } from "../engine/scanner";
import {
  explainFindingText,
  filterFindingsBySeverity,
  LAST_AUDIT_KEY,
  listFindingsText,
  runAudit,
  summarizeReportText,
  trimReportForStorage,
  validateAuditInput,
  type AuditInput,
} from "./audit-service";

async function loadLastAudit(): Promise<AuditReport | null> {
  const stored = (await kvs.get<AuditReport>(LAST_AUDIT_KEY)) ?? null;
  return stored;
}

async function saveLastAudit(report: AuditReport): Promise<void> {
  const { report: slim } = trimReportForStorage(report);
  await kvs.set(LAST_AUDIT_KEY, slim);
}

/**
 * Tool `audit-contract`. Inputs: source (optional), filename
 * (optional), repoUrl (optional) — at least one of source/repoUrl.
 */
export async function auditContract(payload: AuditInput): Promise<string> {
  const problem = validateAuditInput(payload ?? {});
  if (problem) return `Could not audit: ${problem}`;
  try {
    const report = await runAudit(payload ?? {}, fetch);
    await saveLastAudit(report);
    return summarizeReportText(report);
  } catch (e) {
    return `Audit failed: ${e instanceof Error ? e.message : "unknown error"}`;
  }
}

/**
 * Tool `list-findings`. Inputs: minSeverity (optional, default Low).
 */
export async function listFindings(payload: {
  minSeverity?: string;
}): Promise<string> {
  const report = await loadLastAudit();
  if (!report) {
    return "No ContractSage audit has run on this site yet. Use audit-contract first.";
  }
  const minSeverity = (payload?.minSeverity ?? "Low").trim() || "Low";
  const findings = filterFindingsBySeverity(report.findings, minSeverity);
  return listFindingsText(
    findings,
    report.target,
    report.timestamp,
    minSeverity,
  );
}

/**
 * Tool `explain-finding`. Inputs: findingId (required).
 */
export async function explainFinding(payload: {
  findingId: string;
}): Promise<string> {
  const findingId = (payload?.findingId ?? "").trim();
  if (!findingId) return "Provide a finding ID, e.g. CS-REENT-001.";
  const report = await loadLastAudit();
  const finding = report?.findings.find((f) => f.id === findingId);
  if (!finding) {
    return (
      `Finding ${findingId} was not found in the most recent audit. ` +
      "Run audit-contract first, then list-findings to see the IDs."
    );
  }
  return explainFindingText(finding, report?.target);
}

/**
 * ContractSage UI Kit resolver (Forge function module `resolver`).
 *
 * The Jira issue panel and project page invoke these definitions by
 * name via `invoke()` from the frontend. The Rovo MCP tools do NOT
 * use this dispatcher — MCP action handlers are plain functions in
 * src/resolvers/mcp.ts (the MCP runtime passes action inputs directly,
 * not the UI Kit bridge shape this dispatcher expects).
 *
 * Shared logic lives in src/resolvers/audit-service.ts (pure, tested).
 * This file is only Forge wiring: storage + Jira REST + fetch.
 *
 * NOTE: this uses `makeResolver` (the package's typed factory) instead
 * of `new Resolver()`: TypeScript 7 does not recognise the package's
 * CJS default export as constructable, while `makeResolver` is the
 * same code path at runtime (new Resolver + define + getDefinitions).
 */

import { makeResolver, type Request } from "@forge/resolver";
import api, { fetch, route } from "@forge/api";
import { kvs } from "@forge/kvs";

import type { AuditReport } from "../engine/scanner";
import {
  buildIssueFields,
  explainFindingText,
  filterFindingsBySeverity,
  LAST_AUDIT_KEY,
  projectKeyFromIssueKey,
  runAudit,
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

export const handler = makeResolver({
  "audit-contract": async ({ payload }: Request<AuditInput>) => {
    const problem = validateAuditInput(payload ?? {});
    if (problem) return { ok: false, error: problem };
    try {
      const report = await runAudit(payload ?? {}, fetch);
      await saveLastAudit(report);
      return { ok: true, report };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : "Audit failed.",
      };
    }
  },

  "list-findings": async ({ payload }: Request<{ minSeverity?: string }>) => {
    const report = await loadLastAudit();
    if (!report) {
      return { ok: true, hasAudit: false, findings: [] };
    }
    const minSeverity = (payload?.minSeverity ?? "Low").trim() || "Low";
    const findings = filterFindingsBySeverity(report.findings, minSeverity);
    return {
      ok: true,
      hasAudit: true,
      findings,
      counts: report.counts,
      target: report.target,
      timestamp: report.timestamp,
      total: report.findings.length,
      minSeverity,
    };
  },

  "explain-finding": async ({ payload }: Request<{ findingId: string }>) => {
    const findingId = (payload?.findingId ?? "").trim();
    if (!findingId) return { ok: false, error: "Provide a finding ID." };
    const report = await loadLastAudit();
    const finding = report?.findings.find((f) => f.id === findingId);
    if (!finding) {
      return {
        ok: false,
        error: `Finding ${findingId} not found in the most recent audit. Run an audit first.`,
      };
    }
    return {
      ok: true,
      finding,
      explanation: explainFindingText(finding, report?.target),
    };
  },

  "create-issue": async ({
    payload,
    context,
  }: Request<{ findingId: string; projectKey?: string }>) => {
    const findingId = (payload?.findingId ?? "").trim();
    if (!findingId) return { ok: false, error: "Provide a finding ID." };

    const report = await loadLastAudit();
    const finding = report?.findings.find((f) => f.id === findingId);
    if (!finding) {
      return {
        ok: false,
        error: `Finding ${findingId} not found in the most recent audit. Run an audit first.`,
      };
    }

    // Project key: explicit payload first, then the current issue/project
    // from the panel context (issuePanel runs inside an issue).
    let projectKey = (payload?.projectKey ?? "").trim().toUpperCase();
    if (!projectKey) {
      const issueKey = context?.extension?.issue?.key as string | undefined;
      const contextProject = context?.extension?.project?.key as
        | string
        | undefined;
      projectKey =
        (contextProject ?? "").toUpperCase() ||
        (issueKey ? (projectKeyFromIssueKey(issueKey) ?? "") : "");
    }
    if (!projectKey) {
      return {
        ok: false,
        error:
          "No Jira project key available. Open the panel from a Jira issue or pass a project key.",
      };
    }

    const fields = buildIssueFields(finding, projectKey, report?.target);
    let response: {
      ok: boolean;
      status: number;
      json(): Promise<unknown>;
      text(): Promise<string>;
    };
    try {
      response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(fields),
      });
    } catch (e) {
      return {
        ok: false,
        error:
          e instanceof Error
            ? `Jira request failed: ${e.message}`
            : "Jira request failed.",
      };
    }
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      return {
        ok: false,
        error: `Jira rejected the issue (HTTP ${response.status}). ${detail}`,
      };
    }
    const data = (await response.json()) as { key?: string };
    if (!data.key) {
      return { ok: false, error: "Jira did not return an issue key." };
    }
    return { ok: true, key: data.key };
  },
});

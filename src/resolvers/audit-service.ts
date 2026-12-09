/**
 * ContractSage audit service — PURE logic shared by the UI Kit resolver
 * (src/resolvers/index.ts) and the Rovo MCP plain-function handlers
 * (src/resolvers/mcp.ts).
 *
 * This module must stay dependency-free: it imports ONLY the engine and
 * never `@forge/api`, so it runs under `node --test` as well as inside
 * the Forge runtime. Anything Forge-specific (storage, Jira REST,
 * fetch) is injected by the caller.
 */

import {
  SEVERITIES,
  type Finding,
  type Severity,
} from "../engine/finding";
import {
  auditFiles,
  type AuditFile,
  type AuditReport,
} from "../engine/scanner";

export const LAST_AUDIT_KEY = "last-audit";
export const MAX_REPO_FILES = 20;
export const MAX_FILE_BYTES = 200_000;
export const MAX_SOURCE_BYTES = 1_000_000;
/** Forge app-storage values must stay well under the platform limit. */
export const STORAGE_VALUE_LIMIT = 180_000;

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export interface AuditInput {
  source?: string;
  filename?: string;
  repoUrl?: string;
}

/** Returns an error message, or null when the input is usable. */
export function validateAuditInput(input: AuditInput): string | null {
  const source = (input.source ?? "").trim();
  const repoUrl = (input.repoUrl ?? "").trim();
  if (!source && !repoUrl) {
    return "Provide Solidity source code or a GitHub repo URL.";
  }
  if (source && repoUrl) {
    return "Provide either source code or a repo URL, not both.";
  }
  if (source && source.length > MAX_SOURCE_BYTES) {
    return "Source is too large (max 1 MB).";
  }
  if (repoUrl && !parseRepoUrl(repoUrl)) {
    return "Repo URL must look like https://github.com/<owner>/<repo>.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// GitHub repo parsing + fetching
// ---------------------------------------------------------------------------

export interface RepoRef {
  owner: string;
  repo: string;
  /** Branch (from /tree/<branch>/…), or null = default branch. */
  ref: string | null;
  /** Subdirectory inside the repo, or null = whole repo. */
  path: string | null;
}

/**
 * Parse a github.com URL. Accepts https://github.com/<owner>/<repo>
 * with an optional `.git` suffix and an optional /tree/<branch>/<path>.
 * Branch names containing `/` are not supported (first segment wins).
 */
export function parseRepoUrl(url: string): RepoRef | null {
  const m = url
    .trim()
    .match(
      /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/tree\/([^/]+)(?:\/(.+))?)?\/?$/,
    );
  if (!m) return null;
  return {
    owner: m[1],
    repo: m[2],
    ref: m[3] ?? null,
    path: m[4] ? m[4].replace(/\/$/, "") : null,
  };
}

/** Minimal fetch shape (Forge's fetch and the DOM fetch both match). */
export interface FetchLike {
  (url: string, init?: { headers?: Record<string, string> }): Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    text(): Promise<string>;
  }>;
}

interface GithubTreeEntry {
  path?: string;
  type?: string;
}

interface GithubRepoInfo {
  default_branch?: string;
}

function githubError(status: number): string {
  if (status === 404) return "GitHub repo not found (404).";
  if (status === 403) {
    return "GitHub API rate limit reached (unauthenticated, 60/hr). Try again later or paste the code.";
  }
  return `GitHub request failed (HTTP ${status}).`;
}

/**
 * Fetch up to MAX_REPO_FILES .sol files from a public GitHub repo.
 * `fetchImpl` is injected so tests can stub it (Forge's `fetch` from
 * `@forge/api` in production). Throws with a human-readable message.
 */
export async function fetchRepoFiles(
  ref: RepoRef,
  fetchImpl: FetchLike,
): Promise<AuditFile[]> {
  const headers = { Accept: "application/vnd.github+json" };

  let branch = ref.ref;
  if (!branch) {
    const repoRes = await fetchImpl(
      `https://api.github.com/repos/${ref.owner}/${ref.repo}`,
      { headers },
    );
    if (!repoRes.ok) throw new Error(githubError(repoRes.status));
    const info = (await repoRes.json()) as GithubRepoInfo;
    branch = info.default_branch ?? "main";
  }

  const treeRes = await fetchImpl(
    `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers },
  );
  if (!treeRes.ok) throw new Error(githubError(treeRes.status));
  const tree = (await treeRes.json()) as { tree?: GithubTreeEntry[] };
  const entries = (tree.tree ?? []).filter(
    (e) =>
      e.type === "blob" &&
      typeof e.path === "string" &&
      e.path.endsWith(".sol") &&
      (!ref.path || e.path === ref.path || e.path.startsWith(`${ref.path}/`)),
  );
  if (entries.length === 0) {
    throw new Error("No .sol files found in that repo (or path).");
  }
  if (entries.length > MAX_REPO_FILES) {
    throw new Error(
      `Repo has ${entries.length} .sol files (max ${MAX_REPO_FILES} per audit). Narrow it with a /tree/<branch>/<path> URL.`,
    );
  }

  const files: AuditFile[] = [];
  for (const entry of entries) {
    const path = entry.path as string;
    const rawRes = await fetchImpl(
      `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${encodeURIComponent(branch)}/${path}`,
    );
    if (!rawRes.ok) {
      throw new Error(`Could not fetch ${path} (HTTP ${rawRes.status}).`);
    }
    const source = await rawRes.text();
    if (source.length > MAX_FILE_BYTES) continue; // skip oversized files
    files.push({ relpath: path, source });
  }
  if (files.length === 0) {
    throw new Error("All .sol files in that repo exceed the size limit.");
  }
  return files;
}

/** Run an audit from validated input (source XOR repoUrl). */
export async function runAudit(
  input: AuditInput,
  fetchImpl: FetchLike,
): Promise<AuditReport> {
  const filename = (input.filename ?? "").trim() || "Contract.sol";
  const repoUrl = (input.repoUrl ?? "").trim();
  if (repoUrl) {
    const ref = parseRepoUrl(repoUrl);
    if (!ref) throw new Error("Invalid repo URL.");
    const files = await fetchRepoFiles(ref, fetchImpl);
    const target = `https://github.com/${ref.owner}/${ref.repo}`;
    return auditFiles(target, files);
  }
  const source = input.source ?? "";
  return auditFiles(filename, [{ relpath: filename, source }]);
}

// ---------------------------------------------------------------------------
// Findings: filtering, explanation, text summaries
// ---------------------------------------------------------------------------

function severityRank(severity: string): number {
  const i = SEVERITIES.indexOf(severity as Severity);
  return i < 0 ? 99 : i;
}

/** Findings at or above `minSeverity` (default Low = everything). */
export function filterFindingsBySeverity(
  findings: Finding[],
  minSeverity?: string,
): Finding[] {
  const min = severityRank((minSeverity ?? "Low").trim() || "Low");
  return findings.filter((f) => severityRank(f.severity) <= min);
}

const IMPACT_NOTE: Record<Severity, string> = {
  Critical: "Treat as blocking: do not deploy until this is fixed.",
  High: "Fix before deploying to mainnet; it is exploitable in practice.",
  Medium: "Fix in the next revision; it is a real weakness, not a nit.",
  Low: "A hardening note: cheap to fix, worth doing.",
};

/**
 * Plain-language explanation of one finding, built ONLY from the
 * detector's stored evidence (no LLM, nothing invented).
 */
export function explainFindingText(finding: Finding, target?: string): string {
  const lines = [
    `${finding.id} — ${finding.title} [${finding.severity}]`,
    ``,
    `What it is: ${finding.description}`,
    ``,
    `Where: \`${finding.file}:${finding.line}\``,
  ];
  if (target) lines.push(`Audit target: ${target}`);
  lines.push(
    `Detector: \`${finding.detector}\` (source: ${finding.source}, confidence: ${finding.confidence})`,
    ``,
    `Evidence:`,
    ``,
    "```solidity",
    finding.snippet,
    "```",
    ``,
    `Why it matters: ${IMPACT_NOTE[finding.severity]}`,
    ``,
    `How to fix: ${finding.recommendation}`,
  );
  return lines.join("\n");
}

/** Compact text summary of a full audit report (for MCP returns). */
export function summarizeReportText(report: AuditReport): string {
  const c = report.counts;
  const lines = [
    `ContractSage audit of ${report.target}: ${c.total} finding${c.total === 1 ? "" : "s"} ` +
      `(Critical ${c.Critical}, High ${c.High}, Medium ${c.Medium}, Low ${c.Low}).`,
  ];
  if (report.findings.length === 0) {
    lines.push("No findings. The detectors found nothing to flag.");
    return lines.join("\n");
  }
  const shown = report.findings.slice(0, 25);
  for (const f of shown) {
    lines.push(`- ${f.id} [${f.severity}] ${f.title} — ${f.file}:${f.line}`);
  }
  if (report.findings.length > shown.length) {
    lines.push(`… and ${report.findings.length - shown.length} more.`);
  }
  lines.push("Use explain-finding with a finding ID for details.");
  return lines.join("\n");
}

/** Compact text list of findings (for list-findings MCP returns). */
export function listFindingsText(
  findings: Finding[],
  target: string,
  timestamp: string,
  minSeverity: string,
): string {
  if (findings.length === 0) {
    return `No findings at severity ${minSeverity} or above in the most recent audit (${target}, ${timestamp}).`;
  }
  const lines = [
    `Most recent ContractSage audit: ${target} (${timestamp}). ` +
      `${findings.length} finding${findings.length === 1 ? "" : "s"} at ${minSeverity} or above:`,
  ];
  for (const f of findings.slice(0, 50)) {
    lines.push(`- ${f.id} [${f.severity}] ${f.title} — ${f.file}:${f.line}`);
  }
  if (findings.length > 50) {
    lines.push(`… and ${findings.length - 50} more.`);
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Jira issue creation (pure payload building)
// ---------------------------------------------------------------------------

const PRIORITY_FOR_SEVERITY: Record<Severity, string> = {
  Critical: "Highest",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

export function priorityForSeverity(severity: Severity): string {
  return PRIORITY_FOR_SEVERITY[severity] ?? "Medium";
}

function adfText(text: string, bold = false): Record<string, unknown> {
  const node: Record<string, unknown> = {
    type: "text",
    text: text || " ",
  };
  if (bold) node.marks = [{ type: "strong" }];
  return node;
}

function adfParagraph(text: string, bold = false): Record<string, unknown> {
  return {
    type: "paragraph",
    content: [adfText(text, bold)],
  };
}

/** ADF description for a Jira issue created from a finding. */
export function buildAdfDescription(
  finding: Finding,
  target?: string,
): Record<string, unknown> {
  const content: Record<string, unknown>[] = [
    adfParagraph(
      `ContractSage finding ${finding.id} — ${finding.title} [${finding.severity}]`,
      true,
    ),
    adfParagraph(finding.description),
    adfParagraph(
      `Location: ${finding.file}:${finding.line}` +
        (target ? ` · Audit target: ${target}` : "") +
        ` · Detector: ${finding.detector} (source: ${finding.source}, confidence: ${finding.confidence})`,
    ),
    {
      type: "codeBlock",
      attrs: { language: "solidity" },
      content: [adfText(finding.snippet || "(no snippet)")],
    },
    adfParagraph(`Recommendation: ${finding.recommendation}`),
  ];
  return { type: "doc", version: 1, content };
}

/** Jira REST `POST /rest/api/3/issue` body for one finding. */
export function buildIssueFields(
  finding: Finding,
  projectKey: string,
  target?: string,
): Record<string, unknown> {
  const summary = `[${finding.id}] ${finding.title} — ${finding.file}:${finding.line}`;
  return {
    fields: {
      project: { key: projectKey },
      summary:
        summary.length > 255 ? summary.slice(0, 252) + "…" : summary,
      description: buildAdfDescription(finding, target),
      issuetype: { name: "Task" },
      priority: { name: priorityForSeverity(finding.severity) },
      labels: ["contractsage", finding.detector],
    },
  };
}

/** Derive a Jira project key from an issue key (e.g. "KAN-123" → "KAN"). */
export function projectKeyFromIssueKey(issueKey: string): string | null {
  const m = issueKey.trim().match(/^([A-Z][A-Z0-9]+)-\d+$/);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------
// Storage: slim a report so it fits the app-storage value limit
// ---------------------------------------------------------------------------

/**
 * The stored copy only feeds list-findings / explain-finding, which
 * need top-level findings + counts + target + timestamp — not the
 * per-file findings arrays (they duplicate the top-level list).
 * If the slimmed JSON is still over the limit, snippets are truncated.
 */
export function trimReportForStorage(report: AuditReport): {
  report: AuditReport;
  trimmed: boolean;
} {
  const slim: AuditReport = {
    ...report,
    files: report.files.map((f) => ({
      relpath: f.relpath,
      sha256: f.sha256,
      findings: [],
    })),
  };
  if (JSON.stringify(slim).length <= STORAGE_VALUE_LIMIT) {
    return { report: slim, trimmed: false };
  }
  const trimmed: AuditReport = {
    ...slim,
    findings: slim.findings.map((f) => ({
      ...f,
      snippet:
        f.snippet.length > 300
          ? f.snippet.slice(0, 300) + "\n// …snippet truncated for storage"
          : f.snippet,
    })),
  };
  return { report: trimmed, trimmed: true };
}

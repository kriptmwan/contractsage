/**
 * Tests for the resolver service layer (src/resolvers/audit-service.ts).
 * Pure logic only — no @forge/api imports, so these run under node --test.
 * Usage: node --test tests/resolvers.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { auditFiles } from "../src/engine/index";
import type { Finding } from "../src/engine/finding";
import {
  buildAdfDescription,
  buildIssueFields,
  explainFindingText,
  fetchRepoFiles,
  filterFindingsBySeverity,
  listFindingsText,
  parseRepoUrl,
  priorityForSeverity,
  projectKeyFromIssueKey,
  runAudit,
  summarizeReportText,
  trimReportForStorage,
  validateAuditInput,
  type FetchLike,
} from "../src/resolvers/audit-service";

const VULN = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
contract Vault {
    mapping(address => uint256) public balances;
    function withdraw(uint256 amount) public {
        require(balances[msg.sender] >= amount);
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent);
        balances[msg.sender] -= amount;
    }
}
`;

function sampleFinding(): Finding {
  return {
    id: "CS-REENT-001",
    detector: "reentrancy",
    severity: "High",
    title: "Reentrancy in withdraw",
    file: "Vault.sol",
    line: 7,
    snippet: "        (bool sent, ) = msg.sender.call{value: amount}(\"\");",
    description: "State is updated after an external call.",
    recommendation: "Update state before the external call.",
    source: "detector",
    confidence: "high",
  };
}

describe("parseRepoUrl", () => {
  it("parses a plain repo URL", () => {
    assert.deepEqual(parseRepoUrl("https://github.com/acme/vault"), {
      owner: "acme",
      repo: "vault",
      ref: null,
      path: null,
    });
  });
  it("accepts .git suffix and trailing slash", () => {
    assert.deepEqual(parseRepoUrl("https://github.com/acme/vault.git/"), {
      owner: "acme",
      repo: "vault",
      ref: null,
      path: null,
    });
  });
  it("parses /tree/<branch>/<path>", () => {
    assert.deepEqual(
      parseRepoUrl("https://github.com/acme/vault/tree/main/contracts"),
      { owner: "acme", repo: "vault", ref: "main", path: "contracts" },
    );
  });
  it("rejects non-GitHub and malformed URLs", () => {
    assert.equal(parseRepoUrl("https://gitlab.com/acme/vault"), null);
    assert.equal(parseRepoUrl("https://github.com/acme"), null);
    assert.equal(parseRepoUrl("not a url"), null);
  });
});

describe("validateAuditInput", () => {
  it("requires source or repoUrl", () => {
    assert.match(validateAuditInput({}) ?? "", /Provide Solidity/);
  });
  it("rejects both source and repoUrl", () => {
    assert.match(
      validateAuditInput({ source: "x", repoUrl: "https://github.com/a/b" }) ?? "",
      /either source/,
    );
  });
  it("rejects a bad repo URL", () => {
    assert.match(
      validateAuditInput({ repoUrl: "https://example.com/a/b" }) ?? "",
      /github\.com/,
    );
  });
  it("accepts source-only and repo-only input", () => {
    assert.equal(validateAuditInput({ source: "contract C {}" }), null);
    assert.equal(
      validateAuditInput({ repoUrl: "https://github.com/a/b" }),
      null,
    );
  });
});

describe("fetchRepoFiles (stubbed fetch)", () => {
  const treeJson = {
    tree: [
      { path: "README.md", type: "blob" },
      { path: "contracts/Vault.sol", type: "blob" },
      { path: "contracts/Token.sol", type: "blob" },
    ],
  };
  const stub: FetchLike = async (url) => {
    if (url.startsWith("https://api.github.com/repos/acme/vault/git/trees/")) {
      return { ok: true, status: 200, json: async () => treeJson, text: async () => "" };
    }
    if (url.startsWith("https://api.github.com/repos/acme/vault")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ default_branch: "main" }),
        text: async () => "",
      };
    }
    if (url.startsWith("https://raw.githubusercontent.com/")) {
      const path = url.split("/").slice(6).join("/");
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
        text: async () => `// ${path}\ncontract X {}`,
      };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  };

  it("fetches .sol files via the tree API", async () => {
    const files = await fetchRepoFiles(
      { owner: "acme", repo: "vault", ref: null, path: null },
      stub,
    );
    assert.equal(files.length, 2);
    assert.deepEqual(
      files.map((f) => f.relpath),
      ["contracts/Vault.sol", "contracts/Token.sol"],
    );
  });

  it("respects a subdirectory path filter", async () => {
    const files = await fetchRepoFiles(
      { owner: "acme", repo: "vault", ref: "main", path: "contracts/Token.sol" },
      stub,
    );
    assert.equal(files.length, 1);
    assert.equal(files[0].relpath, "contracts/Token.sol");
  });

  it("throws a readable error for a missing repo", async () => {
    const missing: FetchLike = async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => "",
    });
    await assert.rejects(
      fetchRepoFiles({ owner: "no", repo: "such", ref: null, path: null }, missing),
      /not found/,
    );
  });
});

describe("runAudit", () => {
  it("audits pasted source and finds the reentrancy", async () => {
    const neverFetch: FetchLike = async () => {
      throw new Error("fetch must not be called for pasted source");
    };
    const report = await runAudit(
      { source: VULN, filename: "Vault.sol" },
      neverFetch,
    );
    assert.equal(report.findings.length >= 1, true);
    assert.equal(
      report.findings.some((f) => f.detector === "reentrancy"),
      true,
    );
  });
});

describe("filterFindingsBySeverity", () => {
  const findings: Finding[] = [
    { ...sampleFinding(), severity: "Critical", id: "CS-A-001" },
    { ...sampleFinding(), severity: "High", id: "CS-A-002" },
    { ...sampleFinding(), severity: "Low", id: "CS-A-003" },
  ];
  it("keeps everything at Low", () => {
    assert.equal(filterFindingsBySeverity(findings, "Low").length, 3);
  });
  it("filters to High and above", () => {
    const kept = filterFindingsBySeverity(findings, "High");
    assert.deepEqual(
      kept.map((f) => f.id),
      ["CS-A-001", "CS-A-002"],
    );
  });
});

describe("explainFindingText", () => {
  it("contains id, description, snippet and recommendation — nothing invented", () => {
    const text = explainFindingText(sampleFinding(), "Vault.sol");
    assert.match(text, /CS-REENT-001/);
    assert.match(text, /State is updated after an external call/);
    assert.match(text, /Update state before the external call/);
    assert.match(text, /msg\.sender\.call/);
    assert.match(text, /Vault\.sol/);
  });
});

describe("buildIssueFields", () => {
  it("maps severity to priority and labels the detector", () => {
    const fields = buildIssueFields(sampleFinding(), "KAN", "Vault.sol") as {
      fields: Record<string, unknown>;
    };
    assert.deepEqual(fields.fields.project, { key: "KAN" });
    assert.equal(
      (fields.fields.priority as { name: string }).name,
      "High",
    );
    assert.deepEqual(fields.fields.labels, ["contractsage", "reentrancy"]);
    assert.match(fields.fields.summary as string, /CS-REENT-001/);
    assert.equal((fields.fields.description as { type: string }).type, "doc");
  });
  it("priority mapping covers all severities", () => {
    assert.equal(priorityForSeverity("Critical"), "Highest");
    assert.equal(priorityForSeverity("Medium"), "Medium");
    assert.equal(priorityForSeverity("Low"), "Low");
  });
});

describe("buildAdfDescription", () => {
  it("produces a doc with a solidity code block", () => {
    const doc = buildAdfDescription(sampleFinding()) as {
      type: string;
      content: Array<{ type: string; attrs?: { language?: string } }>;
    };
    assert.equal(doc.type, "doc");
    const block = doc.content.find((c) => c.type === "codeBlock");
    assert.equal(block?.attrs?.language, "solidity");
  });
});

describe("projectKeyFromIssueKey", () => {
  it("derives the project key", () => {
    assert.equal(projectKeyFromIssueKey("KAN-123"), "KAN");
    assert.equal(projectKeyFromIssueKey("not-an-issue"), null);
  });
});

describe("trimReportForStorage", () => {
  it("keeps a small report intact", () => {
    const report = auditFiles("Vault.sol", [{ relpath: "Vault.sol", source: VULN }]);
    const { report: stored, trimmed } = trimReportForStorage(report);
    assert.equal(trimmed, false);
    assert.equal(stored.findings.length, report.findings.length);
  });
  it("trims an oversized report", () => {
    const bigSnippet = "x".repeat(50_000);
    const findings: Finding[] = Array.from({ length: 10 }, (_, i) => ({
      ...sampleFinding(),
      id: `CS-REENT-${String(i + 1).padStart(3, "0")}`,
      snippet: bigSnippet,
    }));
    const report = auditFiles("Big.sol", [
      { relpath: "Big.sol", source: "contract Big {}" },
    ]);
    const oversized = { ...report, findings };
    const { report: stored, trimmed } = trimReportForStorage(oversized);
    assert.equal(trimmed, true);
    assert.ok(JSON.stringify(stored).length <= 180_000);
  });
});

describe("summarizeReportText + listFindingsText", () => {
  it("summarises counts and lists finding IDs", () => {
    const report = auditFiles("Vault.sol", [{ relpath: "Vault.sol", source: VULN }]);
    const text = summarizeReportText(report);
    assert.match(text, /ContractSage audit of Vault\.sol/);
    assert.match(text, /CS-REENT-001/);
    const list = listFindingsText(report.findings, "Vault.sol", report.timestamp, "Low");
    assert.match(list, /CS-REENT-001/);
  });
});

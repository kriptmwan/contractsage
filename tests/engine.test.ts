import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  auditFiles,
  auditSource,
  renderJson,
  renderMarkdown,
} from "../src/engine/index";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function load(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

/** Detector names fired by auditing one source string. */
function detectorsOf(source: string): string[] {
  return auditSource("test.sol", source).findings.map((f) => f.detector);
}

/**
 * Vulnerable/clean fixture pairs. The vulnerable fixture must fire
 * exactly its detector (and nothing else — cross-talk is a bug);
 * the clean fixture must stay silent for that detector.
 */
const PAIRS: Array<{ detector: string; vuln: string; clean: string }> = [
  { detector: "reentrancy", vuln: "ReentrancyVuln.sol", clean: "ReentrancyClean.sol" },
  { detector: "unchecked_call", vuln: "UncheckedCallVuln.sol", clean: "UncheckedCallClean.sol" },
  { detector: "tx_origin", vuln: "TxOriginVuln.sol", clean: "TxOriginClean.sol" },
  { detector: "selfdestruct", vuln: "SelfdestructVuln.sol", clean: "SelfdestructClean.sol" },
  { detector: "delegatecall", vuln: "DelegatecallVuln.sol", clean: "DelegatecallClean.sol" },
  { detector: "unprotected", vuln: "UnprotectedVuln.sol", clean: "UnprotectedClean.sol" },
  { detector: "weak_random", vuln: "WeakRandomVuln.sol", clean: "WeakRandomClean.sol" },
  { detector: "overflow", vuln: "OverflowVuln.sol", clean: "OverflowClean.sol" },
  { detector: "uninit_storage", vuln: "UninitStorageVuln.sol", clean: "UninitStorageClean.sol" },
  { detector: "zero_address", vuln: "ZeroAddressVuln.sol", clean: "ZeroAddressClean.sol" },
];

for (const { detector, vuln, clean } of PAIRS) {
  test(`detector ${detector}: fires on vulnerable fixture, silent on clean`, () => {
    const vulnFindings = auditSource(vuln, load(vuln)).findings;
    assert.equal(
      vulnFindings.filter((f) => f.detector === detector).length,
      1,
      `${vuln} should fire ${detector} exactly once (got: ${JSON.stringify(vulnFindings.map((f) => f.detector))})`,
    );
    assert.equal(
      vulnFindings.length,
      1,
      `${vuln} must fire ONLY ${detector} (cross-talk is a bug)`,
    );
    const cleanDetectors = detectorsOf(load(clean));
    assert.equal(
      cleanDetectors.includes(detector),
      false,
      `${clean} must stay silent for ${detector} (got: ${cleanDetectors})`,
    );
  });
}

test("DemoVault: 2 High + 1 Medium, stable IDs", () => {
  const report = auditSource("DemoVault.sol", load("DemoVault.sol"));
  assert.deepEqual(report.counts, {
    Critical: 0,
    High: 2,
    Medium: 1,
    Low: 0,
    total: 3,
  });
  assert.deepEqual(
    report.findings.map((f) => [f.id, f.detector, f.severity]),
    [
      ["CS-REENT-001", "reentrancy", "High"],
      ["CS-UNPROT-001", "unprotected", "High"],
      ["CS-UCHECK-001", "unchecked_call", "Medium"],
    ],
  );
  // Every finding carries its evidence.
  for (const f of report.findings) {
    assert.ok(f.file === "DemoVault.sol");
    assert.ok(f.line >= 1);
    assert.ok(f.snippet.length > 0);
    assert.ok(f.description.length > 0);
    assert.ok(f.recommendation.length > 0);
    assert.equal(f.source, "detector");
  }
  assert.equal(report.files[0].sha256.length, 64);
});

test("DemoVaultClean: zero findings", () => {
  const report = auditSource("DemoVaultClean.sol", load("DemoVaultClean.sol"));
  assert.equal(report.counts.total, 0);
  assert.deepEqual(report.findings, []);
});

test("scanner: multi-file audit, per-file findings, sha256 snapshot", () => {
  const report = auditFiles("demo/", [
    { relpath: "a/DemoVault.sol", source: load("DemoVault.sol") },
    { relpath: "b/DemoVaultClean.sol", source: load("DemoVaultClean.sol") },
  ]);
  assert.equal(report.findings.length, 3);
  assert.equal(report.files.length, 2);
  assert.equal(report.files[0].findings.length, 3);
  assert.equal(report.files[1].findings.length, 0);
  assert.notEqual(report.files[0].sha256, report.files[1].sha256);
  assert.match(report.files[0].sha256, /^[0-9a-f]{64}$/);
});

test("report: Markdown is readable, JSON round-trips", () => {
  const report = auditSource("DemoVault.sol", load("DemoVault.sol"));
  const md = renderMarkdown(report);
  assert.ok(md.includes("# ContractSage Audit Report"));
  assert.ok(md.includes("| High | 2 |"));
  assert.ok(md.includes("CS-REENT-001"));
  assert.ok(md.includes("DemoVault.sol:"));
  const parsed = JSON.parse(renderJson(report));
  assert.equal(parsed.tool, "contractsage");
  assert.equal(parsed.findings.length, 3);
  assert.equal(parsed.counts.total, 3);
});

test("report: clean audit renders a no-findings section", () => {
  const md = renderMarkdown(auditSource("DemoVaultClean.sol", load("DemoVaultClean.sol")));
  assert.ok(md.includes("No findings."));
});

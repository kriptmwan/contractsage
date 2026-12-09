# ContractSage for Jira

**Agentic Solidity audit assistant as an Atlassian Forge app.**
Codegeist 2026 — category **Apps for Software Teams**, bonus target
**Best app with Atlassian MCP**. Solo entry by Muhammad Wani
(kriptmwan). Deadline: **23 Dec 2026 03:00 WIB**.

> "Smarter code reviews" is the category's literal example.
> ContractSage is that: point it at a Solidity contract, get a
> security audit with severity, file:line, and evidence — then turn
> each finding into a Jira issue with one click.

## The one rule

**The detector never hallucinates.** Every finding is produced by
deterministic code from the scanned source — file, line, snippet,
and a SHA-256 snapshot of the exact source it came from. The LLM
only reviews what the detector produced; it never invents a finding
from nothing. Every finding is labelled with its source:
`detector` or `llm`.

## What it does

- **Jira issue panel + project page** (UI Kit 2): paste Solidity
  code or a public GitHub repo URL → **Audit** → findings table
  with severity badges → **Create Jira issue** per finding
  (severity → priority), with the evidence in the description.
- **Rovo MCP tools** (`rovo:mcp` module): `audit_contract`,
  `list_findings`, `explain_finding` — usable from Rovo Studio
  custom agents and third-party MCP clients at
  `mcp.atlassian.com/forge/<app-id>`.
- **Deterministic engine** (10 detectors, TypeScript, zero
  dependencies, runs fully inside the Forge `nodejs24.x` runtime —
  no external server, no API key required):
  reentrancy, unchecked low-level call, `tx.origin` auth,
  unprotected `selfdestruct`, caller-controlled `delegatecall`,
  unprotected sensitive functions, weak on-chain randomness,
  pre-0.8.0 overflow risk, uninitialized storage pointers,
  missing zero-address checks.

## Repo layout

```
manifest.yml            # Forge modules: jira:issuePanel, jira:projectPage,
                        #   rovo:mcp, action, function; scopes; runtime
package.json            # @forge/api, @forge/react, @forge/resolver
src/engine/             # detector engine (pure TS, zero deps)
  finding.ts            # Finding model, IDs (CS-<CODE>-<nnn>), ordering
  solidity.ts           # comment/string stripping, function + state-var
                        #   parsing, pragma range evaluation
  sha256.ts             # pure-TS SHA-256 (no node:crypto in Forge)
  detectors.ts          # the 10 deterministic detectors
  scanner.ts            # multi-file audit pipeline + sha256 snapshots
  report.ts             # Markdown + JSON rendering
  index.ts              # public surface
src/resolvers/          # Forge function handlers (Fase 2/3)
src/frontend/           # UI Kit 2 panel (Fase 2)
tests/                  # node:test suites (node --test)
  fixtures/             # vulnerable + clean contract per detector,
                        #   DemoVault (3 findings) + DemoVaultClean (0)
scripts/demo-audit.ts   # demo: audit DemoVault, print the report
docs/SETUP.md           # what the user must provide (Atlassian account)
```

## Run the tests

```sh
npm test            # node --test tests/*.test.ts
npx tsc --noEmit    # strict type-check
node scripts/demo-audit.ts   # demo audit of DemoVault
```

## Status (9 Dec 2026)

- [x] **Fase 0 — Setup:** Forge CLI 16.1.0, Node 24.22.1, app
      scaffolded manually (`forge create` needs an Atlassian login;
      see `docs/SETUP.md`). Manifest drafted from live Atlassian docs.
- [x] **Fase 1 — Engine port:** 10 detectors + parser ported from
      the Arbiter design spec; 22 fixtures; **22/22 tests green**
      (detector pairs, DemoVault 2 High + 1 Medium with stable IDs,
      DemoVaultClean 0 findings, scanner, reports, SHA-256 vectors);
      `tsc --noEmit` clean.
- [ ] **Fase 2 — Forge shell + Jira panel** (blocked on user login).
- [ ] **Fase 3 — `rovo:mcp` module** (blocked on user login + Rovo).
- [ ] **Fase 4 — Polish + submission pack** (README, public repo,
      installation link, demo video script <5 min).

## Origin

Pivoted from Arbiter Hacks V1 (students-only; user is not a
student). The Arbiter design spec (`docs/design.md`) and the Python
parsing foundation (`finding.py`, `solidity.py`) were salvaged as the
port specification; the detectors, scanner, report, fixtures, and
all tests were written new in TypeScript for the Forge runtime.

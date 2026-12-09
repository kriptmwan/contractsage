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
  `list_findings`, `explain_finding` — usable from the shipped
  **"ContractSage Auditor" agent** (`rovo:agent` module, prompt in
  `src/agent/prompt.md`) in Rovo Chat, and from third-party MCP
  clients at `mcp.atlassian.com/forge/<app-id>`.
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
                        #   rovo:mcp, rovo:agent, action, function; scopes; runtime
package.json            # @forge/api, @forge/react, @forge/resolver
src/agent/prompt.md     # shipped Rovo agent prompt (rovo:agent resource)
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
scripts/fix-imports.mjs  # build step: adds .js to extensionless imports
                        #   in dist/ (Forge bundler wants extensionless,
                        #   Node needs explicit .js) — see tsconfig notes
docs/SETUP.md           # what the user must provide (Atlassian account)
docs/MCP-TESTING.md     # how to test the rovo:mcp tools (Rovo Studio)
docs/demo-video-script.md  # <5 min demo video script + shot list
```

## Run the tests

```sh
npm test            # compile (tsc emit to dist/) → fix imports →
                    #   node --test dist/tests/*.test.js (44/44)
npx tsc --noEmit    # strict type-check
node dist/scripts/demo-audit.js   # demo audit of DemoVault (after npm test)
```

> **Import style (read before changing imports):** relative imports in
> `src/`, `tests/` and `scripts/` are **extensionless** (`./finding`,
> not `./finding.js` and not `./finding.ts`). The Forge bundler
> (webpack) only resolves extensionless imports — it has no
> `extensionAlias`, so `.js` does not resolve to `.ts`, and
> `.ts` imports need `allowImportingTsExtensions` + `noEmit`,
> which makes the bundler fail with "emitted no output".
> `tsconfig.json` therefore uses `module: esnext` +
> `moduleResolution: bundler` (no `noEmit`, no
> `allowImportingTsExtensions`), and `npm test` compiles to `dist/`
> then runs `scripts/fix-imports.mjs`, which adds explicit `.js`
> extensions to the emitted files so Node can run them.
> Do not reintroduce `.js`/`.ts` import extensions.

## Status (9 Dec 2026)

- [x] **Fase 0 — Setup:** Forge CLI 16.1.0, Node 24.22.1, app
      scaffolded manually. Manifest drafted from live Atlassian docs.
- [x] **Fase 1 — Engine port:** 10 detectors + parser ported from
      the Arbiter design spec; 22 fixtures; **22/22 tests green**
      (detector pairs, DemoVault 2 High + 1 Medium with stable IDs,
      DemoVaultClean 0 findings, scanner, reports, SHA-256 vectors);
      `tsc --noEmit` clean.
- [x] **Fase 2 — Forge shell + Jira panel:** resolvers (UI dispatcher
      via `makeResolver` + plain-function MCP handlers), UI Kit 2
      panel, 22 resolver tests; **44/44 tests green**. App
      registered (`ari:cloud:ecosystem::app/2f70e611-74b8-487d-ac5b-b115eeac44a9`),
      **`forge deploy` ✔** (development env, v2.0.0, then **v2.1.0
      redeployed 9 Dec 20:33 WIB** after the browser check),
      **`forge install` ✔** on
      https://contractsage-dev.atlassian.net (Jira, install
      0239bf86-e4ec-4563-85bc-04131ac399be, Up-to-date).
      Panel rendering in a live Jira issue: **browser checks 9 Dec
      20:28 + 20:48 WIB FAILED (skeleton only, no UI) — root cause
      found in the user's DevTools console: `index.jsx:405
      Uncaught ReferenceError: React is not defined` — the frontend
      imported only named hooks, never the `React` namespace, while
      Forge's webpack compiles JSX to `React.createElement`
      (classic runtime). Fixed with `import React, { useEffect,
      useState } from "react"` (Atlassian's own template pattern);
      **v2.3.0 deployed to development env**, tests 44/44, lint
      0 errors; browser re-check pending (see `docs/SETUP.md`
      §4).**
- [x] **Fase 3 — `rovo:mcp` module:** 3 actions
      (`audit-contract`, `list-findings`, `explain-finding`) in the
      manifest, handlers in `src/resolvers/mcp.ts`, test doc in
      `docs/MCP-TESTING.md`. Rovo is not included on the free Cloud
      Developer Bundle site (Atlassian-confirmed), so a **Forge
      demo site was provisioned 9 Dec 2026 (user-approved):
      https://one-atlas-kuiw.atlassian.net (active, expires
      2027-03-09), app installed (7b1315c7-69ff-4871-ac8b-aa73d49ba483,
      Up-to-date)**. **All three tools VERIFIED in Rovo Chat on the
      demo site 9 Dec 21:06 WIB** (expected 3 findings; the shipped
      agent was hand-built in Rovo Studio for that check). **`rovo:agent`
      module shipped in v2.4.0 (9 Dec 2026): "ContractSage Auditor"
      now ships with the app** (prompt `src/agent/prompt.md`, all
      three actions attached) — judges get the agent on install, no
      hand-built agent needed. Browser verification of the shipped
      agent pending (see `docs/SETUP.md` §5). MCP gateway answers
      401 to unauthenticated calls as expected, but that is generic
      and does not prove the tools are callable. See `docs/SETUP.md`
      §5.
- [x] **Fase 4 — Polish + submission pack:** public repo
      https://github.com/kriptmwan/contractsage (MIT, topics set),
      demo video script (`docs/demo-video-script.md`, <5 min).
      Remaining: **installation link for judges** (generate from the
      developer console — production env recommended; the dev-env
      install on the test site is not a judge link) and the
      **demo video recording** (script ready).

## Origin

Pivoted from Arbiter Hacks V1 (students-only; user is not a
student). The Arbiter design spec (`docs/design.md`) and the Python
parsing foundation (`finding.py`, `solidity.py`) were salvaged as the
port specification; the detectors, scanner, report, fixtures, and
all tests were written new in TypeScript for the Forge runtime.

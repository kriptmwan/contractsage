# ContractSage — demo video script (<5 min, target ~3:30)

Codegeist 2026 submission video (public YouTube, <5 min). Record at
1080p, capture the browser window only, no background music, clear
voiceover. Show the real app running on the developer site — no
mockups, no slides of code.

## Shot list + narration

### 0:00–0:20 — Hook (Jira issue + panel)
- **On screen:** a Jira issue open, ContractSage panel on the right.
- **Say:** "Smart contract bugs have cost millions — and they are
  usually found too late, outside the workflow. ContractSage brings
  the audit inside Jira: point it at a contract, get findings with
  evidence, and file them as issues in one click."

### 0:20–1:00 — Audit DemoVault (the panel)
- **On screen:** click **Load DemoVault**, then **Audit**. The table
  fills: 2 High + 1 Medium.
- **Say:** "Here is DemoVault, a small vault contract. One click —
  three findings: reentrancy in withdraw, an unprotected rescue
  function, and an unchecked low-level call. Every finding has a
  severity, a file and line, and the exact code that triggered it."

### 1:00–1:50 — Finding detail → Jira issue
- **On screen:** click **Details** on CS-REENT-001: description,
  snippet, recommendation. Click **Create Jira issue** — the issue
  is created (Highest priority, labels contractsage + reentrancy);
  open it and show the evidence in the description.
- **Say:** "Each finding carries its evidence — the snippet, the
  detector that fired, and the fix. One click files it as a Jira
  issue, priority mapped from severity, so the audit becomes work
  the team can track."

### 1:50–2:40 — Rovo MCP tools (the bonus)
- **On screen:** the "ContractSage Auditor" agent that ships with
  the app (Rovo Chat on the demo site — no Studio setup needed).
  Ask it to audit a pasted contract, then "explain CS-REENT-001".
  Show the agent calling the tools and relaying the answers.
- **Say:** "The same engine is exposed as MCP tools. A Rovo agent
  can audit a contract and explain any finding — same deterministic
  results, no separate backend, no API key."

### 2:40–3:20 — "The detector never hallucinates"
- **On screen:** paste the clean vault
  (`tests/fixtures/DemoVaultClean.sol` — same vault with all three
  findings fixed) into the panel textarea, click **Audit** — 0
  findings. (The panel has no report/export view and no clean-vault
  loader button, so paste the file contents; verified 10 Dec 2026:
  the panel shows no Markdown/JSON report or SHA-256 — do not
  narrate those as on-screen.)
- **Say:** "The rule behind everything: the detector never
  hallucinates. Findings come from code analysis only. And a clean
  contract scores zero — no false alarms to chase."

### 3:20–3:30 — Close
- **On screen:** repo + installation link on screen.
- **Say:** "ContractSage — smarter code reviews, inside Jira.
  Built on Forge for Codegeist 2026."

## Recording checklist

- [ ] App deployed + installed on the demo site; DemoVault audits
      2 High + 1 Medium; clean vault 0 findings (verify before
      recording — do not record a failing demo).
- [ ] Rovo agent ships with the app (manifest `rovo:agent`,
      provenance proven 10 Dec 2026) with the three tools attached.
- [ ] Browser zoom 100%, notifications silenced, no personal data
      visible (no API keys, no other accounts).
- [ ] Export <5 min, upload as **public** YouTube video, link it in
      the Devpost submission.

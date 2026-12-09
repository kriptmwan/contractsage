# Testing the Rovo MCP tools

The `rovo:mcp` module (`contractsage-mcp`) exposes three tools:
`audit-contract`, `list-findings`, `explain-finding`. They run the
same deterministic engine as the Jira panel — no LLM, no invented
findings.

## Prerequisites (all blocked on user login — see docs/SETUP.md)

1. `forge register` (real app id in `manifest.yml`), `forge deploy`,
   `forge install` on `https://contractsage-dev.atlassian.net` (Jira).
2. **Rovo activated — NOT possible on the free Cloud Developer Bundle
   site** (see `docs/SETUP.md` §5). Rovo is not included on Free
   plans; Atlassian's confirmed answer is to use a **Forge demo site**
   instead: `forge site provision`, `forge deploy`,
   `forge install --demo-site` (enterprise editions incl. Rovo,
   90 days, one per developer). Without Rovo on the site, the tools
   exist but no Rovo Studio agent can call them. The MCP gateway
   (`mcp.atlassian.com/forge/<app-id>`) answers 401 `invalid_token`
   to unauthenticated calls — expected, and generic (a bogus UUID
   gets the same), so it does not prove the tools are callable.

## Test 1 — Shipped agent (v2.4.0+)

The manifest now ships the agent with the app (`rovo:agent`
module `contractsage-auditor`, prompt in `src/agent/prompt.md`,
all three actions attached). No hand-built agent in Rovo Studio
is needed anymore.

1. On the demo site, open **Rovo Chat** → agent selector → the
   **"ContractSage Auditor"** agent should be listed. Select it
   (no Browse Agents / Enable / Create agent step).
2. Chat with the agent:
   - `Audit this contract: <paste the DemoVault source>` — expect a
     summary: 3 findings (2 High + 1 Medium) with IDs `CS-REENT-001`,
     `CS-UNPROT-001`, `CS-UCHECK-001`.
   - `List the findings` — expect the same 3 findings with file:line.
   - `Explain CS-REENT-001` — expect the plain-language explanation
     with the code snippet and the fix.
3. Cross-check: the same audit in the Jira panel must show the same
   IDs — the panel and the tools share one engine and one stored
   "last audit" per site.

**Line numbers — panel vs Rovo:** the panel reports DemoVault
lines :21 / :26 / :31; an earlier Rovo audit (hand-built agent,
9 Dec 21:06 WIB) reported :20 / :26 / :33. The engine is
deterministic — the frontend's embedded DemoVault is
byte-identical to `tests/fixtures/DemoVault.sol`, so the panel
numbers are canonical for the exact fixture. The Rovo shift came
from the LLM agent re-emitting the pasted source with small
whitespace differences before invoking `audit-contract`. The
shipped agent's prompt forbids reformatting (pass source exactly
as given) and prefers `repoUrl` when a repo URL is given (the
tool fetches the exact files). To reproduce exact line numbers,
use the panel's Load DemoVault or a repo URL.

## Test 1 (legacy) — Hand-built Rovo Studio agent (pre-v2.4.0)

Before v2.4.0 the manifest shipped tools only, so verification
needed a manual agent. Kept for reference:

1. In Jira, open **Ask Rovo** (top menu) → agent selector →
   **Create agent** → **skip to manual step**.
2. In **Tools** → **Add tools** → **Connected apps** → select
   **ContractSage** → tick the three tools → **Add** → **Publish**
   the agent (e.g. name it "ContractSage Auditor").
3. Chat with the agent as in Test 1 above.

Note: that manual flow also required enabling "Expose tools to
MCP-compatible apps" in Administration first. That toggle gates
the remote MCP gateway for third-party clients (Test 2), not
first-party Rovo agents — the shipped agent is expected to appear
without it (to be confirmed by browser verification).

## Test 2 — Third-party MCP client (Preview)

1. A site/org admin enables exposure: **admin.atlassian.com → Apps →
   Sites → contractsage-dev → Connected apps → ContractSage** → turn
   on the tools (per installation).
2. Add a remote MCP server to the client:
   `https://mcp.atlassian.com/forge/<app-id-uuid>` (the UUID part of
   `app.id` in `manifest.yml`, after `forge register`).
3. Complete the OAuth 2.1 consent screen (pick the site, review
   scopes, approve). Then call the three tools as in Test 1.
4. Note: these tools never call Jira APIs — they only run the engine
   and read the app's stored last audit — so the known `asUser()`
   consent issue for remote clients does not apply to them.

## Troubleshooting

- **Tools don't appear in Rovo Studio:** redeploy + reinstall after
  any manifest change; confirm Rovo is activated on the site.
- **Shipped agent doesn't appear in Rovo Chat:** confirm the app
  version is v2.4.0+ on the site (`forge install list`:
  Up-to-date) and Rovo is active there (demo site, not the free
  bundle site). If it still does not appear, check whether the
  "Expose tools to MCP-compatible apps" toggle matters for this
  site (Administration → Connected apps → ContractSage) and
  record the outcome — the shipped agent is expected to appear
  without it, but this is the first thing to test if it doesn't.
- **`list-findings` / `explain-finding` say "no audit yet":** run
  `audit-contract` (or an audit in the Jira panel) first — the tools
  read the site's stored last audit.
- **Deploy fails with "app should NOT have additional property
  'rovo'":** you are on CLI 16.1.0, which predates the `app.rovo`
  metadata. The manifest intentionally omits it (see the comment in
  `manifest.yml`). Add it only before a deployment after 5 Jan 2027.

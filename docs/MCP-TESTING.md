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

## Test 1 — Rovo Studio custom agent

1. In Jira, open **Ask Rovo** (top menu) → agent selector →
   **Create agent** → **skip to manual step**.
2. In **Tools** → **Add tools** → **Connected apps** → select
   **ContractSage** → tick the three tools → **Add** → **Publish**
   the agent (e.g. name it "ContractSage Auditor").
3. Chat with the agent:
   - `Audit this contract: <paste the DemoVault source>` — expect a
     summary: 3 findings (2 High + 1 Medium) with IDs `CS-REENT-001`,
     `CS-UNPROT-001`, `CS-UCHECK-001`.
   - `List the findings` — expect the same 3 findings with file:line.
   - `Explain CS-REENT-001` — expect the plain-language explanation
     with the code snippet and the fix.
4. Cross-check: the same audit in the Jira panel must show the same
   IDs — the panel and the tools share one engine and one stored
   "last audit" per site.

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
- **`list-findings` / `explain-finding` say "no audit yet":** run
  `audit-contract` (or an audit in the Jira panel) first — the tools
  read the site's stored last audit.
- **Deploy fails with "app should NOT have additional property
  'rovo'":** you are on CLI 16.1.0, which predates the `app.rovo`
  metadata. The manifest intentionally omits it (see the comment in
  `manifest.yml`). Add it only before a deployment after 5 Jan 2027.

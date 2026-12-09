# Setup — what is needed from the user (Atlassian account + site)

ContractSage for Jira is a Forge app. Everything that can be built
locally is already built (engine + tests green). The remaining steps
need the user's Atlassian account — the agent cannot create one.

## 1. Atlassian account (free)

Create an account at https://id.atlassian.com (any email the user
controls). This is the account that will own the Forge app.

## 2. Atlassian Cloud developer site (free)

The app must be installed somewhere to test it. Options, in order:

1. **Developer site (recommended):** get a free Atlassian Cloud
   developer license at https://developer.atlassian.com/platform/forge/getting-started/
   — a `*.atlassian.net` site with Jira Cloud, free, no card.
   (A `forge install --demo-site` also works: a demo site with
   seeded data, active 90 days.)
2. **An existing Jira Cloud site the user administers.**

What the agent needs back: the site URL (e.g.
`https://<name>.atlassian.net`).

## 3. API token (for `forge login` on the VM)

1. Go to https://id.atlassian.com/manage-profile/security/api-tokens
2. Create API token → copy it.
3. Give it to the agent **only through the secure credential flow**
   (never paste it in chat). The agent runs:
   `forge login` (interactive) or sets `FORGE_EMAIL` +
   `FORGE_API_TOKEN` for non-interactive login.

## 4. What the agent does once logged in

```
forge register            # assigns the real app id
# → replace the placeholder app.id in manifest.yml
forge deploy              # build + deploy to the development environment
forge install             # install on the user's developer site (Jira)
```

Then: open a Jira issue → the ContractSage panel renders → audit a
contract → verify findings + "Create Jira issue" works → verify the
`rovo:mcp` tools appear in Rovo Studio.

## 5. Rovo activation (for the MCP bonus)

The `rovo:mcp` tools are usable in Rovo Studio only if Rovo is
activated on the site. If the developer site does not have Rovo,
enable it from the site admin (Atlassian Administration) or use a
site where Rovo is available. External (third-party) MCP clients
additionally need a site/org admin to enable exposure per
installation (Apps → Sites → your site → Connected apps).

## 6. What is NOT needed

- No credit card, no paid Forge tier (free tier covers this app).
- No Forge LLM credits (the engine is deterministic; the LLM
  reviewer, if added, calls the user's own free LLM connectors
  from the Forge backend — keys via Forge env vars, never in repo).
- No Devpost registration for the build itself (registration +
  submission are the user's step, before 23 Dec 2026 03:00 WIB).

## Status

- [x] Fase 0: Forge CLI 16.1.0 installed, Node 24.22.1, app scaffolded
      manually (`forge create` needs login), manifest drafted from live docs.
- [x] Fase 1: TypeScript engine ported + 22 tests green (see README).
- [ ] Fase 2: Jira panel + resolvers (needs login to deploy/install).
- [ ] Fase 3: `rovo:mcp` tools (needs login + Rovo on the site).
- [ ] Fase 4: README + repo + video script + submission pack.

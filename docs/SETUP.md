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

**Done 9 Dec 2026 (all verified from the VM):** login as Kript31 mwan
(kriptmwan@gmail.com); developer space `contractsage`
(ca030be1-622d-449d-ba16-069adf890c6f); `forge register` →
app `ari:cloud:ecosystem::app/2f70e611-74b8-487d-ac5b-b115eeac44a9`;
`forge deploy` ✔ (development, v2.0.0); `forge install` ✔ on
https://contractsage-dev.atlassian.net (Jira; install
0239bf86-e4ec-4563-85bc-04131ac399be; `forge install list`:
Up-to-date). Developer console:
https://developer.atlassian.com/console/myapps/2f70e611-74b8-487d-ac5b-b115eeac44a9/overview

**Browser verification 9 Dec 20:28 WIB — FAILED on core flows:**
panel "ContractSage Audit DEV" showed only skeleton bars on KAN-1
and the project page (no textarea, no Run Audit, no findings, no
error) after reloads + minutes of waiting; Rovo not active on the
site (see §5). Project "ContractSage Test" (KAN) + issue KAN-1
"Test audit" were created by the browser task for this check.

**Diagnosis (VM, 9 Dec 20:33 WIB):**
- Install Up-to-date (v2), `forge lint` 0 errors, `npm test` 44/44,
  `forge logs` (incl. `-s 2d`, grouped) EMPTY — the resolver was never
  invoked, i.e. the frontend never mounted / never called the backend.
- The frontend bundle builds correctly: fresh `forge build --inspect`
  produces main.js (234 KB) containing the full app code (DemoVault,
  "ContractSage Audit", "Load DemoVault"); manifest `resources` correct;
  all UI Kit components used exist at runtime in @forge/react 11.17.0.
  No code defect found in the panel, resolver, or bundle.
- Most likely cause: **deployment propagation lag.** The first-ever
  deploy (v2.0.0) finished 20:13 WIB and the browser test ran 20:18–
  20:28 WIB — 5 minutes later — before the dev-environment assets had
  propagated. Contributing factor: the browser session itself was slow
  (an Atlassian admin sub-page also stalled on a spinner).
- Fix applied: **redeployed v2.1.0 to the development environment
  9 Dec 20:33 WIB** (`forge deploy -e development` ✔, install still
  Up-to-date, lint 0 errors, tests 44/44). No code change was needed.
- **Re-check 9 Dec 20:48–20:54 WIB — FAILED identically, so the
  propagation-lag theory is DISPROVEN.** After the v2.1.0 redeploy +
  a hard reload at 20:48 WIB (15 min after deploy), the KAN-1 panel
  still showed only skeleton bars — no heading, no project-key field,
  no textarea, no buttons. Audit + "Create Jira issue" still untested.
- **Real root cause found from the user's DevTools console
  (9 Dec 20:58 WIB):** `index.jsx:405 Uncaught ReferenceError:
  React is not defined`. Line 405 is the last line of
  `src/frontend/index.jsx`: `ForgeReconciler.render(<App />);`.
  The file imported only named hooks (`import { useEffect, useState }
  from "react"`) and never imported the `React` namespace — but
  Forge's webpack compiles `.jsx` with
  `@babel/plugin-transform-react-jsx` using pragma
  `React.createElement` (classic JSX runtime; verified in
  `@forge/bundler/out/config/nativeui.js`), so the very first JSX
  evaluation threw and the frontend died before mounting. That also
  explains the empty `forge logs`: the resolver was never invoked.
  `tsc` stayed clean because tsconfig uses `jsx: react-jsx`
  (automatic runtime) — but tsc does not build the frontend bundle;
  Forge's webpack does. All other console output was noise (user's
  wallet extensions, Jira-internal 404s, Jira deprecations).
- **Fix (9 Dec ~21:00 WIB):** `import React, { useEffect, useState }
  from "react";` in `src/frontend/index.jsx` — the exact pattern in
  Atlassian's own UI Kit 2 templates/docs (Forge Quest, UI Kit
  overview: `import React, { useEffect } from 'react'`). Verified:
  `npm test` 44/44, `tsc --noEmit` clean, `forge lint` 0 errors;
  rebuilt bundle (main.js 233,901 bytes) includes the React module;
  a direct Babel transform with Forge's own plugin config confirms
  the output is `React.createElement(App, null)` with `React` now
  bound to the bundled React import. **Deployed v2.3.0 to the
  development environment** (`forge deploy -e development` ✔); both
  installs Up-to-date (bundle site 0239bf86… + demo site 7b1315c7…).
- **Re-check rules for the browser:** open the KAN-1 issue page
  (no waiting needed — this is a code fix, not propagation); the
  panel must now render heading + "Jira project key" (KAN) +
  textarea + Audit / Load DemoVault / Clear buttons. Click Load
  DemoVault → Audit → expect 3 findings (2 High + 1 Medium:
  CS-REENT-001, CS-UNPROT-001, CS-UCHECK-001); Details → Create Jira
  issue → new issue in KAN. If the skeleton persists, capture the
  DevTools console errors verbatim again — `forge tunnel` + live
  browser debugging is the next step, not another blind redeploy.

**Still pending — needs a browser (cannot be done from the VM):**
1. Open a Jira issue on contractsage-dev.atlassian.net and confirm
   the ContractSage panel renders, Audit runs on DemoVault, and
   "Create Jira issue" creates an issue with the finding evidence.
2. Open Rovo Chat on the **demo site**
   https://one-atlas-kuiw.atlassian.net (NOT the bundle site —
   Rovo is proven absent there) and confirm the three
   `rovo:mcp` tools (`audit_contract`, `list_findings`,
   `explain_finding`) appear and run: agent selector →
   Browse Agents → find the agent → Enable, then ask it to
   audit the DemoVault contract.
3. **Installation link for judges:** generate it in the developer
   console (production environment recommended — the current
   install is the *development* env on the test site; judges need
   their own install link). Do this before the 23 Dec 2026
   submission deadline.

## 5. Rovo activation (for the MCP bonus)

**Verdict (researched 9 Dec 2026): Rovo is NOT included on the free
Cloud Developer Bundle site.** Atlassian's own docs: Rovo is
automatically turned on for Standard, Premium and Enterprise plans
only; Free plans get no Rovo and no Rovo credit allowance. Atlassian
confirmed in the Developer Community, for exactly this Codegeist
situation: "The Cloud developer site does not include Rovo. We
recommend using a demo site instead." There is no toggle, Beta
switch or admin setting on the bundle site that turns Rovo on —
the browser check 9 Dec 20:28 WIB confirmed it: no Rovo in the app
switcher, /rovo and /rovo/studio are dead links, admin shows
0 agents / 0 credits, and Studio's site selector shows "No options".

**The documented free route — Forge demo site (no payment):**
```
forge site provision     # once; creates one demo site per developer,
                         # enterprise editions of Jira + Confluence +
                         # Jira Service Management + Rovo, active 90 days
forge deploy             # (already done for the dev env)
forge install --demo-site   # cannot combine with --site; add
                         # --product jira -e development if needed
```
Then in Rovo Chat: agent selector → Browse Agents → find the agent
→ Enable. (If `forge site provision` prints "Status: FAILED", run it
again — the site is usually created anyway and the second run shows
its URL.) The demo site covers the whole Codegeist window (90 days).

**Done 9 Dec 2026 (user approved "Gas, provision demo site Forge",
verified from the VM):** demo site provisioned —
https://one-atlas-kuiw.atlassian.net (site name `one-atlas-kuiw`,
status active, expires 2027-03-09, enterprise editions incl. Rovo).
The first `forge site provision` watch timed out ("Provisioning
timed out. You can close this window — the job will continue in the
background."); the second run reported "You already have a demo site"
with the URL above — only ONE demo site exists, nothing was
provisioned twice. `forge deploy` ✔ (development, v2.2.0) +
`forge install --demo-site --environment development --product jira`
✔ (install 7b1315c7-69ff-4871-ac8b-aa73d49ba483, `forge install list`:
Up-to-date). The bundle-site install on
contractsage-dev.atlassian.net (0239bf86…) was NOT changed. No
payment or card was requested at any point.

**Routes NOT recommended / blocked:**
- Paid-plan trial (Standard 14 days / Premium 30 days): the org admin
  must use a **verified business domain** — Atlassian states Rovo
  cannot be enabled on sites whose org is registered with a generic
  domain such as **gmail.com**. Our org admin is kriptmwan@gmail.com,
  so a trial will very likely fail at that check. Needs a user
  decision anyway (trial = time-boxed, and pay-as-you-go billing for
  Rovo credits above allowance has applied since 3 Dec 2026).
- Codegeist 2024 FAQ mentioned a free 30-day Rovo trial via
  admin.atlassian.com → Products → Add Products → Rovo (no card).
  That is 2024 information and does not override the gmail.com
  domain restriction above.
- Open Source licence (100% off Standard for OSI-approved projects):
  ContractSage is MIT on GitHub, so it might qualify, but it is an
  application process with uncertain timing — not a same-day fix.

**What is verified without Rovo:** the `rovo:mcp` tools exist in the
deployed manifest and the app deploys cleanly. The MCP gateway at
`mcp.atlassian.com/forge/<app-id>` answers 401 `invalid_token` to
unauthenticated calls (expected — it demands OAuth Bearer). That 401
is generic (a bogus UUID gets the same), so it does NOT prove the
three tools are callable; a real tool call needs an OAuth-authenticated
MCP client (browser consent flow) or Rovo on a demo site. Third-party
MCP clients additionally need a site/org admin to enable exposure per
installation (Apps → Sites → your site → Connected apps) — see
`docs/MCP-TESTING.md` Test 2.

## 6. What is NOT needed

- No credit card, no paid Forge tier (free tier covers this app).
- No Forge LLM credits (the engine is deterministic; the LLM
  reviewer, if added, calls the user's own free LLM connectors
  from the Forge backend — keys via Forge env vars, never in repo).
- No Devpost registration for the build itself (registration +
  submission are the user's step, before 23 Dec 2026 03:00 WIB).

## Status

- [x] Fase 0: Forge CLI 16.1.0 installed, Node 24.22.1, app scaffolded
      manually, manifest drafted from live docs.
- [x] Fase 1: TypeScript engine ported + 22 tests green (see README).
- [x] Fase 2: Jira panel + resolvers — **deployed + installed**
      (9 Dec 2026, see §4). Panel rendering in live Jira: pending
      browser verification.
- [x] Fase 3: `rovo:mcp` tools — code + manifest done, deployed.
      Demo site provisioned + app installed 9 Dec 2026
      (https://one-atlas-kuiw.atlassian.net, install
      7b1315c7-69ff-4871-ac8b-aa73d49ba483, Up-to-date). Rovo
      visibility: pending browser verification on the demo site
      (Rovo Chat → Browse Agents → Enable).
- [x] Fase 4: README updated, public repo
      https://github.com/kriptmwan/contractsage (MIT), video script
      written. Remaining: installation link for judges (developer
      console, production env) + demo video recording.

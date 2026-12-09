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
1. ~~Open a Jira issue on contractsage-dev.atlassian.net and confirm
   the ContractSage panel renders, Audit runs on DemoVault, and
   "Create Jira issue" creates an issue with the finding evidence.~~
   **VERIFIED 9 Dec 21:06 WIB (v2.3.0):** panel renders fully on
   KAN-1, Load DemoVault → Audit returns exactly 3 findings
   (2 High + 1 Medium), Details → Create Jira issue created
   **KAN-2** ("[CS-REENT-001] Reentrancy…" — DemoVault.sol:21,
   labels contractsage + reentrancy, reporter Kript31 mwan, To Do).
   Small note: panel line numbers (:21, :31) differ 1–2 lines from
   the Rovo audit (:20, :33) — IDs and severities identical; cause
   found (see §5 "Line numbers"): the Rovo audit's source passed
   through the LLM agent, which re-emitted it with small whitespace
   differences; the engine is deterministic on identical input.
   The shipped agent's prompt now forbids reformatting (see §5).
2. ~~Open Rovo Chat on the **demo site**
   https://one-atlas-kuiw.atlassian.net (NOT the bundle site —
   Rovo is proven absent there) and confirm the three
   `rovo:mcp` tools (`audit_contract`, `list_findings`,
   `explain_finding`) appear and run: agent selector →
   Browse Agents → find the agent → Enable, then ask it to
   audit the DemoVault contract.~~
   **VERIFIED 9 Dec 21:06 WIB (v2.2.0):** all three tools responded
   in Rovo Chat on the demo site and returned the expected audit
   (3 findings, 2 High + 1 Medium; list-findings returned the
   stored audit; explain-finding explained CS-REENT-001 with the
   fix). This required two manual steps — enable "Expose tools to
   MCP-compatible apps" in Administration and hand-build the
   "ContractSage Auditor" agent in Rovo Studio — because the
   manifest shipped tools only. **Fixed by the `rovo:agent` module
   (v2.4.0, see §5): the agent now ships with the app.**
3. **Installation link for judges:** ~~generate it in the developer
   console (production environment recommended — the current
   install is the *development* env on the test site; judges need
   their own install link). Do this before the 23 Dec 2026
   submission deadline.~~
   **DONE 10 Dec 2026 ~06:57 WIB:** production deploy
   (`forge deploy -e production` ✔, version 2.0.0, deployed
   9 Dec 23:49 UTC; working tree clean at commit ae2d659, so
   production code is identical to verified dev v2.4.0) +
   distribution "Sharing with anyone" enabled in the developer
   console (Company "Muhammad Wani", support kriptmwan@gmail.com,
   privacy https://github.com/kriptmwan/contractsage/blob/main/PRIVACY.md,
   terms https://github.com/kriptmwan/contractsage/blob/main/TERMS.md,
   personal data "No"; confirmation "Distribution controls
   updated"). Judge installation link (production 2.0.0, Jira):
   https://developer.atlassian.com/console/install/2f70e611-74b8-487d-ac5b-b115eeac44a9?signature=AYABeAFkZGV2ZWxvcGVyLmF0bGFzc2lhbi5jb20uYXV0aC5hdGxhc3NpYW4ubmV0fDI2MzA0NzYyNi1jMTg4LTRlOWEtODNlZC1lOGQ0NzdlZDExMTR8MTE3NTA2MzUzOA%3D%3D&uuid=8e09c9c9-1f76-4c34-8efb-dbfbcb47e3f0&xdm_e=https%3A%2F%2Fdeveloper.atlassian.com&xdm_c=channel-install-2f70e611-74b8-487d-ac5b-b115eeac44a9&xdm_p=1&app_key=ari%3Acloud%3Aecosystem%3A%3Aapp%2F2f70e611-74b8-487d-ac5b-b115eeac44a9
   Nothing installed on any site via this link; nothing submitted
   to the Marketplace.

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

**`rovo:agent` module shipped (v2.4.0, 9 Dec 2026, user-approved):**
the manifest now defines the agent "ContractSage Auditor"
(`contractsage-auditor`, prompt in `src/agent/prompt.md` as a
resource, all three actions attached), so the agent ships WITH the
app and should appear in Rovo Chat's agent list right after
install — no hand-built agent in Rovo Studio needed. Deployed to
the development environment; both installs Up-to-date (bundle site
0239bf86… + demo site 7b1315c7…). The `app.rovo` lint warning is
unchanged (same single warning as before; metadata only becomes
mandatory 5 Jan 2027 and CLI 16.1.0 rejects adding it now).
**Provenance PROVEN 10 Dec 2026 06:34–06:42 WIB:** hand-built
Studio agent deleted, manifest-shipped agent (profile
0b8f9cb5…) remained and passed the DemoVault audit (:21/:26/:31).
**Production deployed 10 Dec 2026 ~06:49 WIB** (version 2.0.0)
+ judge installation link generated — see §4 item 3.

**"Expose tools" toggle — what it does and does not gate:** the
toggle ("Expose tools to MCP-compatible apps", Administration →
Connected apps) gates the *remote MCP gateway*
(`mcp.atlassian.com`) for third-party MCP clients — see
`docs/MCP-TESTING.md` Test 2. It is NOT what makes a first-party
Rovo agent appear: the `rovo:agent` module's `actions` reference
the `action` modules directly, and the agent is defined in the
manifest, so per the official Rovo Agent docs it ships with the
app. Whether the shipped agent appears in Rovo Chat without that
toggle is expected per the docs and is **CONFIRMED by the
provenance test 10 Dec 2026 06:34–06:42 WIB (device browser):**
the hand-built Studio agent ("Rovo Agent by Kript31 mwan",
Live v1, profile 4cb10149-11cd-493e-81af-a636e21327eb) was
DELETED and confirmed gone; after 90 seconds a DIFFERENT
"ContractSage Auditor" remained — profile
0b8f9cb5-c9e8-4abd-aa4c-5f70082909ea, "Rovo Agent by
ContractSage", tools without the "(development)" suffix,
"Forge agents built with code" markers — i.e. the
manifest-shipped agent, proven to survive on its own. A quick
DemoVault audit with it returned exactly 3 findings (2 High +
1 Medium) at the canonical lines :21/:26/:31. Caveat: this does
not prove a fresh site with the toggle off shows the agent —
the demo site's toggle was already Enabled.

**Line numbers — panel vs Rovo (cause found, no engine fix
needed):** the panel audit reported DemoVault lines :21 / :26 /
:31 and the Rovo audit :20 / :26 / :33. The frontend's embedded
DemoVault (`src/frontend/index.jsx` `DEMO_CONTRACT`) is
byte-identical to `tests/fixtures/DemoVault.sol` (1,041 chars
each, fixture unchanged since the first commit), and the engine's
`lineOf` is deterministic (1-based from offsets) — so the panel
numbers are the canonical ones for the exact fixture, and the
Rovo audit ran on slightly different source text. The only
mechanism in that path is the LLM agent re-emitting the pasted
source when invoking `audit-contract` (the observed shifts fit:
SPDX line dropped + blank lines moved — −1 at reentrancy, 0 at
rescue, +2 at the unchecked call). The shipped agent's prompt now
forbids reformatting ("pass source EXACTLY as given") and prefers
`repoUrl` when a repo URL is given (the tool fetches the exact
files). Judges reproducing numbers should use the panel's Load
DemoVault or a repo URL.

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
      7b1315c7-69ff-4871-ac8b-aa73d49ba483, Up-to-date). **All three
      tools VERIFIED in Rovo Chat on the demo site 9 Dec 21:06 WIB**
      (expected 3 findings; list-findings returned the stored
      audit; explain-finding explained CS-REENT-001 with the fix).
      **`rovo:agent` module shipped in v2.4.0 (9 Dec 2026):**
      "ContractSage Auditor" ships with the app (prompt
      `src/agent/prompt.md`, all three actions attached) — no
      hand-built agent needed. **Provenance PROVEN 10 Dec 2026
      06:34–06:42 WIB** (hand-built agent deleted; manifest agent
      profile 0b8f9cb5… remained, DemoVault audit :21/:26/:31).
      **Production 2.0.0 deployed 10 Dec 2026 ~06:49 WIB.**
- [x] Fase 4: README updated, public repo
      https://github.com/kriptmwan/contractsage (MIT), video script
      written. **Installation link for judges DONE 10 Dec 2026
      ~06:57 WIB** (production 2.0.0, "Sharing with anyone",
      link in §4 item 3). Remaining: demo video recording +
      Devpost registration/submission before 23 Dec 2026 03:00 WIB.

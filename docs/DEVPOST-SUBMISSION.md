# Codegeist 2026 — Devpost Submission Copy

## Project Name
**ShipGate — Context-Aware Release Confidence Engine**

## Live Links & Identifiers
- **Demo Video (Public YouTube)**: `https://youtu.be/NSRqouGvK74`
- **Atlassian Forge App ID**: `ari:cloud:ecosystem::app/6a260b0e-b19d-436e-b889-b779033ef511`
- **Runs on Atlassian Eligible**: Yes (Forge Production v2.1.0 deployed Dec 4, 2026 — zero external egress)
- **Interactive Web Playground & Architecture Hub**: `https://lukaslabs.top/shipgate/`
- **Quick Judge Install Redirect**: `https://lukaslabs.top/shipgate/install`
- **Judge Installation Link (Jira + Confluence)**: `https://developer.atlassian.com/console/install/6a260b0e-b19d-436e-b889-b779033ef511?signature=AYABeB6oNhPApJRGTcMFN%2BbR0PAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJaxfdnBihdrojA2oA%2FXbKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIeJTQjjOjPjWIrn1AIBEIA7tYQ3w%2BE%2F5837gAvVU8l27nDw1Z4eKh9X8REgzKi%2BxNE2JvqL3hGJ6SGrpDSZri8%2Bt5c1kCdgguxmdawAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFISnUQ7Y2EvWt%2BkkBaZk28AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMtFIesr5DM1q3HkNZAgEQgDv5bXCRmZ0JkzqaBO49eHaKmcdmRjQdDesQwlHokiiYPRD5JCcmay2UKPRMKgGkToObXNUGjsLKR9Hf8wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVYdKsdFmoIsIMBzjNaxC1gAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwD3CNjYKq72Cxd%2FdECARCAO4G9KyKOUbUFw7beDssYZ7xSyWIwtuvXr%2BR17yIH91mVxovR9SNwjWHH3R6rt59zv8%2BMbZ9YoptfwlsAAgAAAAAMAAAQAAAAAAAAAAAAAAAAANo25xOhOym7oGMAztN2vjb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLc9U5H7KKixctWzIffPHr7Snz1Rv4ZhgueRbQSnMbxsPRXvDRHGMMe%2BP%2Bk4%2Bems70NmtFgbLRcLs3Nj1oSVwbtLqo%3D&product=jira&product=confluence`
- **Public GitHub Repository**: `https://github.com/oneguo-boop/codegeist-shipgate`
- **Product, Privacy & Support Page**: `https://lukaslabs.top/shipgate/`
- **App Icon (512×512 PNG)**: `https://lukaslabs.top/shipgate/icon.png`

## Tagline (max 60 chars)
Context-aware release gates for Jira, Rovo Agents & MCP.

## Primary Track
**Apps for Software Teams**

## Selected Bonus Prize Category
**Best App with Atlassian MCP** (`rovo:mcp` module `shipgate-mcp` exposing **6 deterministic Forge actions** as MCP tools — including a read-only counterfactual **`simulate-ship-remediation`** What-If engine — paired natively with `rovo:agent` `ShipGate Commander`, `rovo:skill` `ship-readiness-audit`, and parallel Atlassian Teamwork Graph workload & cross-project context analytics via `requestTeamworkGraph`).

---

## Inspiration
Every engineering team has shipped a feature that looked "Done" on the Jira board — only to discover post-deploy that a linked P1 blocker was still open, the Confluence rollback runbook was missing, a sibling incident was actively burning in the same component, or an AI coding assistant merged a PR without seeing organizational risk context.

Critical release context already lives across **Jira, Confluence, and Atlassian's Teamwork Graph** — it's just fragmented across tabs and invisible to both release leads and AI coding agents. We built **ShipGate** to turn connected Atlassian context into a deterministic, auditable **SHIP / CAUTION / HOLD** gate right inside Jira, Rovo, and MCP-connected IDEs.

## What It Does
ShipGate runs **100% natively on Atlassian Forge** (zero external servers, zero data egress, zero external LLM API keys required) and delivers four tightly integrated workflows:

1. **Jira Issue Panel (`ShipGate Readiness`)**:
   - Evaluates any Jira issue across **6 deterministic context pillars (0–100 score)**:
     1. *Blockers & Dependency Graph* (25 pts)
     2. *Spec & Acceptance Criteria* (20 pts — real ADF parsing for acceptance criteria, checklists, test/rollback notes)
     3. *Confluence Spec & Rollback Runbook* (20 pts — inspects linked Confluence Storage Format pages for Rollback & Test Plan sections + freshness)
     4. *Atlassian Teamwork Graph Context* (10 pts — parallel `requestTeamworkGraph` GraphQL queries analyzing linked graph entities, active assignee workload risk tiers, and cross-project context-switching spread)
     5. *Incident & Regression Risk* (15 pts — live `/rest/api/3/search/jql` scan for active bugs/incidents in the same project/component)
     6. *Team Policy & Ownership* (10 pts — configurable thresholds, 1-click governance presets, owner check, and mandatory release labels)
   - Includes a deterministic **Counterfactual "Path to SHIP" What-If Simulator** (exact `+X pts` deltas, greedy shortest cumulative sequence from `HOLD -> SHIP`, interactive What-If toggles, and mathematical proof that 72h waivers elevate `CAUTION -> SHIP` while never bypassing open hard blockers), one-click **Generate Confluence Release Brief** (creates a structured Confluence REST API v2 page with Rollback & Test Plan and remote-links it back to Jira), **Post Gate Comment** (clean ADF table + Fastest Path to SHIP), **Copy-Ready PR/Slack Markdown Gate Badge**, and a Forge KVS **Confidence Drift `LineChart`**.

2. **Jira Project Control Tower (`jira:projectPage`)**:
   - Audits open issues across an entire Jira project or `fixVersion`, displaying a native Atlassian Design System **`DonutChart`** verdict distribution, a **6-Pillar Systemic Bottleneck `HorizontalBarChart`**, verdict quick-filters (`ALL / HOLD / CAUTION / SHIP`), risk-sorted `DynamicTable`, **Release Gate Policy Editor** with 1-click governance presets (*Balanced Engineering*, *Strict Production / SOC2*, *Fast Canary*), full **Audit Trail**, live MCP invocation reference, and a one-click **Seed Demo Release Scenario** button for frictionless evaluation.

3. **Rovo Release Commander (`rovo:agent` + `rovo:skill`)**:
   - Pairs a dedicated Rovo Agent with a modular `ship-readiness-audit` Rovo Skill (`SKILL.md`) so engineers can ask *"Is PROJ-42 ready to ship?"* or *"What is the fastest path to get PROJ-42 to SHIP?"* directly in Rovo Chat.

4. **Atlassian MCP Server (`rovo:mcp`)**:
   - Exposes all **6 ShipGate actions** (`evaluate-ship-readiness`, `simulate-ship-remediation`, `scan-release-readiness`, `query-issue-context-graph`, `get-shipgate-policy`, `post-shipgate-report`) as standardized MCP tools so **Claude Code, Cursor, and Rovo Studio agents** can verify release readiness and simulate unblock paths before merging or deploying code.

5. **Zero-Friction Interactive Browser Playground (`https://lukaslabs.top/shipgate/`)**:
   - Lets judges test the exact 6-pillar engine, counterfactual What-If simulator, hard-blocker waiver guardrails, and live 6-tool `rovo:mcp` JSON outputs directly in the browser before installing on Jira Cloud.

## How We Built It
- **Platform**: Atlassian Forge (`nodejs22.x` runtime, `@forge/api`, `@forge/react` UI Kit 2 with `render: native`, `@forge/bridge`, `@forge/kvs`, `@forge/resolver`).
- **Modern 2026 APIs**: Built strictly on Jira REST API v3 `POST /rest/api/3/search/jql` (no deprecated `/search` endpoints), Confluence REST API v2 (`/wiki/api/v2/pages` & `/spaces`), Atlassian Teamwork Graph GraphQL API (`requestTeamworkGraph`), `rovo:agent`, `rovo:skill`, `rovo:mcp`, and `avi:jira:updated:issue` lifecycle triggers.
- **Privacy & Security**: Zero external egress (`Runs on Atlassian` eligible). All policies, score drift snapshots, waivers, and audit logs stay strictly inside Atlassian-hosted Forge KVS.
- **Verification**: Strict TypeScript (`tsc --noEmit`), Atlassian `@forge/manifest` `FullValidationProcessor` (`0 errors`), official `forge lint` (`0 issues`), official Forge Node & NativeUI bundle verification, and a comprehensive 29-test Vitest unit + end-to-end orchestrator + counterfactual simulator test suite (including an automated `Runs on Atlassian` zero-egress manifest invariant test).

## Challenges We Ran Into
- **Graceful Cross-Product & Sandbox Degradation**: Judges often test on fresh Jira sites where Confluence or Teamwork Graph indexing may not be populated yet. We designed `app.compatibility` (`jira.required: true`, `confluence.required: false`) and graceful fallback layers so ShipGate works immediately on any test site while unlocking deeper signals when Confluence and Teamwork Graph are active.
- **Preventing Waiver Abuse**: Balancing pragmatic release engineering with real safety required allowing auditable 72-hour waivers to elevate `CAUTION -> SHIP`, while mathematically guaranteeing that waivers can never silently bypass an active hard blocker.

## Accomplishments That We're Proud Of
- One cohesive, zero-egress Forge app that legitimately integrates **UI Kit 2 + Charts, Forge KVS, Jira Triggers, Confluence REST v2, Teamwork Graph GraphQL, Rovo Agent + Rovo Skill, and Atlassian MCP (`rovo:mcp`)** without a single stubbed endpoint or external key dependency.
- Built-in **Seed Demo Release Scenario** so any judge can experience the complete `HOLD -> Generate Runbook -> Resolve Blocker -> SHIP` loop in under 60 seconds.

## What's Next for ShipGate
- Adding `graph:connector` ingestion for external CI/CD deployment & vulnerability status objects (GitHub Actions, Datadog, PagerDuty) directly into the Teamwork Graph.
- Expanding the MCP toolset with automated pre-merge PR risk annotations and multi-project Release Train scorecards on the Atlassian Marketplace.

---

## Judge Testing Instructions
1. Install ShipGate onto your Atlassian Cloud test site using our Forge Installation Link (Jira required; Confluence optional for auto-creating Release Briefs).
2. Open any Jira Software project and select **ShipGate Control Tower** from the project sidebar.
3. Click **Seed Demo Release Scenario** — ShipGate creates 3 realistic linked issues (`Feature` blocked by a `P1 Blocker Bug`, plus a `Dependency`) and immediately populates the Release Control Tower dashboard and `DonutChart`.
4. Click into the newly created `[ShipGate Demo] Launch v2.4 Checkout Webhook Retry Pipeline` issue and open the **ShipGate Readiness** panel:
   - Observe the **`HOLD`** verdict caused by the linked open P1 Blocker.
   - Click **Generate Confluence Release Brief** (if Confluence is enabled on your site) to auto-create and link a Confluence Storage-Format runbook, or click **Post Gate Comment** to write a structured ADF readiness table to the issue.
   - Inspect the **Connected Graph & Docs** tab (showing open blockers, Confluence rollback verification tags, and Teamwork Graph status) and **Drift History & MCP** tab.
5. Open **Rovo Chat** and select **ShipGate Commander** → ask: *"Is [FEATURE-KEY] ready to ship? What blockers are holding it back?"*
6. Resolve the linked P1 Blocker Bug (transition to **Done**), return to the Feature issue, and click **Re-evaluate** → watch the gate automatically flip from **`HOLD`** to **`SHIP`** and plot the confidence jump on the **Confidence Drift `LineChart`**.
7. *(Optional MCP verification)* Connect **ShipGate MCP Server** (`rovo:mcp`) in Rovo Studio or an MCP-compatible IDE (Claude Code / Cursor) and invoke `evaluate-ship-readiness` with `{ "issueKey": "<FEATURE-KEY>" }`.

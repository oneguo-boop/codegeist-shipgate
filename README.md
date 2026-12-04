# ShipGate — Context-Aware Release Confidence Engine for Atlassian Forge

> **Build with context. Ship with confidence.** — Built for **Atlassian Codegeist 2026** (*Apps for Software Teams* + *Best App with Atlassian MCP* + *Rovo Agents & Skills* + *Teamwork Graph*).

- **Devpost Submission**: https://devpost.com/software/shipgate-context-aware-release-confidence-engine
- **Interactive Web Playground & Architecture Hub**: https://lukaslabs.top/shipgate/
- **Demo Video (YouTube, 2m 30s)**: https://youtu.be/NSRqouGvK74
- **Forge App ID**: `ari:cloud:ecosystem::app/6a260b0e-b19d-436e-b889-b779033ef511` (`Runs on Atlassian` eligible · Forge Production v2.1.0)
- **Quick Judge Install Redirect**: https://lukaslabs.top/shipgate/install
- **Direct Installation Link (Jira + Confluence)**: [Install ShipGate on your Atlassian Cloud site](https://developer.atlassian.com/console/install/6a260b0e-b19d-436e-b889-b779033ef511?signature=AYABeB6oNhPApJRGTcMFN%2BbR0PAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJaxfdnBihdrojA2oA%2FXbKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDIeJTQjjOjPjWIrn1AIBEIA7tYQ3w%2BE%2F5837gAvVU8l27nDw1Z4eKh9X8REgzKi%2BxNE2JvqL3hGJ6SGrpDSZri8%2Bt5c1kCdgguxmdawAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFISnUQ7Y2EvWt%2BkkBaZk28AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMtFIesr5DM1q3HkNZAgEQgDv5bXCRmZ0JkzqaBO49eHaKmcdmRjQdDesQwlHokiiYPRD5JCcmay2UKPRMKgGkToObXNUGjsLKR9Hf8wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVYdKsdFmoIsIMBzjNaxC1gAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwD3CNjYKq72Cxd%2FdECARCAO4G9KyKOUbUFw7beDssYZ7xSyWIwtuvXr%2BR17yIH91mVxovR9SNwjWHH3R6rt59zv8%2BMbZ9YoptfwlsAAgAAAAAMAAAQAAAAAAAAAAAAAAAAANo25xOhOym7oGMAztN2vjb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLc9U5H7KKixctWzIffPHr7Snz1Rv4ZhgueRbQSnMbxsPRXvDRHGMMe%2BP%2Bk4%2Bems70NmtFgbLRcLs3Nj1oSVwbtLqo%3D&product=jira&product=confluence)

**ShipGate** is a 100% **Runs on Atlassian** Forge app (zero external servers, zero external data egress, zero third-party LLM keys required) that evaluates every Jira issue and release candidate across **6 deterministic context pillars** — combining **Jira dependency graphs**, **Confluence rollout/rollback runbooks**, **Atlassian Teamwork Graph** workload & linked entities, **recent incident signals**, and **configurable team release policies** — and exposes the same release gate everywhere teams work:

- **Jira Issue Panel (`jira:issuePanel`, UI Kit 2 Native)**: Real-time `0–100` confidence score, `SHIP / CAUTION / HOLD` verdict, 6-pillar breakdown, **Counterfactual "Path to SHIP" What-If Simulator** (exact `+X pts` deltas & live What-If toggles), one-click Confluence Release Brief generator, formatted ADF gate comment poster, auditable 72-hour waiver workflow, PR/Slack Markdown gate badge (`CodeBlock`), Teamwork Graph Explorer, and Forge KVS score drift `LineChart`.
- **Jira Project Control Tower (`jira:projectPage`, UI Kit 2 Native)**: Project- and Fix Version-wide release audit table with verdict quick-filters, `DonutChart` verdict distribution, **6-Pillar Release Bottleneck `HorizontalBarChart`**, 1-click Team Policy Governance Presets (*Balanced Engineering*, *Strict Production / SOC2*, *Fast Canary*), chronological audit log, MCP integration reference, and one-click **Seed Demo Release Scenario**.
- **Rovo Release Commander (`rovo:agent` + `rovo:skill`)**: Native Rovo Agent paired with a structured `ship-readiness-audit` Rovo Skill (`skills/ship-readiness-audit/SKILL.md`) and **6 Forge actions**.
- **Atlassian MCP Server (`rovo:mcp`)**: Exposes all **6 ShipGate tools** (`evaluate-ship-readiness`, `simulate-ship-remediation`, `scan-release-readiness`, `query-issue-context-graph`, `get-shipgate-policy`, `post-shipgate-report`) to Rovo Studio, Claude Code, Cursor, and any MCP client so coding agents check release safety and simulate fastest unblock paths *before* merging or deploying.
- **Automated Lifecycle Trigger (`avi:jira:updated:issue`)**: Tracks confidence drift automatically in Forge KVS as issues evolve, with opt-in automated `HOLD` comment alerts when an unready issue transitions toward Done/Release.

---

## Architecture

```mermaid
flowchart LR
    U[Engineer / Release Lead] --> IP[Jira Issue Panel - UI Kit 2]
    U --> PT[Release Control Tower - Project Page]
    U --> RA[Rovo Agent + Rovo Skill]
    IDE[Claude Code / Cursor / MCP Client] --> MCP[Atlassian MCP Server - rovo:mcp]

    IP --> RES[Forge Resolver]
    PT --> RES
    RA --> ACT[6 Forge Actions]
    MCP --> ACT
    TRG[Jira Trigger: avi:jira:updated:issue] --> ORCH

    RES --> ORCH[ReadinessOrchestrator + 6-Pillar Engine + What-If Simulator]
    ACT --> ORCH

    ORCH --> JIRA[Jira REST API v3 & /search/jql]
    ORCH --> CONF[Confluence REST API v2]
    ORCH --> TWG[Teamwork Graph GraphQL API]
    ORCH --> KVS[Forge KVS: Policies, Drift History, Waivers, Audit Log]
```

## 6 Deterministic Context Pillars (100 Points Total)

| Pillar | Max Points | Live Signals Evaluated |
|---|---|---|
| **1. Blockers & Dependency Graph** | 25 | Unresolved `is blocked by` / `depends on` links (with priority severity) & incomplete subtasks |
| **2. Spec & Acceptance Criteria** | 20 | ADF parsing for structured Acceptance Criteria, checklists (`taskItem` + markdown tasks), test & rollback notes |
| **3. Confluence Spec & Rollback Runbook** | 20 | Linked Confluence pages via REST v2 (`storage` format scan for Rollback & Test Plan sections + doc staleness) |
| **4. Teamwork Graph Connected Context** | 10 | Parallel `requestTeamworkGraph` GraphQL queries (`jiraWorkItem` + `atlassianUserAssignedJiraWorkItems`) computing active workload risk tiers (`HEALTHY`/`ELEVATED`/`OVERLOADED`) and cross-project context-switch spread |
| **5. Incident & Regression Risk** | 15 | Live `/rest/api/3/search/jql` scan for active Bugs/Incidents in matching project/component over last 14 days |
| **6. Team Policy & Ownership** | 10 | Assignee presence, custom policy-required labels, Fix Version targeting, and threshold enforcement |

**Hard Gate Protection**: Open blocking issues and active Critical/High incidents trigger an automatic **`HOLD`** verdict. Auditable tech-lead waivers (72h TTL in Forge KVS) can elevate **`CAUTION` -> `SHIP`** with full traceability, but **never** silently bypass an open hard blocker.

---

## Quickstart & Deployment

### 1. Local Verification (Offline)
```bash
npm install
npm run verify
```
`npm run verify` runs:
1. `tsc --noEmit` (strict TypeScript across backend + UI Kit 2 frontends)
2. `node scripts/validate-manifest.mjs` (official Atlassian `@forge/manifest` `FullValidationProcessor`)
3. `vitest run` (unit + integration test suite covering ADF parsing, 6-pillar evaluator, waivers, Confluence XHTML storage builder, and orchestrator flows)

### 2. Register, Deploy & Install on Atlassian Cloud
> Requires Node.js 22.x or 24.x for Forge CLI bundling/deploy and a free [Atlassian Developer Cloud Site](https://developer.atlassian.com/platform/forge/getting-started/).

```bash
npx forge login
npx forge register "ShipGate"
npx forge deploy
npx forge install
```

### 3. Instant 30-Second Judge Walkthrough
1. Open any Jira Software project → click **ShipGate Control Tower** in the left sidebar.
2. Click **Seed Demo Release Scenario** to auto-create 3 linked realistic issues (Release Feature + Open P1 Blocker Bug + Dependency).
3. Open the created Release Feature issue → expand the **ShipGate Readiness** panel to see live **`HOLD`**, blocker graph, Teamwork Graph context, and score breakdown.
4. Click **Generate Confluence Release Brief** (creates and links a real Confluence Storage-Format runbook automatically) and **Post Gate Comment**.
5. Ask **ShipGate Commander** in Rovo Chat (`"Is DEMO-1 ready to ship?"`) or call `evaluate-ship-readiness` via the **ShipGate MCP Server** (`rovo:mcp`).
6. Mark the P1 Blocker Bug as **Done** and click **Re-evaluate** → watch the confidence score jump to **`SHIP`** and appear in the **Confidence Drift `LineChart`**.

---

## Repository Structure

- `manifest.yml` — Forge manifest (`jira:issuePanel`, `jira:projectPage`, `rovo:agent`, `rovo:skill`, `rovo:mcp`, 6 `action`s, `trigger`, Teamwork Graph scopes)
- `skills/ship-readiness-audit/SKILL.md` — Rovo Skill methodology (audit + counterfactual What-If simulation)
- `src/engine/` — Pure deterministic 6-pillar evaluator, counterfactual What-If remediation simulator (`simulator.ts`), Teamwork Graph metrics (`teamworkMetrics.ts`), ADF parser/builder, policy presets & normalizer, Confluence XHTML storage builder
- `src/services/` — Jira REST API v3 (`/search/jql`), Confluence REST API v2, parallel Teamwork Graph GraphQL client, Forge KVS storage, orchestrator
- `src/handlers/` — Forge UI resolver, 6 Rovo/MCP actions, Jira issue-updated trigger
- `src/frontend/` — Native `@forge/react` UI Kit 2 Issue Panel (with Path to SHIP simulator) & Release Control Tower (with 6-Pillar Bottleneck `HorizontalBarChart`)
- `tests/` — Comprehensive Vitest unit & integration test suite (29 tests across 8 test suites)
- `docs/` — Devpost submission copy, YouTube demo script, Atlassian Marketplace listing kit, and interactive live browser playground microsite (`docs/web/index.html`)

## License

MIT

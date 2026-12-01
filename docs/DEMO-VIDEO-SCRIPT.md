# ShipGate — Codegeist 2026 Demo Video Script (Target: 3 min 40 sec, strictly < 5 min)

> **Recording Tips**: 1920×1080 60fps, crisp 110% browser zoom in Jira Cloud, clear audio narration, zero dead air. Upload as Public/Unlisted YouTube video per Devpost rules.

---

### [0:00 – 0:25] Hook & Theme Alignment
- **Visual**: Clean title card (`ShipGate — Build with context. Ship with confidence.`) transitioning straight into a real Jira Cloud project.
- **Narration**:
  > "Most release failures aren't coding bugs — they're missing context. A Jira story looks 'Done', while a linked P1 blocker is still open, the Confluence rollback plan is missing, and an AI coding agent in Cursor or Claude Code has no idea it shouldn't merge yet. Meet **ShipGate** — a 100% Runs-on-Atlassian Forge app that turns Jira, Confluence, and Teamwork Graph context into a deterministic release gate inside Jira, Rovo Agents, and Atlassian MCP."

### [0:25 – 1:05] Release Control Tower + One-Click Demo Scenario
- **Visual**: Open **ShipGate Control Tower** (`jira:projectPage`). Click **Seed Demo Release Scenario**. Watch the dashboard refresh withKPI cards, `DonutChart`, and risk-sorted queue table showing `[ShipGate Demo] Launch v2.4 Checkout Webhook Retry Pipeline` flagged as **`HOLD`**.
- **Narration**:
  > "Inside the ShipGate Control Tower, release leads see project-wide readiness across any sprint or Fix Version. Using our built-in demo seeder, we just created a realistic v2.4 checkout release candidate blocked by an open P1 bug. Immediately, the Control Tower flags the entire release as **HOLD**, charts the verdict distribution with native Forge UI Kit 2 charts, and surfaces the highest-risk blocker at the top."

### [1:05 – 2:00] Jira Issue Panel: 6-Pillar Gate, Teamwork Graph & Confluence Brief
- **Visual**: Open the demo Feature issue → expand **ShipGate Readiness** panel.
  1. Show the `HOLD` lozenge, score bar, and all 6 checks (*Blockers, Spec & Acceptance Criteria, Confluence Runbook, Teamwork Graph, Incident Risk, Team Policy*).
  2. Switch to **Connected Graph & Docs** tab showing the open P1 blocker and live Atlassian **Teamwork Graph** context (`requestTeamworkGraph`).
  3. Click **Generate Confluence Release Brief** → show success banner + open the newly created Confluence page with the formatted status macro, Check table, Test Plan, and Rollback Plan!
  4. Click **Post Gate Comment** → scroll down to show the crisp ADF table posted automatically in Jira comments.
- **Narration**:
  > "On the issue itself, ShipGate scores six deterministic pillars out of 100 — parsing real ADF acceptance criteria, traversing linked blockers, scanning recent component incidents via Jira's modern `/search/jql` API, and querying Atlassian's Teamwork Graph API for connected objects and assignee workload. Notice there's no Confluence runbook yet — one click on *Generate Confluence Release Brief* creates a structured Storage-Format rollout and rollback page via Confluence REST API v2 and automatically links it back to Jira."

### [2:00 – 2:50] Rovo Commander Agent + Rovo Skill + Atlassian MCP (`rovo:mcp`)
- **Visual**:
  1. Open **Rovo Chat** → select **ShipGate Commander** → click starter *"Is this Jira issue ready to ship?"* → show live tool call to `evaluate-ship-readiness` & `query-issue-context-graph` returning exact score, `HOLD` verdict, and blocker key.
  2. Show `manifest.yml` (`rovo:mcp` exposing all 5 tools + `rovo:skill` pointing to `SKILL.md`) or invoke `evaluate-ship-readiness` from an MCP client / Rovo Studio.
- **Narration**:
  > "Because teams also ship through AI teammates, ShipGate registers **ShipGate Commander** — a Rovo Agent powered by our structured `ship-readiness-audit` Rovo Skill — and exposes the exact same five deterministic tools over Atlassian's **`rovo:mcp`** server. Whether you ask Rovo in Jira or let Claude Code or Cursor call `evaluate-ship-readiness` via MCP before opening a release PR, every agent enforces the exact same team release policy."

### [2:50 – 3:40] Resolving the Blocker -> Live Drift Chart + Policy & Marketplace Close
- **Visual**:
  1. Transition the P1 Blocker Bug to **Done**.
  2. Return to the Feature issue → click **Re-evaluate** → score jumps to **100/100 `SHIP`**!
  3. Open **Drift History & MCP** tab → show the Forge KVS **Confidence Drift `LineChart`** jumping from HOLD to SHIP.
  4. Quick flash of the **Release Gate Policy** tab & **Audit Trail** tab in Control Tower, closing on the **Runs on Atlassian** zero-egress badge summary.
- **Narration**:
  > "Now let's close that P1 blocker and re-evaluate. ShipGate immediately recalculates all six context pillars, flips the gate from **HOLD** to **SHIP**, and logs the jump in our Forge KVS confidence drift chart. Everything — policies, waivers, audit history, Rovo tools, and MCP — runs 100% natively on Atlassian Forge with zero external data egress. That's **ShipGate**: build with context, ship with confidence."

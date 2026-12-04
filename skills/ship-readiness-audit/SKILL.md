---
name: ship-readiness-audit
description: Structured multi-signal release readiness audit and counterfactual What-If remediation workflow combining Jira dependency graphs, Confluence rollback runbooks, Teamwork Graph workload analytics, and team release policies.
---

# ShipGate Release Readiness Audit Skill

Use this skill whenever an engineer, release manager, or AI coding agent asks whether a Jira issue, feature, or release version is safe to ship, deploy, or merge — or asks how to unblock a release fastest.

## Audit Procedure

1. **Evaluate Single-Issue Readiness**
   - Call `evaluate-ship-readiness` with the target `issueKey`.
   - Inspect the deterministic 0-100 score, `verdict` (`SHIP`, `CAUTION`, or `HOLD`), `remediationPlan`, and all 6 context pillars:
     - Blockers & Dependency Graph (25 pts)
     - Spec & Acceptance Criteria (20 pts)
     - Confluence Spec & Rollback Runbook (20 pts)
     - Teamwork Graph Connected Context & Cross-Project Workload (10 pts)
     - Incident & Regression Risk (15 pts)
     - Team Policy & Ownership (10 pts)

2. **Deep-Dive Connected Context & Counterfactual Simulation (When CAUTION or HOLD)**
   - Call `query-issue-context-graph` to retrieve full linked blocker keys, Confluence documentation metadata, Teamwork Graph entities/workload risk tier, and recent high-priority incidents.
   - Call `simulate-ship-remediation` (read-only, zero Jira mutations) to compute exact score deltas and verify What-If combinations (for example `resolveBlockers: true`, `addConfluenceBrief: true`, or `applyWaiver: true`).
   - Call `get-shipgate-policy` to explain which specific team policy rules or score thresholds triggered the warning or hold.

3. **Release-Wide Triage (When Asked About a Project or Version)**
   - Call `scan-release-readiness` with `projectKey` (and optional `fixVersion`).
   - Highlight both the highest-risk individual issues (`HOLD` -> `CAUTION` -> `SHIP`) and systemic bottlenecks reported in `pillarHealth` (such as missing rollback runbooks across the release).

4. **Actionable Output & Governance**
   - Always lead with the verdict badge (`SHIP`, `CAUTION`, or `HOLD`) and numeric score (`X/100`).
   - Present the **Fastest Path to SHIP** with exact point deltas (e.g., `58 -> 83 (+25 pts)` -> `95 (+12 pts) SHIP`) and explicitly state whether a 72-hour waiver is eligible or blocked by an open hard blocker.
   - Only call `post-shipgate-report` (or record a waiver) when the user explicitly confirms they want the gate summary posted to Jira.

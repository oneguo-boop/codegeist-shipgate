---
name: ship-readiness-audit
description: Structured multi-signal release readiness audit workflow combining Jira dependency graphs, Confluence rollback runbooks, Teamwork Graph workload signals, and team release policies.
---

# ShipGate Release Readiness Audit Skill

Use this skill whenever an engineer, release manager, or AI coding agent asks whether a Jira issue, feature, or release version is safe to ship, deploy, or merge.

## Audit Procedure

1. **Evaluate Single-Issue Readiness**
   - Call `evaluate-ship-readiness` with the target `issueKey`.
   - Inspect the deterministic 0-100 score, `verdict` (`SHIP`, `CAUTION`, or `HOLD`), and all 6 check pillars:
     - Blockers & Dependency Graph
     - Spec & Acceptance Criteria
     - Confluence Spec & Rollback Runbook
     - Teamwork Graph Connected Context
     - Incident & Regression Risk
     - Team Policy & Ownership

2. **Deep-Dive Connected Context (When CAUTION or HOLD)**
   - Call `query-issue-context-graph` to retrieve full linked blocker keys, Confluence documentation metadata, Teamwork Graph workload/entities, and recent high-priority incidents.
   - Call `get-shipgate-policy` to explain which specific team policy rules or score thresholds triggered the warning or hold.

3. **Release-Wide Triage (When Asked About a Project or Version)**
   - Call `scan-release-readiness` with `projectKey` (and optional `fixVersion`).
   - Group results by `HOLD` -> `CAUTION` -> `SHIP`, highlighting the highest-risk blockers first.

4. **Actionable Output & Governance**
   - Always lead with the verdict badge (`SHIP`, `CAUTION`, or `HOLD`) and numeric score (`X/100`).
   - List concrete blocking issue keys and exact remediation steps in priority order.
   - Only call `post-shipgate-report` (or record a waiver) when the user explicitly confirms they want the gate summary posted to Jira.

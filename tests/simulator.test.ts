import { describe, expect, it } from 'vitest';
import {
  buildMarkdownGateBadge,
  simulateCounterfactualReadiness,
} from '../src/engine/simulator';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import type { JiraIssueInput, TeamworkGraphSignal } from '../src/types/shipgate';

function makeBlockedIssue(overrides?: Partial<JiraIssueInput>): JiraIssueInput {
  return {
    id: '20010',
    key: 'DEMO-1',
    summary: '[ShipGate Demo] Launch v2.4 Checkout Webhook Retry Pipeline',
    descriptionAdf:
      'Context: Adds exponential backoff and idempotency keys to checkout webhook delivery across partner stores. ' +
      'Acceptance Criteria: Given a transient 503 response, When retry executes, Then delivery retries up to 5 times without duplicate charges. ' +
      'Test Plan: Integration tests verify dead-letter queue alerts and backoff behavior. ' +
      'Rollback Plan: Toggle feature flag checkout.retry.v2 off immediately.',
    statusName: 'In Review',
    statusCategoryKey: 'indeterminate',
    priorityName: 'High',
    issueTypeName: 'Story',
    assigneeAccountId: 'acc-1',
    assigneeDisplayName: 'Ada Lovelace',
    labels: ['release-candidate'],
    components: ['payments'],
    fixVersions: ['v2.4.0'],
    linkedIssues: [
      {
        key: 'DEMO-2',
        summary: 'P1 Blocker: Redis idempotency cache key misses tenant prefix',
        statusName: 'In Progress',
        statusCategoryKey: 'indeterminate',
        priorityName: 'Highest',
        issueTypeName: 'Bug',
        relation: 'is blocked by',
        isBlocking: true,
        isResolved: false,
      },
    ],
    remoteDocs: [],
    recentRelatedIncidents: [],
    ...overrides,
  };
}

function makeTwg(overrides?: Partial<TeamworkGraphSignal>): TeamworkGraphSignal {
  return {
    available: true,
    issueAri: 'ari:cloud:jira:site-1:issue/20010',
    linkedObjectsCount: 3,
    assigneeActiveItemsCount: 4,
    crossProjectSpread: 2,
    connectedProjects: ['DEMO', 'CORE'],
    workloadRiskTier: 'HEALTHY',
    connectedEntities: [{ type: 'JiraWorkItem', key: 'DEMO-1', title: 'Checkout Webhook' }],
    ...overrides,
  };
}

describe('ShipGate Counterfactual What-If Remediation Simulator', () => {
  it('computes exact score deltas and shortest cumulative path from HOLD to SHIP', () => {
    const report = evaluateReleaseReadiness({
      issue: makeBlockedIssue(),
      teamworkGraph: makeTwg(),
      nowIso: '2026-12-04T02:00:00.000Z',
    });

    expect(report.effectiveVerdict).toBe('HOLD');
    expect(report.remediationPlan.alreadyShipReady).toBe(false);
    expect(report.remediationPlan.waiverEligible).toBe(false);
    expect(report.remediationPlan.waiverBlockedReason).toContain('DEMO-2');

    // Step 1 must unblock the hard blocker first!
    const path = report.remediationPlan.minimumPathToShip;
    expect(path.length).toBeGreaterThanOrEqual(1);
    expect(path[0].stepId).toBe('resolve_open_blockers');
    expect(path[0].delta).toBe(25);
    expect(report.remediationPlan.projectedVerdictAfterPath).toBe('SHIP');
    expect(report.remediationPlan.projectedScoreAfterPath).toBeGreaterThanOrEqual(80);
    expect(report.remediationPlan.maxAttainableScore).toBe(100);
  });

  it('simulates multi-step What-If combinations deterministically without mutating inputs', () => {
    const issue = makeBlockedIssue();
    const twg = makeTwg({ assigneeActiveItemsCount: 12, crossProjectSpread: 4, workloadRiskTier: 'OVERLOADED' });

    const sim = simulateCounterfactualReadiness(
      { issue, teamworkGraph: twg, nowIso: '2026-12-04T02:00:00.000Z' },
      {
        resolveBlockers: true,
        addConfluenceBrief: true,
        rebalanceWorkload: true,
      }
    );

    expect(sim.baselineVerdict).toBe('HOLD');
    expect(sim.simulatedVerdict).toBe('SHIP');
    expect(sim.simulatedScore).toBe(100);
    expect(sim.scoreDelta).toBe(100 - sim.baselineScore);
    expect(sim.assumptionsApplied).toHaveLength(3);
    expect(sim.changedChecks.map((c) => c.id)).toEqual(
      expect.arrayContaining(['blockers', 'confluence_runbook', 'teamwork_graph'])
    );
    // Original issue object must remain untouched
    expect(issue.linkedIssues[0].isResolved).toBe(false);
    expect(issue.remoteDocs).toHaveLength(0);
  });

  it('proves simulated 72h waiver elevates CAUTION -> SHIP but NEVER bypasses open hard blocker', () => {
    // 1. Hard blocker open: applying waiver MUST remain HOLD
    const blockedSim = simulateCounterfactualReadiness(
      { issue: makeBlockedIssue(), teamworkGraph: makeTwg(), nowIso: '2026-12-04T02:00:00.000Z' },
      { applyWaiver: true }
    );
    expect(blockedSim.baselineVerdict).toBe('HOLD');
    expect(blockedSim.simulatedVerdict).toBe('HOLD');

    // 2. CAUTION issue (no hard blocker, missing Confluence doc & owner): waiver elevates to SHIP
    const cautionIssue = makeBlockedIssue({
      linkedIssues: [],
      assigneeDisplayName: undefined,
      descriptionAdf: 'Brief update with acceptance criteria: user sees retry status.',
    });
    const cautionSim = simulateCounterfactualReadiness(
      { issue: cautionIssue, teamworkGraph: makeTwg(), nowIso: '2026-12-04T02:00:00.000Z' },
      { applyWaiver: true }
    );
    expect(cautionSim.baselineVerdict).toBe('CAUTION');
    expect(cautionSim.simulatedVerdict).toBe('SHIP');
    expect(cautionSim.remediationPlan.waiverEligible).toBe(true);
  });

  it('handles critical incident + sparse spec + missing labels cumulative path cleanly', () => {
    const messyIssue = makeBlockedIssue({
      linkedIssues: [],
      descriptionAdf: 'Fix it',
      assigneeDisplayName: undefined,
      labels: [],
      recentRelatedIncidents: [
        {
          key: 'INC-7',
          summary: 'Checkout 500 spike',
          statusName: 'Investigating',
          priorityName: 'Critical',
          updated: '2026-12-04T01:00:00.000Z',
        },
      ],
    });

    const report = evaluateReleaseReadiness({
      issue: messyIssue,
      teamworkGraph: makeTwg(),
      policy: { requiredLabels: ['qa-signed-off'], requireConfluenceRunbook: true },
      nowIso: '2026-12-04T02:00:00.000Z',
    });

    expect(report.effectiveVerdict).toBe('HOLD');
    expect(report.remediationPlan.minimumPathToShip.length).toBeGreaterThanOrEqual(3);
    expect(report.remediationPlan.projectedVerdictAfterPath).toBe('SHIP');
    expect(report.remediationPlan.maxAttainableScore).toBe(100);
  });

  it('returns alreadyShipReady=true with empty minimumPathToShip when issue already passes', () => {
    const clean = makeBlockedIssue({
      linkedIssues: [],
      remoteDocs: [
        {
          title: 'Checkout Runbook',
          url: 'https://demo.atlassian.net/wiki/pages/1',
          isConfluence: true,
          pageId: '1',
          hasRollbackSection: true,
          hasTestPlanSection: true,
          ageDays: 1,
        },
      ],
    });
    const report = evaluateReleaseReadiness({
      issue: clean,
      teamworkGraph: makeTwg(),
      nowIso: '2026-12-04T02:00:00.000Z',
    });
    expect(report.score).toBe(100);
    expect(report.remediationPlan.alreadyShipReady).toBe(true);
    expect(report.remediationPlan.minimumPathToShip).toEqual([]);
  });

  it('builds a clean Markdown PR/Slack gate badge with Fastest Path to SHIP', () => {
    const report = evaluateReleaseReadiness({
      issue: makeBlockedIssue(),
      teamworkGraph: makeTwg(),
      nowIso: '2026-12-04T02:00:00.000Z',
    });
    const md = buildMarkdownGateBadge(report);
    expect(md).toContain('ShipGate Readiness: **HOLD**');
    expect(md).toContain('`DEMO-1`');
    expect(md).toContain('**Fastest Path to SHIP:**');
    expect(md).toContain('+25 pts');
  });
});

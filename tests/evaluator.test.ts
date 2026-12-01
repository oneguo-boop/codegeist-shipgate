import { describe, expect, it } from 'vitest';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import { normalizePolicy } from '../src/engine/policy';
import type { JiraIssueInput, ReleaseWaiver, TeamworkGraphSignal } from '../src/types/shipgate';

function makeHealthyIssue(overrides?: Partial<JiraIssueInput>): JiraIssueInput {
  return {
    id: '10042',
    key: 'SHIP-42',
    summary: 'Launch v2.4 Checkout Webhook Retry Pipeline',
    descriptionAdf:
      'Context: Adds exponential backoff and idempotency keys to checkout webhook delivery for partner reliability. ' +
      'Acceptance Criteria: Given a transient 503 response, When retry executes, Then delivery retries up to 5 times without duplicate charges. ' +
      'Test Plan: Full integration test suite verifies timeout handling. ' +
      'Rollback Plan: Toggle feature flag checkout.retry.v2 off immediately.',
    statusName: 'Ready for Release',
    statusCategoryKey: 'indeterminate',
    priorityName: 'High',
    issueTypeName: 'Story',
    assigneeAccountId: 'acc-123',
    assigneeDisplayName: 'Ada Lovelace',
    labels: ['release-candidate', 'qa-signed-off'],
    components: ['payments'],
    fixVersions: ['v2.4.0'],
    linkedIssues: [
      {
        key: 'SHIP-10',
        summary: 'Provision DLQ alert',
        statusName: 'Done',
        statusCategoryKey: 'done',
        priorityName: 'Medium',
        issueTypeName: 'Task',
        relation: 'is blocked by',
        isBlocking: true,
        isResolved: true,
      },
    ],
    remoteDocs: [
      {
        title: 'v2.4 Checkout Webhook Release Runbook',
        url: 'https://demo.atlassian.net/wiki/spaces/ENG/pages/12345',
        isConfluence: true,
        pageId: '12345',
        hasRollbackSection: true,
        hasTestPlanSection: true,
        ageDays: 4,
      },
    ],
    recentRelatedIncidents: [],
    ...overrides,
  };
}

function makeLiveTwg(overrides?: Partial<TeamworkGraphSignal>): TeamworkGraphSignal {
  return {
    available: true,
    issueAri: 'ari:cloud:jira:cloud-1:issue/10042',
    linkedObjectsCount: 3,
    assigneeActiveItemsCount: 4,
    connectedEntities: [
      { type: 'JiraWorkItem', key: 'SHIP-42', title: 'Launch v2.4 Checkout Webhook Retry Pipeline', status: 'Ready for Release' },
    ],
    note: 'Live Teamwork Graph',
    ...overrides,
  };
}

describe('ShipGate 6-pillar release confidence evaluator', () => {
  it('awards 100/100 SHIP verdict when all 6 pillars pass cleanly', () => {
    const report = evaluateReleaseReadiness({
      issue: makeHealthyIssue(),
      teamworkGraph: makeLiveTwg(),
      nowIso: '2026-12-01T19:00:00.000Z',
    });

    expect(report.score).toBe(100);
    expect(report.rawVerdict).toBe('SHIP');
    expect(report.effectiveVerdict).toBe('SHIP');
    expect(report.checks).toHaveLength(6);
    expect(report.checks.every((c) => c.status === 'PASS')).toBe(true);
    expect(report.recommendedActions).toEqual([]);
  });

  it('forces HARD HOLD when an unresolved P1 blocker exists even if other checks pass', () => {
    const issue = makeHealthyIssue({
      linkedIssues: [
        {
          key: 'SHIP-99',
          summary: 'Idempotency cache misses tenant prefix under load',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          priorityName: 'Highest',
          issueTypeName: 'Bug',
          relation: 'is blocked by',
          isBlocking: true,
          isResolved: false,
        },
      ],
    });

    const report = evaluateReleaseReadiness({
      issue,
      teamworkGraph: makeLiveTwg(),
      nowIso: '2026-12-01T19:00:00.000Z',
    });

    expect(report.rawVerdict).toBe('HOLD');
    expect(report.effectiveVerdict).toBe('HOLD');
    expect(report.openBlockers).toHaveLength(1);
    const blockerCheck = report.checks.find((c) => c.id === 'blockers');
    expect(blockerCheck?.status).toBe('FAIL');
    expect(blockerCheck?.score).toBe(0);
    expect(report.recommendedActions[0]).toContain('SHIP-99');
  });

  it('forces HOLD when an active High-priority incident exists in the same component', () => {
    const issue = makeHealthyIssue({
      recentRelatedIncidents: [
        {
          key: 'INC-7',
          summary: 'Checkout latency spike in eu-west',
          statusName: 'Investigating',
          priorityName: 'Critical',
          updated: '2026-12-01T12:00:00.000Z',
        },
      ],
    });

    const report = evaluateReleaseReadiness({
      issue,
      teamworkGraph: makeLiveTwg(),
      nowIso: '2026-12-01T19:00:00.000Z',
    });

    expect(report.rawVerdict).toBe('HOLD');
    expect(report.checks.find((c) => c.id === 'incident_risk')?.status).toBe('FAIL');
  });

  it('allows an active waiver to elevate CAUTION -> SHIP, but NEVER bypasses a hard open blocker', () => {
    const waiver: ReleaseWaiver = {
      id: 'w-1',
      issueKey: 'SHIP-42',
      approvedByAccountId: 'lead-1',
      approvedByName: 'Grace Hopper',
      reason: 'Mitigated behind 5% canary rollout flag',
      createdAt: '2026-12-01T18:00:00.000Z',
      expiresAt: '2026-12-04T18:00:00.000Z',
    };

    // Case 1: CAUTION due to missing Confluence doc & missing assignee -> elevated to SHIP by waiver
    const cautionIssue = makeHealthyIssue({
      assigneeDisplayName: undefined,
      remoteDocs: [],
      descriptionAdf: 'Brief update with acceptance criteria: user sees retry status.',
    });
    const r1 = evaluateReleaseReadiness({
      issue: cautionIssue,
      teamworkGraph: makeLiveTwg(),
      waiver,
      nowIso: '2026-12-01T19:00:00.000Z',
    });
    expect(r1.rawVerdict).toBe('CAUTION');
    expect(r1.effectiveVerdict).toBe('SHIP');
    expect(r1.waiver?.approvedByName).toBe('Grace Hopper');

    // Case 2: Expired waiver does NOT elevate CAUTION
    const rExpired = evaluateReleaseReadiness({
      issue: cautionIssue,
      teamworkGraph: makeLiveTwg(),
      waiver,
      nowIso: '2026-12-10T19:00:00.000Z',
    });
    expect(rExpired.effectiveVerdict).toBe('CAUTION');
    expect(rExpired.waiver).toBeNull();

    // Case 3: Hard open blocker stays HOLD even with waiver
    const blockedIssue = makeHealthyIssue({
      linkedIssues: [
        {
          key: 'SHIP-101',
          summary: 'Unresolved DB lock bug',
          statusName: 'Open',
          statusCategoryKey: 'new',
          priorityName: 'High',
          issueTypeName: 'Bug',
          relation: 'is blocked by',
          isBlocking: true,
          isResolved: false,
        },
      ],
    });
    const rBlocked = evaluateReleaseReadiness({
      issue: blockedIssue,
      teamworkGraph: makeLiveTwg(),
      waiver,
      nowIso: '2026-12-01T19:00:00.000Z',
    });
    expect(rBlocked.effectiveVerdict).toBe('HOLD');
  });

  it('flags overloaded assignees from Teamwork Graph and enforces custom required labels', () => {
    const report = evaluateReleaseReadiness({
      issue: makeHealthyIssue({ labels: ['release-candidate'] }),
      teamworkGraph: makeLiveTwg({ assigneeActiveItemsCount: 12 }),
      policy: { requiredLabels: ['security-approved'] },
      nowIso: '2026-12-01T19:00:00.000Z',
    });

    expect(report.checks.find((c) => c.id === 'teamwork_graph')?.status).toBe('WARN');
    const policyCheck = report.checks.find((c) => c.id === 'team_policy');
    expect(policyCheck?.status).toBe('WARN');
    expect(policyCheck?.summary).toContain('security-approved');
  });

  it('normalizes out-of-range policy values safely', () => {
    const p = normalizePolicy({
      minShipScore: 150,
      minCautionScore: 120,
      requiredLabels: ['  qa ', '', 'qa'],
      staleDocThresholdDays: 1,
    });
    expect(p.minShipScore).toBe(100);
    expect(p.minCautionScore).toBe(95);
    expect(p.requiredLabels).toEqual(['qa']);
    expect(p.staleDocThresholdDays).toBe(7);
  });
});

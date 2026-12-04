import { describe, expect, it } from 'vitest';
import {
  classifyWorkloadRisk,
  extractProjectKeysFromEntities,
} from '../src/engine/teamworkMetrics';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import type { JiraIssueInput, TeamworkGraphSignal } from '../src/types/shipgate';

function makeBaseIssue(): JiraIssueInput {
  return {
    id: '501',
    key: 'PLAT-9',
    summary: 'Upgrade TLS cipher suite',
    descriptionAdf:
      'Context: Upgrades TLS defaults cleanly across ingress gateways with zero downtime. ' +
      'Acceptance Criteria: Given TLS 1.3 handshake, When client connects, Then negotiated cipher is AEAD. ' +
      'Test Plan: Canary verification passes. Rollback Plan: Toggle ingress flag off.',
    statusName: 'Ready for Release',
    statusCategoryKey: 'indeterminate',
    priorityName: 'Medium',
    issueTypeName: 'Story',
    assigneeAccountId: 'u-9',
    assigneeDisplayName: 'Grace Hopper',
    labels: ['qa-signed-off'],
    components: ['ingress'],
    fixVersions: ['v3.0'],
    linkedIssues: [],
    remoteDocs: [
      {
        title: 'TLS Upgrade Runbook',
        url: 'https://demo.atlassian.net/wiki/pages/501',
        isConfluence: true,
        pageId: '501',
        hasRollbackSection: true,
        hasTestPlanSection: true,
        ageDays: 2,
      },
    ],
    recentRelatedIncidents: [],
  };
}

describe('Teamwork Graph metrics & workload risk classification', () => {
  it('extracts sorted unique Jira project keys from entity issue keys', () => {
    expect(
      extractProjectKeysFromEntities([
        'plat-1',
        'CORE-99',
        'PLAT-2',
        undefined,
        'invalid-key-with-no-uppercase-check-12345678901234567',
        'SEC_OPS-4',
      ])
    ).toEqual(['CORE', 'PLAT', 'SEC_OPS']);
  });

  it('classifies HEALTHY, ELEVATED, and OVERLOADED including cross-project context switching', () => {
    expect(classifyWorkloadRisk(3, 1)).toBe('HEALTHY');
    expect(classifyWorkloadRisk(5, 2)).toBe('HEALTHY');
    expect(classifyWorkloadRisk(6, 2)).toBe('ELEVATED');
    expect(classifyWorkloadRisk(4, 3)).toBe('ELEVATED');
    expect(classifyWorkloadRisk(10, 1)).toBe('OVERLOADED');
    // Cross-project burnout: 7 active items spread across 4 distinct projects -> OVERLOADED!
    expect(classifyWorkloadRisk(7, 4)).toBe('OVERLOADED');
  });

  it('penalizes cross-project overloaded assignees in evaluateReleaseReadiness', () => {
    const twg: TeamworkGraphSignal = {
      available: true,
      issueAri: 'ari:cloud:jira:site-1:issue/501',
      linkedObjectsCount: 8,
      assigneeActiveItemsCount: 8,
      crossProjectSpread: 4,
      connectedProjects: ['AUTH', 'CORE', 'PAY', 'PLAT'],
      workloadRiskTier: 'OVERLOADED',
      queryLatencyMs: 84,
      queriesExecuted: 2,
      connectedEntities: [],
    };
    const report = evaluateReleaseReadiness({
      issue: makeBaseIssue(),
      teamworkGraph: twg,
      nowIso: '2026-12-04T02:00:00.000Z',
    });

    const check = report.checks.find((c) => c.id === 'teamwork_graph');
    expect(check?.status).toBe('WARN');
    expect(check?.score).toBe(7);
    expect(check?.summary).toContain('across 4 projects');
    expect(check?.details.some((d) => d.includes('84ms'))).toBe(true);
  });

  it('applies gentle -1 point signal for ELEVATED load without triggering WARN', () => {
    const twg: TeamworkGraphSignal = {
      available: true,
      issueAri: 'ari:cloud:jira:site-1:issue/501',
      linkedObjectsCount: 5,
      assigneeActiveItemsCount: 7,
      crossProjectSpread: 2,
      connectedProjects: ['CORE', 'PLAT'],
      workloadRiskTier: 'ELEVATED',
      connectedEntities: [],
    };
    const report = evaluateReleaseReadiness({
      issue: makeBaseIssue(),
      teamworkGraph: twg,
      nowIso: '2026-12-04T02:00:00.000Z',
    });
    const check = report.checks.find((c) => c.id === 'teamwork_graph');
    expect(check?.status).toBe('PASS');
    expect(check?.score).toBe(9);
  });
});

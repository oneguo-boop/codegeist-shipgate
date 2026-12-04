import { describe, expect, it } from 'vitest';
import { getPolicyPreset, POLICY_PRESETS } from '../src/engine/policy';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import type { JiraIssueInput, TeamworkGraphSignal } from '../src/types/shipgate';

const sampleIssue: JiraIssueInput = {
  id: '301',
  key: 'REL-12',
  summary: 'Roll out search autocomplete v2 behind feature flag',
  descriptionAdf:
    'Context: Progressive canary rollout for autocomplete v2 across 10% of workspaces. ' +
    'Acceptance Criteria: Latency p95 stays under 45ms. ' +
    'Test Plan: Automated smoke checks green. Rollback Plan: Disable feature flag search.v2.',
  statusName: 'In Review',
  statusCategoryKey: 'indeterminate',
  priorityName: 'Medium',
  issueTypeName: 'Story',
  assigneeAccountId: 'u-1',
  assigneeDisplayName: 'Ada Lovelace',
  labels: ['canary'],
  components: ['search'],
  fixVersions: ['v2.5'],
  linkedIssues: [],
  remoteDocs: [],
  recentRelatedIncidents: [],
};

const sampleTwg: TeamworkGraphSignal = {
  available: true,
  linkedObjectsCount: 2,
  assigneeActiveItemsCount: 3,
  crossProjectSpread: 1,
  connectedProjects: ['REL'],
  workloadRiskTier: 'HEALTHY',
  connectedEntities: [],
};

describe('Team Policy Presets (Balanced / Strict SOC2 / Fast Canary)', () => {
  it('provides all three normalized presets with expected guardrails', () => {
    expect(Object.keys(POLICY_PRESETS)).toEqual(['balanced', 'strict_enterprise', 'fast_canary']);

    const strict = getPolicyPreset('strict_enterprise');
    expect(strict.minShipScore).toBe(88);
    expect(strict.requireConfluenceRunbook).toBe(true);
    expect(strict.requiredLabels).toEqual(['qa-signed-off']);
    expect(strict.autoCommentOnHold).toBe(true);

    const canary = getPolicyPreset('fast_canary');
    expect(canary.minShipScore).toBe(72);
    expect(canary.blockOnOpenBlocker).toBe(true);
    expect(canary.requireConfluenceRunbook).toBe(false);
  });

  it('enforces stricter verdict under strict_enterprise than fast_canary on the exact same issue', () => {
    const strictReport = evaluateReleaseReadiness({
      issue: sampleIssue,
      teamworkGraph: sampleTwg,
      policy: getPolicyPreset('strict_enterprise'),
      nowIso: '2026-12-04T02:00:00.000Z',
    });

    const canaryReport = evaluateReleaseReadiness({
      issue: sampleIssue,
      teamworkGraph: sampleTwg,
      policy: getPolicyPreset('fast_canary'),
      nowIso: '2026-12-04T02:00:00.000Z',
    });

    expect(strictReport.effectiveVerdict).toBe('CAUTION');
    expect(strictReport.checks.find((c) => c.id === 'confluence_runbook')?.status).toBe('FAIL');
    expect(strictReport.checks.find((c) => c.id === 'team_policy')?.summary).toContain(
      'qa-signed-off'
    );

    expect(canaryReport.effectiveVerdict).toBe('SHIP');
    expect(canaryReport.score).toBeGreaterThan(strictReport.score);
  });
});

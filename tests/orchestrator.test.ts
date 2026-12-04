import { describe, expect, it } from 'vitest';
import { ReadinessOrchestrator } from '../src/services/readinessOrchestrator';
import type { JiraServicePort } from '../src/services/jiraClient';
import type { ConfluenceServicePort } from '../src/services/confluenceClient';
import type { TeamworkGraphPort } from '../src/services/teamworkGraphClient';
import type { AuditLogEntry, StorageServicePort } from '../src/services/storageService';
import type { JiraIssueInput, ReleaseWaiver, ScoreSnapshot, TeamPolicy } from '../src/types/shipgate';
import { DEFAULT_TEAM_POLICY, normalizePolicy } from '../src/engine/policy';

function createInMemoryStorage(): StorageServicePort {
  const policies = new Map<string, TeamPolicy>();
  const histories = new Map<string, ScoreSnapshot[]>();
  const waivers = new Map<string, ReleaseWaiver>();
  const audits = new Map<string, AuditLogEntry[]>();

  return {
    async getPolicy(projectKey) {
      return policies.get(projectKey) ?? { ...DEFAULT_TEAM_POLICY, requiredLabels: [] };
    },
    async savePolicy(projectKey, partial) {
      const merged = normalizePolicy({ ...(await this.getPolicy(projectKey)), ...partial });
      policies.set(projectKey, merged);
      return merged;
    },
    async getHistory(issueKey) {
      return histories.get(issueKey) ?? [];
    },
    async appendHistory(issueKey, snap) {
      const list = [...(histories.get(issueKey) ?? []), snap];
      histories.set(issueKey, list);
      return list;
    },
    async getWaiver(issueKey) {
      return waivers.get(issueKey) ?? null;
    },
    async saveWaiver(w) {
      waivers.set(w.issueKey, w);
    },
    async clearWaiver(issueKey) {
      waivers.delete(issueKey);
    },
    async getAuditLog(projectKey) {
      return audits.get(projectKey) ?? [];
    },
    async appendAuditLog(entry) {
      audits.set(entry.projectKey, [entry, ...(audits.get(entry.projectKey) ?? [])]);
    },
  };
}

describe('ReadinessOrchestrator integration flows', () => {
  it('runs end-to-end HOLD -> Confluence brief creation -> waiver -> project release scan', async () => {
    const issues = new Map<string, JiraIssueInput>([
      [
        'DEMO-1',
        {
          id: '101',
          key: 'DEMO-1',
          summary: 'Launch v2.4 Checkout Retry',
          descriptionAdf:
            'Context: Resilient retry pipeline for webhook callbacks with full test plan and acceptance criteria.',
          statusName: 'In Review',
          statusCategoryKey: 'indeterminate',
          priorityName: 'High',
          issueTypeName: 'Story',
          assigneeAccountId: 'u-1',
          assigneeDisplayName: 'Lukas Dev',
          labels: ['release-candidate'],
          components: ['checkout'],
          fixVersions: ['v2.4'],
          linkedIssues: [],
          remoteDocs: [],
          recentRelatedIncidents: [],
        },
      ],
      [
        'DEMO-2',
        {
          id: '102',
          key: 'DEMO-2',
          summary: 'Blocked Payment Migration',
          descriptionAdf: 'Minimal spec',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          priorityName: 'Highest',
          issueTypeName: 'Story',
          labels: [],
          components: ['checkout'],
          fixVersions: ['v2.4'],
          linkedIssues: [
            {
              key: 'DEMO-3',
              summary: 'P1 DB deadlock',
              statusName: 'Open',
              statusCategoryKey: 'new',
              priorityName: 'Highest',
              issueTypeName: 'Bug',
              relation: 'is blocked by',
              isBlocking: true,
              isResolved: false,
            },
          ],
          remoteDocs: [],
          recentRelatedIncidents: [],
        },
      ],
    ]);

    const commentsPosted: Array<{ issueKey: string; body: Record<string, unknown> }> = [];

    const jira: JiraServicePort = {
      async getCurrentUser() {
        return { accountId: 'u-1', displayName: 'Lukas Dev' };
      },
      async fetchIssueInput(issueKey) {
        const found = issues.get(issueKey);
        if (!found) throw new Error(`Missing ${issueKey}`);
        return structuredClone(found);
      },
      async searchProjectIssueKeys() {
        return ['DEMO-1', 'DEMO-2'];
      },
      async postIssueComment(issueKey, adfBody) {
        commentsPosted.push({ issueKey, body: adfBody });
        return { id: `c-${commentsPosted.length}` };
      },
      async addRemoteLink(issueKey, title, url) {
        const target = issues.get(issueKey);
        if (target) {
          target.remoteDocs.push({
            title,
            url,
            isConfluence: true,
            pageId: '999',
          });
        }
      },
      async seedDemoScenario() {
        return {
          featureKey: 'DEMO-1',
          blockerKey: 'DEMO-3',
          dependencyKey: 'DEMO-4',
          message: 'Seeded',
        };
      },
    };

    const confluence: ConfluenceServicePort = {
      async enrichConfluenceDocs(docs) {
        return docs.map((d) =>
          d.pageId === '999'
            ? { ...d, hasRollbackSection: true, hasTestPlanSection: true, ageDays: 0 }
            : d
        );
      },
      async createReleaseBriefPage(report) {
        return {
          pageId: '999',
          title: `Release Readiness Brief — ${report.issueKey}`,
          webUrl: 'https://demo.atlassian.net/wiki/spaces/ENG/pages/999',
        };
      },
    };

    const teamworkGraph: TeamworkGraphPort = {
      async fetchIssueContext({ issueId }) {
        return {
          available: true,
          issueAri: `ari:cloud:jira:site-1:issue/${issueId}`,
          linkedObjectsCount: 2,
          assigneeActiveItemsCount: 3,
          connectedEntities: [{ type: 'JiraWorkItem', title: 'Connected' }],
        };
      },
    };

    const storage = createInMemoryStorage();
    const orch = new ReadinessOrchestrator({ jira, confluence, teamworkGraph, storage });

    // 1. Evaluate DEMO-1 before Confluence brief (should be < 100 and missing Confluence doc)
    const before = await orch.evaluateIssue({
      issueKey: 'DEMO-1',
      cloudId: 'site-1',
      source: 'panel',
    });
    expect(before.confluenceDocs).toHaveLength(0);
    expect(before.score).toBeLessThan(95);

    // 2. Generate & link Confluence Release Brief -> score jumps and Confluence check passes!
    const created = await orch.generateAndLinkConfluenceBrief({
      issueKey: 'DEMO-1',
      cloudId: 'site-1',
    });
    expect(created.pageId).toBe('999');
    expect(created.report.score).toBeGreaterThan(before.score);
    expect(created.report.effectiveVerdict).toBe('SHIP');
    expect(created.report.confluenceDocs).toHaveLength(1);

    // 3. Post gate comment
    const commentRes = await orch.postGateSummaryComment({
      issueKey: 'DEMO-1',
      cloudId: 'site-1',
    });
    expect(commentRes.commentId).toBe('c-1');
    expect(commentsPosted).toHaveLength(1);

    // 4. Scan project release: DEMO-2 is HOLD, so project release verdict is HOLD
    const tower = await orch.scanProjectRelease({ projectKey: 'DEMO', cloudId: 'site-1' });
    expect(tower.totalIssues).toBe(2);
    expect(tower.shipCount).toBe(1);
    expect(tower.holdCount).toBe(1);
    expect(tower.releaseVerdict).toBe('HOLD');
    expect(tower.items[0].issueKey).toBe('DEMO-2'); // sorted highest-risk first
    expect(tower.pillarHealth).toHaveLength(6);
    const blockersHealth = tower.pillarHealth.find((p) => p.id === 'blockers');
    expect(blockersHealth?.failingCount).toBe(1);

    // 4b. Run counterfactual remediation simulation on blocked DEMO-2
    const sim = await orch.simulateRemediation({
      issueKey: 'DEMO-2',
      cloudId: 'site-1',
      assumptions: {
        resolveBlockers: true,
        addConfluenceBrief: true,
        completeSpec: true,
        satisfyPolicy: true,
      },
    });
    expect(sim.baselineVerdict).toBe('HOLD');
    expect(sim.simulatedVerdict).toBe('SHIP');
    expect(sim.simulatedScore).toBe(100);
    expect(sim.scoreDelta).toBeGreaterThan(50);

    // 5. Audit log recorded evaluations, brief creation, and comment posting
    const logs = await orch.getAuditLog('DEMO');
    expect(logs.some((l) => l.action === 'brief_created')).toBe(true);
    expect(logs.some((l) => l.action === 'comment_posted')).toBe(true);
  });
});

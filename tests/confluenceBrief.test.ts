import { describe, expect, it } from 'vitest';
import { buildConfluenceReleaseBriefStorage } from '../src/engine/confluenceBrief';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import type { JiraIssueInput, TeamworkGraphSignal } from '../src/types/shipgate';

describe('Confluence Release Brief storage builder', () => {
  it('generates valid Confluence storage XHTML with Rollback, Test Plan, and escaped XML', () => {
    const issue: JiraIssueInput = {
      id: '2001',
      key: 'CORE-7',
      summary: 'Auth & Token <Refresh> "Fix"',
      descriptionAdf: 'Acceptance Criteria: refresh tokens rotate safely with rollback.',
      statusName: 'In Review',
      statusCategoryKey: 'indeterminate',
      priorityName: 'High',
      issueTypeName: 'Story',
      assigneeDisplayName: 'Linus <Lead>',
      labels: [],
      components: ['auth'],
      fixVersions: ['v3.1.0'],
      linkedIssues: [],
      remoteDocs: [],
      recentRelatedIncidents: [],
    };
    const twg: TeamworkGraphSignal = {
      available: true,
      linkedObjectsCount: 2,
      assigneeActiveItemsCount: 3,
      connectedEntities: [],
    };

    const report = evaluateReleaseReadiness({
      issue,
      teamworkGraph: twg,
      nowIso: '2026-12-01T19:00:00.000Z',
    });

    const { title, storageHtml } = buildConfluenceReleaseBriefStorage(report);

    expect(title).toContain('CORE-7');
    expect(storageHtml).toContain('<h2>4. Test Plan &amp; Verification</h2>');
    expect(storageHtml).toContain('<h2>5. Rollback Plan &amp; Mitigation</h2>');
    expect(storageHtml).toContain('&lt;Refresh&gt;');
    expect(storageHtml).toContain('&lt;Lead&gt;');
    expect(storageHtml).not.toContain('<Refresh>');
    expect(storageHtml).not.toContain('<Lead>');
  });
});

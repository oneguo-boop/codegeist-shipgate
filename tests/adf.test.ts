import { describe, expect, it } from 'vitest';
import { buildGateCommentAdf, extractSpecSignals } from '../src/engine/adf';
import { evaluateReleaseReadiness } from '../src/engine/evaluator';
import type { JiraIssueInput, TeamworkGraphSignal } from '../src/types/shipgate';

describe('ADF spec extraction & comment builder', () => {
  it('extracts plain text, acceptance criteria, rollback notes, and ADF task items', () => {
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Context: Enables idempotent checkout webhook retries with exponential backoff across partner merchants.',
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Acceptance Criteria: Given a 503 response, When retry worker runs, Then no duplicate charges occur.',
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Test Plan: Integration tests verify dead-letter alerts. Rollback Plan: Disable feature flag checkout.retry.v2.',
            },
          ],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { state: 'DONE' },
              content: [{ type: 'text', text: 'Unit tests green' }],
            },
            {
              type: 'taskItem',
              attrs: { state: 'TODO' },
              content: [{ type: 'text', text: 'Staging canary soak complete' }],
            },
          ],
        },
      ],
    };

    const signals = extractSpecSignals(adf);
    expect(signals.wordCount).toBeGreaterThan(25);
    expect(signals.hasAcceptanceCriteria).toBe(true);
    expect(signals.hasTestNotes).toBe(true);
    expect(signals.hasRollbackNotes).toBe(true);
    expect(signals.taskItemsTotal).toBe(2);
    expect(signals.taskItemsDone).toBe(1);
  });

  it('handles empty or null descriptions safely', () => {
    const signals = extractSpecSignals(null);
    expect(signals.wordCount).toBe(0);
    expect(signals.hasAcceptanceCriteria).toBe(false);
    expect(signals.taskItemsTotal).toBe(0);
  });

  it('builds a valid ADF document with table rows and recommended actions', () => {
    const issue: JiraIssueInput = {
      id: '10001',
      key: 'ENG-42',
      summary: 'Checkout webhook retry',
      descriptionAdf: 'Short note',
      statusName: 'In Review',
      statusCategoryKey: 'indeterminate',
      priorityName: 'High',
      issueTypeName: 'Story',
      labels: [],
      components: ['checkout'],
      fixVersions: ['v2.4.0'],
      linkedIssues: [],
      remoteDocs: [],
      recentRelatedIncidents: [],
    };
    const twg: TeamworkGraphSignal = {
      available: false,
      linkedObjectsCount: 0,
      assigneeActiveItemsCount: 0,
      connectedEntities: [],
    };

    const report = evaluateReleaseReadiness({ issue, teamworkGraph: twg, nowIso: '2026-12-01T19:00:00.000Z' });
    const adf = buildGateCommentAdf(report);

    expect(adf.type).toBe('doc');
    expect(adf.version).toBe(1);
    const content = adf.content as Array<{ type: string; content?: unknown[] }>;
    const table = content.find((c) => c.type === 'table');
    expect(table).toBeDefined();
    expect((table?.content as unknown[]).length).toBe(7); // 1 header + 6 checks
    expect(content.some((c) => c.type === 'orderedList')).toBe(true);
  });

  it('emits bulletList recommended actions when issue is already SHIP with minor warnings', () => {
    const issue: JiraIssueInput = {
      id: '10002',
      key: 'ENG-43',
      summary: 'Ready feature with minor Confluence warning',
      descriptionAdf:
        'Context: Adds cached pricing lookup across storefront services with rollback plan and full test plan. ' +
        'Acceptance Criteria: Given cache miss, When service queries DB, Then response populates cache.',
      statusName: 'Ready',
      statusCategoryKey: 'indeterminate',
      priorityName: 'Medium',
      issueTypeName: 'Story',
      assigneeDisplayName: 'Ada Lovelace',
      labels: [],
      components: ['pricing'],
      fixVersions: ['v2.4.0'],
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
      nowIso: '2026-12-04T02:00:00.000Z',
    });
    expect(report.effectiveVerdict).toBe('SHIP');
    const adf = buildGateCommentAdf(report);
    const content = adf.content as Array<{ type: string }>;
    expect(content.some((c) => c.type === 'bulletList')).toBe(true);
  });
});

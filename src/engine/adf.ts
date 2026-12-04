import type { ShipGateReport } from '../types/shipgate';

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

export interface ExtractedSpecSignals {
  plainText: string;
  wordCount: number;
  hasAcceptanceCriteria: boolean;
  hasTestNotes: boolean;
  hasRollbackNotes: boolean;
  taskItemsTotal: number;
  taskItemsDone: number;
}

/**
 * Recursively extracts plain text and structured task/checklist metrics
 * from Jira Cloud Atlassian Document Format (ADF) or plain strings.
 */
export function extractSpecSignals(description: unknown): ExtractedSpecSignals {
  if (!description) {
    return {
      plainText: '',
      wordCount: 0,
      hasAcceptanceCriteria: false,
      hasTestNotes: false,
      hasRollbackNotes: false,
      taskItemsTotal: 0,
      taskItemsDone: 0,
    };
  }

  if (typeof description === 'string') {
    return analyzePlainText(description, 0, 0);
  }

  const chunks: string[] = [];
  let taskItemsTotal = 0;
  let taskItemsDone = 0;

  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const n = node as AdfNode;

    if (n.type === 'taskItem') {
      taskItemsTotal += 1;
      if (n.attrs?.state === 'DONE') {
        taskItemsDone += 1;
      }
    }

    if (typeof n.text === 'string' && n.text.length > 0) {
      chunks.push(n.text);
    } else if (n.type === 'hardBreak') {
      chunks.push('\n');
    } else if (n.type === 'inlineCard' && typeof n.attrs?.url === 'string') {
      chunks.push(n.attrs.url);
    }

    if (Array.isArray(n.content)) {
      for (const child of n.content) {
        walk(child);
      }
      if (
        n.type === 'paragraph' ||
        n.type === 'heading' ||
        n.type === 'listItem' ||
        n.type === 'taskItem' ||
        n.type === 'tableRow'
      ) {
        chunks.push('\n');
      }
    }
  };

  walk(description);
  const plainText = chunks.join(' ').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();
  return analyzePlainText(plainText, taskItemsTotal, taskItemsDone);
}

function analyzePlainText(
  plainText: string,
  adfTasksTotal: number,
  adfTasksDone: number
): ExtractedSpecSignals {
  const words = plainText.split(/\s+/).filter((w) => w.length > 0);
  const lower = plainText.toLowerCase();

  // Also detect markdown-style checklists inside descriptions: - [ ] / - [x]
  const mdChecked = (plainText.match(/\[\s*[xX]\s*\]/g) || []).length;
  const mdUnchecked = (plainText.match(/\[\s\]/g) || []).length;
  const taskItemsTotal = adfTasksTotal + mdChecked + mdUnchecked;
  const taskItemsDone = adfTasksDone + mdChecked;

  const hasAcceptanceCriteria =
    /acceptance\s*criteria|\bgiven\b.+\bwhen\b.+\bthen\b|definition\s+of\s+done|\bac\s*[:\n]|验收标准|验收条件/i.test(
      plainText
    ) || taskItemsTotal >= 2;

  const hasTestNotes =
    /test\s*(plan|case|coverage|verification|strategy)|qa\s*(plan|check|verified)|unit\s*test|integration\s*test|e2e|测试计划|验证步骤/i.test(
      lower
    );

  const hasRollbackNotes =
    /rollback|roll\s*back|revert\s*plan|feature\s*flag|kill\s*switch|canary|backout|回滚|降级方案/i.test(
      lower
    );

  return {
    plainText,
    wordCount: words.length,
    hasAcceptanceCriteria,
    hasTestNotes,
    hasRollbackNotes,
    taskItemsTotal,
    taskItemsDone,
  };
}

/**
 * Builds a clean Atlassian Document Format (ADF) comment summarizing
 * a ShipGate readiness report for Jira REST API v3.
 */
export function buildGateCommentAdf(report: ShipGateReport): Record<string, unknown> {
  const verdictEmoji =
    report.effectiveVerdict === 'SHIP'
      ? '✅'
      : report.effectiveVerdict === 'CAUTION'
        ? '⚠️'
        : '🛑';

  const checkRows = report.checks.map((check) => {
    const badge = check.status === 'PASS' ? 'PASS' : check.status === 'WARN' ? 'WARN' : 'FAIL';
    return {
      type: 'tableRow',
      content: [
        tableCell(check.title),
        tableCell(`${badge} (${check.score}/${check.maxScore})`),
        tableCell(check.summary),
      ],
    };
  });

  const content: Record<string, unknown>[] = [
    {
      type: 'heading',
      attrs: { level: 3 },
      content: [
        {
          type: 'text',
          text: `${verdictEmoji} ShipGate Release Readiness: ${report.effectiveVerdict} (${report.score}/100)`,
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `Issue ${report.issueKey} evaluated at ${report.evaluatedAt}.`,
        },
        ...(report.waiver
          ? [
              {
                type: 'text',
                text: ` Active waiver by ${report.waiver.approvedByName}: "${report.waiver.reason}".`,
              },
            ]
          : []),
      ],
    },
    {
      type: 'table',
      attrs: { isNumberColumnEnabled: false, layout: 'default' },
      content: [
        {
          type: 'tableRow',
          content: [
            tableHeaderCell('Context Check'),
            tableHeaderCell('Status & Score'),
            tableHeaderCell('Findings'),
          ],
        },
        ...checkRows,
      ],
    },
  ];

  if (report.remediationPlan?.minimumPathToShip?.length > 0) {
    content.push({
      type: 'heading',
      attrs: { level: 4 },
      content: [
        {
          type: 'text',
          text: `Fastest Path to SHIP (${report.score} -> ${report.remediationPlan.projectedScoreAfterPath}/100)`,
        },
      ],
    });
    content.push({
      type: 'orderedList',
      content: report.remediationPlan.minimumPathToShip.map((step) => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `${step.title} (${step.scoreBefore} -> ${step.scoreAfter}, +${step.delta} pts, ${step.verdictAfter})`,
              },
            ],
          },
        ],
      })),
    });
  } else if (report.recommendedActions.length > 0) {
    content.push({
      type: 'heading',
      attrs: { level: 4 },
      content: [{ type: 'text', text: 'Recommended Next Actions' }],
    });
    content.push({
      type: 'bulletList',
      content: report.recommendedActions.map((action) => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: action }],
          },
        ],
      })),
    });
  }

  return {
    type: 'doc',
    version: 1,
    content,
  };
}

function tableHeaderCell(text: string): Record<string, unknown> {
  return {
    type: 'tableHeader',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text, marks: [{ type: 'strong' }] }],
      },
    ],
  };
}

function tableCell(text: string): Record<string, unknown> {
  return {
    type: 'tableCell',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  };
}

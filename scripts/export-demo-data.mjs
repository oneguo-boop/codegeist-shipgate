import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// Compile evaluator/confluenceBrief/adf quickly via tsx-free esbuild/node or vitest? We can import via vite/node or bundle to /tmp!
const require = createRequire(import.meta.url);
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

// Lightweight inline compile of engine files into /tmp/shipgate-demo-engine
const outDir = '/tmp/shipgate-demo-engine';
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const rel of ['src/engine/policy.ts', 'src/engine/adf.ts', 'src/engine/evaluator.ts', 'src/engine/confluenceBrief.ts']) {
  const src = fs.readFileSync(rel, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const target = path.join(outDir, path.basename(rel).replace(/\.ts$/, '.js'));
  fs.writeFileSync(target, transpiled);
}

const { evaluateReleaseReadiness } = require(`${outDir}/evaluator.js`);
const { buildConfluenceReleaseBriefStorage } = require(`${outDir}/confluenceBrief.js`);

const baseIssue = {
  id: '10042',
  key: 'SHIP-42',
  summary: 'Launch v2.4 Checkout Webhook Retry Pipeline',
  descriptionAdf:
    'Context: Adds exponential backoff and idempotency keys to checkout webhook delivery for partner reliability. ' +
    'Acceptance Criteria: Given a transient 503 response, When retry executes, Then delivery retries up to 5 times without duplicate charges. ' +
    'Test Plan: Integration tests cover duplicate delivery, timeout backoff, and dead-letter queue alerts. ' +
    'Rollback Plan: Toggle feature flag checkout.webhook.retry.v2 off immediately.',
  statusName: 'Ready for Release',
  statusCategoryKey: 'indeterminate',
  priorityName: 'High',
  issueTypeName: 'Story',
  assigneeAccountId: '712020:57c46715',
  assigneeDisplayName: 'Hui Guo (Release Lead)',
  labels: ['release-candidate', 'qa-signed-off'],
  components: ['checkout-payments'],
  fixVersions: ['v2.4.0'],
  linkedIssues: [
    {
      key: 'SHIP-99',
      summary: 'P1 Blocker: Idempotency cache misses tenant prefix under high load',
      statusName: 'In Progress',
      statusCategoryKey: 'indeterminate',
      priorityName: 'Highest',
      issueTypeName: 'Bug',
      relation: 'is blocked by',
      isBlocking: true,
      isResolved: false,
    },
    {
      key: 'SHIP-38',
      summary: 'Provision dead-letter queue CloudWatch alarm',
      statusName: 'Done',
      statusCategoryKey: 'done',
      priorityName: 'Medium',
      issueTypeName: 'Task',
      relation: 'is blocked by',
      isBlocking: true,
      isResolved: true,
    },
  ],
  remoteDocs: [],
  recentRelatedIncidents: [],
};

const liveTwg = {
  available: true,
  issueAri: 'ari:cloud:jira:6a260b0e:issue/10042',
  linkedObjectsCount: 4,
  assigneeActiveItemsCount: 4,
  connectedEntities: [
    { type: 'JiraWorkItem', key: 'SHIP-42', title: 'Launch v2.4 Checkout Webhook Retry Pipeline', status: 'Ready for Release' },
    { type: 'JiraWorkItem', key: 'SHIP-99', title: 'P1 Blocker: Idempotency cache misses tenant prefix', status: 'In Progress' },
    { type: 'AssignedWorkItem', key: 'SHIP-38', title: 'Provision dead-letter queue CloudWatch alarm' },
    { type: 'AssignedWorkItem', key: 'SHIP-45', title: 'Audit webhook signature rotation metrics' },
  ],
  note: 'Queried Atlassian Teamwork Graph for ari:cloud:jira:6a260b0e:issue/10042.',
};

// Stage 1: Initial HOLD (open P1 blocker, no Confluence runbook)
const stage1 = evaluateReleaseReadiness({
  issue: baseIssue,
  teamworkGraph: liveTwg,
  nowIso: '2026-12-01T19:30:00Z',
  history: [{ timestamp: '2026-12-01T19:30:00Z', score: 67, verdict: 'HOLD', source: 'panel' }],
});

// Stage 2: After Generate Confluence Release Brief (linked runbook, blocker still open -> HOLD!)
const brief = buildConfluenceReleaseBriefStorage(stage1);
const issueWithDoc = {
  ...baseIssue,
  remoteDocs: [
    {
      title: brief.title,
      url: 'https://lukaslabs.atlassian.net/wiki/spaces/ENG/pages/409612',
      isConfluence: true,
      pageId: '409612',
      hasRollbackSection: true,
      hasTestPlanSection: true,
      ageDays: 0,
    },
  ],
};
const stage2 = evaluateReleaseReadiness({
  issue: issueWithDoc,
  teamworkGraph: liveTwg,
  nowIso: '2026-12-01T19:34:00Z',
  history: [
    { timestamp: '2026-12-01T19:30:00Z', score: stage1.score, verdict: stage1.effectiveVerdict, source: 'panel' },
    { timestamp: '2026-12-01T19:34:00Z', score: 75, verdict: 'HOLD', source: 'panel' },
  ],
});

// Stage 3: Blocker SHIP-99 resolved -> SHIP 100/100!
const issueShip = {
  ...issueWithDoc,
  linkedIssues: issueWithDoc.linkedIssues.map((l) =>
    l.key === 'SHIP-99' ? { ...l, statusName: 'Done', statusCategoryKey: 'done', isResolved: true } : l
  ),
};
const stage3 = evaluateReleaseReadiness({
  issue: issueShip,
  teamworkGraph: liveTwg,
  nowIso: '2026-12-01T19:38:00Z',
  history: [
    { timestamp: '2026-12-01T19:30:00Z', score: stage1.score, verdict: stage1.effectiveVerdict, source: 'panel' },
    { timestamp: '2026-12-01T19:34:00Z', score: stage2.score, verdict: stage2.effectiveVerdict, source: 'panel' },
    { timestamp: '2026-12-01T19:38:00Z', score: 100, verdict: 'SHIP', source: 'trigger' },
  ],
});

const out = { stage1, stage2, stage3, briefTitle: brief.title };
writeFileSync('/tmp/shipgate-demo-data.json', JSON.stringify(out, null, 2));
console.log('Exported real engine results:', {
  stage1: `${stage1.effectiveVerdict} (${stage1.score}/100)`,
  stage2: `${stage2.effectiveVerdict} (${stage2.score}/100)`,
  stage3: `${stage3.effectiveVerdict} (${stage3.score}/100)`,
});
fs.rmSync(outDir, { recursive: true, force: true });

import { ForgeJiraClient } from '../services/jiraClient';
import { ForgeConfluenceClient } from '../services/confluenceClient';
import { ForgeTeamworkGraphClient } from '../services/teamworkGraphClient';
import { ForgeStorageService } from '../services/storageService';
import { ReadinessOrchestrator, extractProjectKey } from '../services/readinessOrchestrator';

const storage = new ForgeStorageService();
const orchestrator = new ReadinessOrchestrator({
  jira: new ForgeJiraClient(),
  confluence: new ForgeConfluenceClient(),
  teamworkGraph: new ForgeTeamworkGraphClient(),
  storage,
});

function resolveCloudId(payload: any, context: any): string | undefined {
  return context?.cloudId ?? payload?.context?.cloudId ?? undefined;
}

function resolveIssueKey(payload: any, context: any): string {
  const key =
    payload?.issueKey ??
    payload?.context?.jira?.issueKey ??
    context?.extension?.issue?.key ??
    '';
  return String(key).trim().toUpperCase();
}

function resolveProjectKey(payload: any, context: any): string {
  const key =
    payload?.projectKey ??
    payload?.context?.jira?.projectKey ??
    context?.extension?.project?.key ??
    '';
  return String(key).trim().toUpperCase();
}

/**
 * Rovo Action & MCP Tool 1: evaluate-ship-readiness
 * Deterministic 6-pillar release confidence score & SHIP/CAUTION/HOLD verdict for any Jira issue.
 */
export async function evaluateShipReadinessAction(payload: any, context: any) {
  const issueKey = resolveIssueKey(payload, context);
  if (!issueKey) {
    return {
      error: 'Please specify a Jira issueKey (for example, PROJ-42).',
    };
  }

  const report = await orchestrator.evaluateIssue({
    issueKey,
    cloudId: resolveCloudId(payload, context),
    source: 'mcp',
    recordSnapshot: true,
  });

  return {
    issueKey: report.issueKey,
    summary: report.issueSummary,
    status: report.issueStatus,
    score: report.score,
    verdict: report.effectiveVerdict,
    rawVerdict: report.rawVerdict,
    hasActiveWaiver: Boolean(report.waiver),
    waiverReason: report.waiver?.reason ?? null,
    openBlockers: report.openBlockers.map((b) => ({
      key: b.key,
      status: b.statusName,
      priority: b.priorityName,
      summary: b.summary,
    })),
    confluenceDocsCount: report.confluenceDocs.length,
    teamworkGraphAvailable: report.teamworkGraph.available,
    teamworkGraphLinkedCount: report.teamworkGraph.linkedObjectsCount,
    teamworkGraphWorkloadRisk: report.teamworkGraph.workloadRiskTier ?? 'HEALTHY',
    teamworkGraphCrossProjectSpread: report.teamworkGraph.crossProjectSpread ?? 0,
    checks: report.checks.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      score: c.score,
      maxScore: c.maxScore,
      summary: c.summary,
      remediation: c.remediation ?? null,
    })),
    recommendedActions: report.recommendedActions,
    remediationPlan: {
      alreadyShipReady: report.remediationPlan.alreadyShipReady,
      projectedScoreAfterPath: report.remediationPlan.projectedScoreAfterPath,
      projectedVerdictAfterPath: report.remediationPlan.projectedVerdictAfterPath,
      waiverEligible: report.remediationPlan.waiverEligible,
      waiverBlockedReason: report.remediationPlan.waiverBlockedReason ?? null,
      minimumPathToShip: report.remediationPlan.minimumPathToShip,
    },
    evaluatedAt: report.evaluatedAt,
  };
}

/**
 * Rovo Action & MCP Tool 2: scan-release-readiness
 * Project- or version-wide release risk scan across open Jira issues.
 */
export async function scanReleaseReadinessAction(payload: any, context: any) {
  const projectKey = resolveProjectKey(payload, context);
  if (!projectKey) {
    return {
      error: 'Please specify a Jira projectKey (for example, PROJ).',
    };
  }

  const fixVersion =
    typeof payload?.fixVersion === 'string' && payload.fixVersion.trim()
      ? payload.fixVersion.trim()
      : undefined;
  const maxResults =
    typeof payload?.maxResults === 'number' && Number.isFinite(payload.maxResults)
      ? Math.max(1, Math.min(25, Math.round(payload.maxResults)))
      : 15;

  const summary = await orchestrator.scanProjectRelease({
    projectKey,
    cloudId: resolveCloudId(payload, context),
    fixVersion,
    maxResults,
  });

  return {
    projectKey: summary.projectKey,
    fixVersion: fixVersion ?? 'All open issues',
    releaseVerdict: summary.releaseVerdict,
    averageScore: summary.averageScore,
    counts: {
      total: summary.totalIssues,
      ship: summary.shipCount,
      caution: summary.cautionCount,
      hold: summary.holdCount,
    },
    pillarHealth: summary.pillarHealth,
    highestRiskIssues: summary.items.slice(0, 10),
    evaluatedAt: summary.evaluatedAt,
  };
}

/**
 * Rovo Action & MCP Tool 3: query-issue-context-graph
 * Unified cross-product context payload (Jira links + Confluence runbooks + Teamwork Graph + incidents)
 * optimized for coding agents (Claude Code, Cursor, Rovo Dev) prior to merge/deploy.
 */
export async function queryIssueContextGraphAction(payload: any, context: any) {
  const issueKey = resolveIssueKey(payload, context);
  if (!issueKey) {
    return { error: 'Please specify a Jira issueKey (for example, PROJ-42).' };
  }

  const report = await orchestrator.evaluateIssue({
    issueKey,
    cloudId: resolveCloudId(payload, context),
    source: 'mcp',
    recordSnapshot: false,
  });

  return {
    issueKey: report.issueKey,
    summary: report.issueSummary,
    verdict: report.effectiveVerdict,
    score: report.score,
    blockers: report.openBlockers,
    confluenceDocs: report.confluenceDocs,
    teamworkGraph: report.teamworkGraph,
    recentIncidents: report.recentIncidents,
    recommendedActions: report.recommendedActions,
  };
}

/**
 * Rovo Action & MCP Tool 4: get-shipgate-policy
 * Reads active release gate thresholds, mandatory rules, and recent score history.
 */
export async function getShipGatePolicyAction(payload: any, context: any) {
  const issueKey = resolveIssueKey(payload, context);
  const projectKey = resolveProjectKey(payload, context) || (issueKey ? extractProjectKey(issueKey) : '');

  if (!projectKey) {
    return { error: 'Please provide either a projectKey or an issueKey.' };
  }

  const [policy, auditLog, history] = await Promise.all([
    storage.getPolicy(projectKey),
    storage.getAuditLog(projectKey),
    issueKey ? storage.getHistory(issueKey) : Promise.resolve([]),
  ]);

  return {
    projectKey,
    policy,
    issueHistory: history,
    recentAuditEvents: auditLog.slice(0, 10),
  };
}

/**
 * Rovo Action & MCP Tool 5: post-shipgate-report
 * Evaluates an issue and posts a formatted ShipGate ADF Readiness Report comment (and optional waiver).
 */
export async function postShipGateReportAction(payload: any, context: any) {
  const issueKey = resolveIssueKey(payload, context);
  if (!issueKey) {
    return { error: 'Please specify a Jira issueKey.' };
  }

  const cloudId = resolveCloudId(payload, context);
  const waiverReason =
    typeof payload?.waiverReason === 'string' && payload.waiverReason.trim().length >= 6
      ? payload.waiverReason.trim()
      : undefined;

  if (waiverReason) {
    await orchestrator.recordWaiver({
      issueKey,
      reason: waiverReason,
      expiresInHours: 72,
      cloudId,
    });
  }

  const { commentId, report } = await orchestrator.postGateSummaryComment({
    issueKey,
    cloudId,
  });

  return {
    issueKey: report.issueKey,
    commentId,
    score: report.score,
    verdict: report.effectiveVerdict,
    waiverApplied: Boolean(waiverReason),
    message: `Posted ShipGate report (${report.effectiveVerdict} · ${report.score}/100) to ${report.issueKey}.`,
  };
}

/**
 * Rovo Action & MCP Tool 6: simulate-ship-remediation
 * Deterministic counterfactual What-If simulator showing exact score uplift,
 * verdict transitions, and the shortest cumulative path to SHIP without mutating Jira.
 */
export async function simulateShipRemediationAction(payload: any, context: any) {
  const issueKey = resolveIssueKey(payload, context);
  if (!issueKey) {
    return { error: 'Please specify a Jira issueKey (for example, PROJ-42).' };
  }

  const simulation = await orchestrator.simulateRemediation({
    issueKey,
    cloudId: resolveCloudId(payload, context),
    assumptions: {
      resolveBlockers: Boolean(payload?.resolveBlockers),
      resolveSubtasks: Boolean(payload?.resolveSubtasks),
      addConfluenceBrief: Boolean(payload?.addConfluenceBrief),
      completeSpec: Boolean(payload?.completeSpec),
      resolveIncidents: Boolean(payload?.resolveIncidents),
      satisfyPolicy: Boolean(payload?.satisfyPolicy),
      rebalanceWorkload: Boolean(payload?.rebalanceWorkload),
      applyWaiver: Boolean(payload?.applyWaiver),
    },
  });

  return simulation;
}

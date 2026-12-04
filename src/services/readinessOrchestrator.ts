import type {
  CheckId,
  CounterfactualAssumptions,
  CounterfactualSimulationResult,
  GateVerdict,
  PillarHealthSummary,
  ProjectReleaseSummary,
  ReleaseWaiver,
  ScoreSnapshot,
  ShipGateReport,
  TeamPolicy,
} from '../types/shipgate';
import { buildGateCommentAdf } from '../engine/adf';
import { evaluateReleaseReadiness } from '../engine/evaluator';
import { simulateCounterfactualReadiness } from '../engine/simulator';
import type { JiraServicePort } from './jiraClient';
import type { ConfluenceServicePort } from './confluenceClient';
import type { TeamworkGraphPort } from './teamworkGraphClient';
import type { AuditLogEntry, StorageServicePort } from './storageService';

export interface OrchestratorDeps {
  jira: JiraServicePort;
  confluence: ConfluenceServicePort;
  teamworkGraph: TeamworkGraphPort;
  storage: StorageServicePort;
}

export function extractProjectKey(issueKey: string): string {
  const idx = issueKey.indexOf('-');
  return idx > 0 ? issueKey.slice(0, idx).toUpperCase() : issueKey.toUpperCase();
}

export class ReadinessOrchestrator {
  constructor(private readonly deps: OrchestratorDeps) {}

  async evaluateIssue(params: {
    issueKey: string;
    cloudId?: string;
    source: ScoreSnapshot['source'];
    useAppAuth?: boolean;
    recordSnapshot?: boolean;
  }): Promise<ShipGateReport> {
    const projectKey = extractProjectKey(params.issueKey);
    const [rawIssue, policy, waiver, existingHistory] = await Promise.all([
      this.deps.jira.fetchIssueInput(params.issueKey, { useAppAuth: params.useAppAuth }),
      this.deps.storage.getPolicy(projectKey),
      this.deps.storage.getWaiver(params.issueKey),
      this.deps.storage.getHistory(params.issueKey),
    ]);

    const [enrichedDocs, twgSignal] = await Promise.all([
      this.deps.confluence.enrichConfluenceDocs(rawIssue.remoteDocs, params.useAppAuth),
      this.deps.teamworkGraph.fetchIssueContext({
        cloudId: params.cloudId,
        issueId: rawIssue.id,
        assigneeAccountId: rawIssue.assigneeAccountId,
        useAppAuth: params.useAppAuth,
      }),
    ]);

    const issue = { ...rawIssue, remoteDocs: enrichedDocs };
    const report = evaluateReleaseReadiness({
      issue,
      teamworkGraph: twgSignal,
      policy,
      waiver,
      history: existingHistory,
    });

    if (params.recordSnapshot !== false) {
      const updatedHistory = await this.deps.storage.appendHistory(params.issueKey, {
        timestamp: report.evaluatedAt,
        score: report.score,
        verdict: report.effectiveVerdict,
        source: params.source,
      });
      report.history = updatedHistory;

      await this.deps.storage.appendAuditLog({
        id: `${Date.now()}-${params.issueKey}`,
        timestamp: report.evaluatedAt,
        projectKey,
        issueKey: params.issueKey,
        action: 'evaluate',
        summary: `Evaluated via ${params.source}: ${report.effectiveVerdict} (${report.score}/100)`,
        actor: params.source,
      });
    }

    return report;
  }

  async simulateRemediation(params: {
    issueKey: string;
    cloudId?: string;
    assumptions?: CounterfactualAssumptions;
    useAppAuth?: boolean;
  }): Promise<CounterfactualSimulationResult> {
    const projectKey = extractProjectKey(params.issueKey);
    const [rawIssue, policy, waiver, existingHistory] = await Promise.all([
      this.deps.jira.fetchIssueInput(params.issueKey, { useAppAuth: params.useAppAuth }),
      this.deps.storage.getPolicy(projectKey),
      this.deps.storage.getWaiver(params.issueKey),
      this.deps.storage.getHistory(params.issueKey),
    ]);

    const [enrichedDocs, twgSignal] = await Promise.all([
      this.deps.confluence.enrichConfluenceDocs(rawIssue.remoteDocs, params.useAppAuth),
      this.deps.teamworkGraph.fetchIssueContext({
        cloudId: params.cloudId,
        issueId: rawIssue.id,
        assigneeAccountId: rawIssue.assigneeAccountId,
        useAppAuth: params.useAppAuth,
      }),
    ]);

    const issue = { ...rawIssue, remoteDocs: enrichedDocs };
    return simulateCounterfactualReadiness(
      {
        issue,
        teamworkGraph: twgSignal,
        policy,
        waiver,
        history: existingHistory,
      },
      params.assumptions ?? {}
    );
  }

  async scanProjectRelease(params: {
    projectKey: string;
    cloudId?: string;
    fixVersion?: string;
    maxResults?: number;
  }): Promise<ProjectReleaseSummary> {
    const projectKey = params.projectKey.toUpperCase();
    const [issueKeys, policy] = await Promise.all([
      this.deps.jira.searchProjectIssueKeys(projectKey, {
        fixVersion: params.fixVersion,
        maxResults: params.maxResults ?? 15,
      }),
      this.deps.storage.getPolicy(projectKey),
    ]);

    const reports: ShipGateReport[] = [];
    // Bounded concurrency of 4 to stay well within Forge rate/latency limits
    const batchSize = 4;
    for (let i = 0; i < issueKeys.length; i += batchSize) {
      const chunk = issueKeys.slice(i, i + batchSize);
      const batch = await Promise.all(
        chunk.map((key) =>
          this.evaluateIssue({
            issueKey: key,
            cloudId: params.cloudId,
            source: 'tower',
            recordSnapshot: false,
          }).catch(() => null)
        )
      );
      for (const r of batch) {
        if (r) reports.push(r);
      }
    }

    const shipCount = reports.filter((r) => r.effectiveVerdict === 'SHIP').length;
    const cautionCount = reports.filter((r) => r.effectiveVerdict === 'CAUTION').length;
    const holdCount = reports.filter((r) => r.effectiveVerdict === 'HOLD').length;
    const averageScore =
      reports.length > 0
        ? Math.round(reports.reduce((acc, r) => acc + r.score, 0) / reports.length)
        : 100;

    let releaseVerdict: GateVerdict = 'SHIP';
    if (holdCount > 0) releaseVerdict = 'HOLD';
    else if (cautionCount > 0) releaseVerdict = 'CAUTION';

    // Sort highest risk first so release managers see blockers immediately
    const sorted = [...reports].sort((a, b) => a.score - b.score);

    const pillarOrder: CheckId[] = [
      'blockers',
      'spec_completeness',
      'confluence_runbook',
      'teamwork_graph',
      'incident_risk',
      'team_policy',
    ];
    const pillarHealth: PillarHealthSummary[] =
      reports.length === 0
        ? []
        : pillarOrder.map((pillarId) => {
            const matching = reports
              .map((r) => r.checks.find((c) => c.id === pillarId))
              .filter((c): c is NonNullable<typeof c> => Boolean(c));
            const title = matching[0]?.title ?? pillarId;
            const maxScore = matching[0]?.maxScore ?? 10;
            const avg =
              matching.length > 0
                ? matching.reduce((acc, c) => acc + c.score, 0) / matching.length
                : maxScore;
            const healthPct = maxScore > 0 ? Math.round((avg / maxScore) * 100) : 100;
            return {
              id: pillarId,
              title,
              averageScore: Math.round(avg * 10) / 10,
              maxScore,
              healthPct,
              failingCount: matching.filter((c) => c.status === 'FAIL').length,
              warningCount: matching.filter((c) => c.status === 'WARN').length,
            };
          });

    return {
      projectKey,
      evaluatedAt: new Date().toISOString(),
      totalIssues: reports.length,
      shipCount,
      cautionCount,
      holdCount,
      averageScore,
      releaseVerdict,
      pillarHealth,
      items: sorted.map((r) => {
        const worstCheck =
          r.checks.find((c) => c.status === 'FAIL') ??
          r.checks.find((c) => c.status === 'WARN');
        return {
          issueKey: r.issueKey,
          summary: r.issueSummary,
          status: r.issueStatus,
          priority: r.issuePriority,
          issueType: r.issueType,
          assigneeName: r.assigneeName,
          fixVersions: r.fixVersions,
          score: r.score,
          effectiveVerdict: r.effectiveVerdict,
          openBlockersCount: r.openBlockers.length,
          hasConfluenceDoc: r.confluenceDocs.length > 0,
          hasWaiver: Boolean(r.waiver),
          topRisk: worstCheck ? worstCheck.summary : 'All context gates passed.',
        };
      }),
      policy,
    };
  }

  async generateAndLinkConfluenceBrief(params: {
    issueKey: string;
    cloudId?: string;
    preferredSpaceKey?: string;
  }): Promise<{ pageId: string; title: string; webUrl: string; report: ShipGateReport }> {
    const report = await this.evaluateIssue({
      issueKey: params.issueKey,
      cloudId: params.cloudId,
      source: 'panel',
      recordSnapshot: false,
    });

    const created = await this.deps.confluence.createReleaseBriefPage(
      report,
      params.preferredSpaceKey
    );

    await this.deps.jira.addRemoteLink(params.issueKey, created.title, created.webUrl);

    const user = await this.deps.jira.getCurrentUser();
    await this.deps.storage.appendAuditLog({
      id: `${Date.now()}-brief`,
      timestamp: new Date().toISOString(),
      projectKey: extractProjectKey(params.issueKey),
      issueKey: params.issueKey,
      action: 'brief_created',
      summary: `Created & linked Confluence Release Brief "${created.title}"`,
      actor: user.displayName,
    });

    const refreshed = await this.evaluateIssue({
      issueKey: params.issueKey,
      cloudId: params.cloudId,
      source: 'panel',
      recordSnapshot: true,
    });

    return { ...created, report: refreshed };
  }

  async postGateSummaryComment(params: {
    issueKey: string;
    cloudId?: string;
    useAppAuth?: boolean;
  }): Promise<{ commentId: string; report: ShipGateReport }> {
    const report = await this.evaluateIssue({
      issueKey: params.issueKey,
      cloudId: params.cloudId,
      source: 'panel',
      useAppAuth: params.useAppAuth,
      recordSnapshot: true,
    });

    const adf = buildGateCommentAdf(report);
    const { id } = await this.deps.jira.postIssueComment(
      params.issueKey,
      adf,
      params.useAppAuth
    );

    const user = params.useAppAuth
      ? { displayName: 'ShipGate Automation' }
      : await this.deps.jira.getCurrentUser();

    await this.deps.storage.appendAuditLog({
      id: `${Date.now()}-comment`,
      timestamp: new Date().toISOString(),
      projectKey: extractProjectKey(params.issueKey),
      issueKey: params.issueKey,
      action: 'comment_posted',
      summary: `Posted readiness gate summary (${report.effectiveVerdict} ${report.score}/100) to ${params.issueKey}`,
      actor: user.displayName,
    });

    return { commentId: id, report };
  }

  async recordWaiver(params: {
    issueKey: string;
    reason: string;
    expiresInHours?: number;
    cloudId?: string;
  }): Promise<{ waiver: ReleaseWaiver; report: ShipGateReport }> {
    const trimmed = params.reason.trim();
    if (trimmed.length < 6) {
      throw new Error('Please provide a waiver justification of at least 6 characters.');
    }

    const user = await this.deps.jira.getCurrentUser();
    const now = new Date();
    const expiresAt =
      params.expiresInHours && params.expiresInHours > 0
        ? new Date(now.getTime() + params.expiresInHours * 3_600_000).toISOString()
        : undefined;

    const waiver: ReleaseWaiver = {
      id: `waiver-${Date.now()}`,
      issueKey: params.issueKey,
      approvedByAccountId: user.accountId,
      approvedByName: user.displayName,
      reason: trimmed,
      createdAt: now.toISOString(),
      expiresAt,
    };

    await this.deps.storage.saveWaiver(waiver);
    await this.deps.storage.appendAuditLog({
      id: `${Date.now()}-waiver`,
      timestamp: now.toISOString(),
      projectKey: extractProjectKey(params.issueKey),
      issueKey: params.issueKey,
      action: 'waiver',
      summary: `Recorded release waiver for ${params.issueKey}: "${trimmed}"`,
      actor: user.displayName,
    });

    const report = await this.evaluateIssue({
      issueKey: params.issueKey,
      cloudId: params.cloudId,
      source: 'panel',
      recordSnapshot: true,
    });

    return { waiver, report };
  }

  async clearWaiver(issueKey: string, cloudId?: string): Promise<ShipGateReport> {
    await this.deps.storage.clearWaiver(issueKey);
    return this.evaluateIssue({
      issueKey,
      cloudId,
      source: 'panel',
      recordSnapshot: true,
    });
  }

  async updatePolicy(projectKey: string, partial: Partial<TeamPolicy>): Promise<TeamPolicy> {
    const saved = await this.deps.storage.savePolicy(projectKey, partial);
    const user = await this.deps.jira.getCurrentUser();
    await this.deps.storage.appendAuditLog({
      id: `${Date.now()}-policy`,
      timestamp: new Date().toISOString(),
      projectKey: projectKey.toUpperCase(),
      issueKey: projectKey.toUpperCase(),
      action: 'policy_updated',
      summary: `Updated policy (minShip=${saved.minShipScore}, blockOnBlocker=${saved.blockOnOpenBlocker}, reqRunbook=${saved.requireConfluenceRunbook})`,
      actor: user.displayName,
    });
    return saved;
  }

  async getAuditLog(projectKey: string): Promise<AuditLogEntry[]> {
    return this.deps.storage.getAuditLog(projectKey.toUpperCase());
  }

  async seedDemo(projectKey: string) {
    const result = await this.deps.jira.seedDemoScenario(projectKey);
    const user = await this.deps.jira.getCurrentUser();
    await this.deps.storage.appendAuditLog({
      id: `${Date.now()}-seed`,
      timestamp: new Date().toISOString(),
      projectKey: projectKey.toUpperCase(),
      issueKey: result.featureKey,
      action: 'demo_seeded',
      summary: `Seeded demo release scenario (${result.featureKey} blocked by ${result.blockerKey})`,
      actor: user.displayName,
    });
    return result;
  }
}

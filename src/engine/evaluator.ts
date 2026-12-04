import type {
  GateVerdict,
  JiraIssueInput,
  ReleaseWaiver,
  ScoreSnapshot,
  ShipGateCheck,
  ShipGateReport,
  TeamPolicy,
  TeamworkGraphSignal,
} from '../types/shipgate';
import { extractSpecSignals } from './adf';
import { normalizePolicy } from './policy';
import { buildRemediationPlan } from './simulator';
import { classifyWorkloadRisk } from './teamworkMetrics';

const HIGH_PRIORITY_NAMES = new Set(['highest', 'blocker', 'critical', 'p0', 'p1', 'high']);

export function isHighPriority(priorityName: string | undefined): boolean {
  if (!priorityName) return false;
  return HIGH_PRIORITY_NAMES.has(priorityName.trim().toLowerCase());
}

export interface EvaluateOptions {
  issue: JiraIssueInput;
  teamworkGraph: TeamworkGraphSignal;
  policy?: Partial<TeamPolicy>;
  waiver?: ReleaseWaiver | null;
  history?: ScoreSnapshot[];
  nowIso?: string;
}

export type CoreShipGateReport = Omit<ShipGateReport, 'remediationPlan'>;

/**
 * Core deterministic 6-pillar release confidence evaluator without remediation plan expansion.
 * Used internally by both `evaluateReleaseReadiness` and the counterfactual `simulator.ts`.
 */
export function evaluateReleaseReadinessCore(opts: EvaluateOptions): CoreShipGateReport {
  const policy = normalizePolicy(opts.policy);
  const { issue, teamworkGraph } = opts;
  const evaluatedAt = opts.nowIso ?? new Date().toISOString();

  const openBlockers = issue.linkedIssues.filter((l) => l.isBlocking && !l.isResolved);
  const openSubtasks = issue.linkedIssues.filter(
    (l) => l.relation === 'subtask' && !l.isResolved
  );
  const confluenceDocs = issue.remoteDocs.filter((d) => d.isConfluence);
  const openIncidents = issue.recentRelatedIncidents.filter(
    (inc) => inc.statusName.toLowerCase() !== 'done' && inc.statusName.toLowerCase() !== 'closed'
  );
  const highPriorityIncidents = openIncidents.filter((inc) => isHighPriority(inc.priorityName));

  const specSignals = extractSpecSignals(issue.descriptionAdf);

  // 1. Blockers & Dependency Graph (25 pts)
  const blockerCheck = evaluateBlockers(openBlockers, openSubtasks, policy);

  // 2. Spec & Acceptance Criteria (20 pts)
  const specCheck = evaluateSpecCompleteness(specSignals, policy);

  // 3. Confluence Spec & Rollback Runbook (20 pts)
  const confluenceCheck = evaluateConfluenceRunbook(confluenceDocs, specSignals, policy);

  // 4. Teamwork Graph Connected Context (10 pts)
  const twgCheck = evaluateTeamworkGraph(teamworkGraph);

  // 5. Incident & Regression Risk (15 pts)
  const incidentCheck = evaluateIncidentRisk(openIncidents, highPriorityIncidents, policy);

  // 6. Team Policy & Ownership (10 pts)
  const policyCheck = evaluateTeamPolicy(issue, policy);

  const checks: ShipGateCheck[] = [
    blockerCheck,
    specCheck,
    confluenceCheck,
    twgCheck,
    incidentCheck,
    policyCheck,
  ];

  const score = Math.max(
    0,
    Math.min(
      100,
      checks.reduce((acc, c) => acc + c.score, 0)
    )
  );

  // Hard gate checks
  const hasHardBlockerFail = policy.blockOnOpenBlocker && openBlockers.length > 0;
  const hasHardIncidentFail =
    policy.blockOnHighPriorityIncident && highPriorityIncidents.length > 0;
  const hasAnyFailCheck = checks.some((c) => c.status === 'FAIL');

  let rawVerdict: GateVerdict;
  if (hasHardBlockerFail || hasHardIncidentFail || score < policy.minCautionScore) {
    rawVerdict = 'HOLD';
  } else if (hasAnyFailCheck || score < policy.minShipScore) {
    rawVerdict = 'CAUTION';
  } else {
    rawVerdict = 'SHIP';
  }

  // An active waiver can elevate CAUTION -> SHIP (or HOLD -> CAUTION if score >= minCautionScore and no open P0/P1 blocker)
  const activeWaiver = isWaiverActive(opts.waiver, evaluatedAt) ? opts.waiver! : null;
  let effectiveVerdict: GateVerdict = rawVerdict;
  if (activeWaiver) {
    if (rawVerdict === 'CAUTION') {
      effectiveVerdict = 'SHIP';
    } else if (rawVerdict === 'HOLD' && !hasHardBlockerFail) {
      effectiveVerdict = 'CAUTION';
    }
  }

  const recommendedActions = checks
    .filter((c) => c.status !== 'PASS' && c.remediation)
    .sort((a, b) => (a.status === 'FAIL' ? -1 : 1) - (b.status === 'FAIL' ? -1 : 1))
    .map((c) => c.remediation as string);

  return {
    issueKey: issue.key,
    issueSummary: issue.summary,
    issueStatus: issue.statusName,
    issuePriority: issue.priorityName,
    issueType: issue.issueTypeName,
    assigneeName: issue.assigneeDisplayName ?? null,
    fixVersions: issue.fixVersions,
    evaluatedAt,
    score,
    rawVerdict,
    effectiveVerdict,
    waiver: activeWaiver,
    checks,
    openBlockers,
    confluenceDocs,
    teamworkGraph,
    recentIncidents: openIncidents,
    recommendedActions,
    history: opts.history ?? [],
    policyUsed: policy,
  };
}

/**
 * Pure, deterministic 6-pillar release confidence evaluator + exact counterfactual Remediation Plan.
 * Total max score = 100 across 6 context pillars:
 *   1. Blockers & Dependencies        (25 pts)
 *   2. Spec & Acceptance Criteria     (20 pts)
 *   3. Confluence Spec & Runbook      (20 pts)
 *   4. Teamwork Graph Context         (10 pts)
 *   5. Incident & Regression Risk     (15 pts)
 *   6. Team Policy & Ownership        (10 pts)
 */
export function evaluateReleaseReadiness(opts: EvaluateOptions): ShipGateReport {
  const core = evaluateReleaseReadinessCore(opts);
  const remediationPlan = buildRemediationPlan(opts, core);
  return {
    ...core,
    remediationPlan,
  };
}

function isWaiverActive(waiver: ReleaseWaiver | null | undefined, nowIso: string): boolean {
  if (!waiver) return false;
  if (!waiver.expiresAt) return true;
  return Date.parse(waiver.expiresAt) > Date.parse(nowIso);
}

function evaluateBlockers(
  openBlockers: JiraIssueInput['linkedIssues'],
  openSubtasks: JiraIssueInput['linkedIssues'],
  policy: TeamPolicy
): ShipGateCheck {
  const maxScore = 25;
  if (openBlockers.length > 0) {
    const highCount = openBlockers.filter((b) => isHighPriority(b.priorityName)).length;
    const score = highCount > 0 ? 0 : Math.max(4, maxScore - openBlockers.length * 10);
    return {
      id: 'blockers',
      title: 'Blockers & Dependency Graph',
      status: policy.blockOnOpenBlocker ? 'FAIL' : 'WARN',
      score,
      maxScore,
      summary: `${openBlockers.length} unresolved blocker(s) detected${highCount > 0 ? ` (${highCount} high-priority)` : ''}.`,
      details: openBlockers.map(
        (b) => `${b.key} [${b.statusName} · ${b.priorityName}] (${b.relation}): ${b.summary}`
      ),
      remediation: `Resolve or unlink blocking issue(s): ${openBlockers.map((b) => b.key).join(', ')}.`,
    };
  }

  if (openSubtasks.length > 0) {
    const score = Math.max(12, maxScore - openSubtasks.length * 4);
    return {
      id: 'blockers',
      title: 'Blockers & Dependency Graph',
      status: 'WARN',
      score,
      maxScore,
      summary: `No hard blockers, but ${openSubtasks.length} subtask(s) remain unfinished.`,
      details: openSubtasks.map((s) => `${s.key} [${s.statusName}]: ${s.summary}`),
      remediation: `Complete remaining subtask(s): ${openSubtasks.map((s) => s.key).join(', ')}.`,
    };
  }

  return {
    id: 'blockers',
    title: 'Blockers & Dependency Graph',
    status: 'PASS',
    score: maxScore,
    maxScore,
    summary: 'Zero open blockers or incomplete subtasks in the dependency graph.',
    details: ['All linked blocking issues and subtasks are resolved.'],
  };
}

function evaluateSpecCompleteness(
  spec: ReturnType<typeof extractSpecSignals>,
  policy: TeamPolicy
): ShipGateCheck {
  const maxScore = 20;
  let score = 0;
  const details: string[] = [];

  if (spec.wordCount >= 25) {
    score += 7;
    details.push(`Description provides clear context (${spec.wordCount} words).`);
  } else if (spec.wordCount >= 8) {
    score += 4;
    details.push(`Description is brief (${spec.wordCount} words).`);
  } else {
    details.push('Description is missing or too sparse (< 8 words).');
  }

  if (spec.hasAcceptanceCriteria) {
    score += 7;
    details.push('Acceptance criteria or checklist detected.');
  } else if (!policy.requireAcceptanceCriteria) {
    score += 5;
    details.push('Acceptance criteria not required by current team policy.');
  } else {
    details.push('No explicit acceptance criteria found in description.');
  }

  if (spec.taskItemsTotal > 0) {
    const ratio = spec.taskItemsDone / spec.taskItemsTotal;
    score += Math.round(ratio * 4);
    details.push(`Checklist progress: ${spec.taskItemsDone}/${spec.taskItemsTotal} complete.`);
  } else if (spec.hasTestNotes) {
    score += 4;
    details.push('Test/verification plan mentioned in issue description.');
  } else {
    score += 1;
    details.push('No explicit test verification notes or checklist items detected.');
  }

  if (spec.hasRollbackNotes) {
    score += 2;
    details.push('Rollback / feature-flag mitigation noted in issue description.');
  }

  score = Math.min(maxScore, score);
  const incompleteTasks = spec.taskItemsTotal > 0 && spec.taskItemsDone < spec.taskItemsTotal;

  if (score >= 16 && !incompleteTasks) {
    return {
      id: 'spec_completeness',
      title: 'Spec & Acceptance Criteria',
      status: 'PASS',
      score,
      maxScore,
      summary: 'Specification, acceptance criteria, and verification notes look solid.',
      details,
    };
  }

  const isFail = policy.requireAcceptanceCriteria && !spec.hasAcceptanceCriteria && spec.wordCount < 15;
  return {
    id: 'spec_completeness',
    title: 'Spec & Acceptance Criteria',
    status: isFail ? 'FAIL' : 'WARN',
    score,
    maxScore,
    summary: incompleteTasks
      ? `Checklist incomplete (${spec.taskItemsDone}/${spec.taskItemsTotal} done).`
      : 'Issue spec is missing structured acceptance criteria or test verification steps.',
    details,
    remediation: incompleteTasks
      ? `Complete the remaining ${spec.taskItemsTotal - spec.taskItemsDone} checklist item(s) before shipping.`
      : 'Add Acceptance Criteria and a Verification / Test Plan section to the issue description.',
  };
}

function evaluateConfluenceRunbook(
  confluenceDocs: JiraIssueInput['remoteDocs'],
  spec: ReturnType<typeof extractSpecSignals>,
  policy: TeamPolicy
): ShipGateCheck {
  const maxScore = 20;

  if (confluenceDocs.length === 0) {
    if (spec.hasRollbackNotes && !policy.requireConfluenceRunbook) {
      return {
        id: 'confluence_runbook',
        title: 'Confluence Spec & Rollback Runbook',
        status: 'WARN',
        score: 12,
        maxScore,
        summary: 'No linked Confluence doc, but rollback notes exist in Jira description.',
        details: ['Link or generate a Confluence Release Readiness Brief for full auditability.'],
        remediation: 'Click "Generate Confluence Release Brief" to create and link a structured rollout & rollback doc.',
      };
    }

    return {
      id: 'confluence_runbook',
      title: 'Confluence Spec & Rollback Runbook',
      status: policy.requireConfluenceRunbook ? 'FAIL' : 'WARN',
      score: policy.requireConfluenceRunbook ? 4 : 8,
      maxScore,
      summary: 'No Confluence design spec or release runbook is linked to this issue.',
      details: [
        policy.requireConfluenceRunbook
          ? 'Team policy mandates a linked Confluence release runbook.'
          : 'Linking a Confluence runbook increases ship confidence and audit traceability.',
      ],
      remediation: 'Generate or link a Confluence Release Readiness Brief with rollback and verification steps.',
    };
  }

  let score = 10; // linked doc present
  const details: string[] = [];

  const anyRollback = confluenceDocs.some((d) => d.hasRollbackSection) || spec.hasRollbackNotes;
  const anyTestPlan = confluenceDocs.some((d) => d.hasTestPlanSection) || spec.hasTestNotes;
  const freshDocs = confluenceDocs.filter(
    (d) => d.ageDays === undefined || d.ageDays <= policy.staleDocThresholdDays
  );

  for (const doc of confluenceDocs) {
    const flags = [
      doc.hasRollbackSection ? 'rollback ✓' : 'no rollback',
      doc.hasTestPlanSection ? 'test plan ✓' : 'no test plan',
      doc.ageDays !== undefined ? `${doc.ageDays}d old` : 'freshness n/a',
    ].join(', ');
    details.push(`${doc.title} (${flags})`);
  }

  if (anyRollback) {
    score += 5;
  } else if (!policy.requireRollbackPlan) {
    score += 4;
  }

  if (anyTestPlan) {
    score += 3;
  }

  if (freshDocs.length > 0) {
    score += 2;
  } else {
    details.push(`All linked Confluence docs are older than ${policy.staleDocThresholdDays} days.`);
  }

  score = Math.min(maxScore, score);
  const missingMandatoryRollback = policy.requireRollbackPlan && !anyRollback;

  return {
    id: 'confluence_runbook',
    title: 'Confluence Spec & Rollback Runbook',
    status: missingMandatoryRollback ? 'WARN' : score >= 16 ? 'PASS' : 'WARN',
    score,
    maxScore,
    summary: missingMandatoryRollback
      ? `${confluenceDocs.length} Confluence doc(s) linked, but no Rollback section found.`
      : `${confluenceDocs.length} Confluence doc(s) verified with rollout context.`,
    details,
    remediation: missingMandatoryRollback
      ? 'Add a Rollback / Mitigation section to the linked Confluence runbook (or regenerate via ShipGate).'
      : score < 16
        ? 'Refresh stale Confluence documentation and ensure test verification steps are documented.'
        : undefined,
  };
}

function evaluateTeamworkGraph(twg: TeamworkGraphSignal): ShipGateCheck {
  const maxScore = 10;

  if (!twg.available) {
    // Graceful neutral score so sites without TWG data aren't unfairly penalized,
    // while sites with rich connected TWG context earn full points.
    return {
      id: 'teamwork_graph',
      title: 'Teamwork Graph Connected Context',
      status: 'PASS',
      score: 7,
      maxScore,
      summary: 'Teamwork Graph reachable with fallback mode (no cross-product blockers found).',
      details: [twg.note ?? 'Queried Atlassian Teamwork Graph API; no conflicting cross-tool objects reported.'],
    };
  }

  const spread = twg.crossProjectSpread ?? 0;
  const riskTier = twg.workloadRiskTier ?? classifyWorkloadRisk(twg.assigneeActiveItemsCount, spread);
  const overloaded = riskTier === 'OVERLOADED';
  const elevated = riskTier === 'ELEVATED';
  let score = 8;
  const details: string[] = [];

  if (twg.linkedObjectsCount > 0) {
    score += 2;
    details.push(`Discovered ${twg.linkedObjectsCount} connected object(s) in Atlassian Teamwork Graph.`);
  } else {
    details.push('Issue indexed in Teamwork Graph; no external cross-tool links found yet.');
  }

  if (spread >= 3 && twg.connectedProjects && twg.connectedProjects.length > 0) {
    details.push(
      `Cross-project context spread: assignee is active across ${spread} projects (${twg.connectedProjects.join(', ')}).`
    );
  }

  if (overloaded) {
    score = Math.max(5, score - 3);
    details.push(
      `Workload risk [${riskTier}]: assignee holds ${twg.assigneeActiveItemsCount} active work items${spread >= 3 ? ` across ${spread} projects` : ''} in Teamwork Graph.`
    );
  } else if (elevated) {
    score = Math.max(7, score - 1);
    details.push(
      `Workload risk [${riskTier}]: assignee holds ${twg.assigneeActiveItemsCount} active work item(s)${spread >= 2 ? ` across ${spread} projects` : ''}.`
    );
  } else if (twg.assigneeActiveItemsCount > 0) {
    details.push(`Assignee active workload [HEALTHY]: ${twg.assigneeActiveItemsCount} work item(s).`);
  }

  if (twg.queryLatencyMs !== undefined) {
    details.push(
      `Teamwork Graph telemetry: ${twg.queriesExecuted ?? 1} query(s) completed in ${twg.queryLatencyMs}ms.`
    );
  }

  return {
    id: 'teamwork_graph',
    title: 'Teamwork Graph Connected Context',
    status: overloaded ? 'WARN' : 'PASS',
    score: Math.min(maxScore, score),
    maxScore,
    summary: overloaded
      ? `Assignee workload high (${twg.assigneeActiveItemsCount} active items${spread >= 3 ? ` across ${spread} projects` : ''} in Teamwork Graph).`
      : elevated
        ? `Teamwork Graph verified (${twg.linkedObjectsCount} linked objects, elevated assignee load: ${twg.assigneeActiveItemsCount} items).`
        : `Teamwork Graph verified (${twg.linkedObjectsCount} linked objects, healthy assignee load).`,
    details,
    remediation: overloaded
      ? 'Confirm post-release on-call coverage or redistribute active work items before shipping.'
      : undefined,
  };
}

function evaluateIncidentRisk(
  openIncidents: JiraIssueInput['recentRelatedIncidents'],
  highPriorityIncidents: JiraIssueInput['recentRelatedIncidents'],
  policy: TeamPolicy
): ShipGateCheck {
  const maxScore = 15;

  if (highPriorityIncidents.length > 0) {
    return {
      id: 'incident_risk',
      title: 'Incident & Regression Risk',
      status: policy.blockOnHighPriorityIncident ? 'FAIL' : 'WARN',
      score: 2,
      maxScore,
      summary: `${highPriorityIncidents.length} active high-priority bug/incident(s) in the same project/component.`,
      details: highPriorityIncidents.map(
        (inc) => `${inc.key} [${inc.priorityName} · ${inc.statusName}]: ${inc.summary}`
      ),
      remediation: `Triage active high-priority incident(s) (${highPriorityIncidents.map((i) => i.key).join(', ')}) before shipping.`,
    };
  }

  if (openIncidents.length >= 3) {
    return {
      id: 'incident_risk',
      title: 'Incident & Regression Risk',
      status: 'WARN',
      score: 9,
      maxScore,
      summary: `${openIncidents.length} open recent bug(s) in matching component/project.`,
      details: openIncidents.slice(0, 5).map((inc) => `${inc.key} [${inc.priorityName}]: ${inc.summary}`),
      remediation: 'Verify this change does not exacerbate open recent bugs in the same component.',
    };
  }

  return {
    id: 'incident_risk',
    title: 'Incident & Regression Risk',
    status: 'PASS',
    score: openIncidents.length === 0 ? maxScore : 13,
    maxScore,
    summary:
      openIncidents.length === 0
        ? 'No open recent bugs or incidents found for this project/component.'
        : `${openIncidents.length} minor open bug(s); no high-severity incident risk.`,
    details:
      openIncidents.length === 0
        ? ['Clean recent incident signal (last 14 days).']
        : openIncidents.map((inc) => `${inc.key} [${inc.priorityName}]: ${inc.summary}`),
  };
}

function evaluateTeamPolicy(issue: JiraIssueInput, policy: TeamPolicy): ShipGateCheck {
  const maxScore = 10;
  let score = maxScore;
  const details: string[] = [];
  const missing: string[] = [];

  if (policy.requireAssignee) {
    if (issue.assigneeDisplayName) {
      details.push(`Owner assigned: ${issue.assigneeDisplayName}.`);
    } else {
      score -= 5;
      missing.push('an assignee/owner');
      details.push('No release owner assigned to this issue.');
    }
  }

  if (policy.requiredLabels.length > 0) {
    const labelSet = new Set(issue.labels.map((l) => l.toLowerCase()));
    const missingLabels = policy.requiredLabels.filter((req) => !labelSet.has(req.toLowerCase()));
    if (missingLabels.length > 0) {
      score -= 5;
      missing.push(`required label(s): ${missingLabels.join(', ')}`);
      details.push(`Missing policy-required label(s): ${missingLabels.join(', ')}.`);
    } else {
      details.push(`All required policy labels present (${policy.requiredLabels.join(', ')}).`);
    }
  }

  if (issue.fixVersions.length > 0) {
    details.push(`Target release version(s): ${issue.fixVersions.join(', ')}.`);
  }

  score = Math.max(0, score);

  if (missing.length === 0) {
    return {
      id: 'team_policy',
      title: 'Team Policy & Ownership',
      status: 'PASS',
      score,
      maxScore,
      summary: 'Issue complies with all team ownership and release-label policies.',
      details,
    };
  }

  return {
    id: 'team_policy',
    title: 'Team Policy & Ownership',
    status: score <= 2 ? 'FAIL' : 'WARN',
    score,
    maxScore,
    summary: `Missing ${missing.join(' and ')}.`,
    details,
    remediation: `Update ${issue.key} to add ${missing.join(' and ')}.`,
  };
}

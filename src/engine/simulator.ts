import type {
  CounterfactualAssumptions,
  CounterfactualSimulationResult,
  CumulativeRemediationStep,
  JiraIssueInput,
  ReleaseWaiver,
  RemediationEffort,
  RemediationPlan,
  RemediationStep,
  ShipGateReport,
  TeamworkGraphSignal,
} from '../types/shipgate';
import {
  evaluateReleaseReadinessCore,
  type CoreShipGateReport,
  type EvaluateOptions,
} from './evaluator';

interface CandidateMutation {
  id: string;
  pillarId: RemediationStep['pillarId'];
  title: string;
  description: string;
  effort: RemediationEffort;
  autoFixableAction?: RemediationStep['autoFixableAction'];
  apply: (state: MutableEvalState) => void;
}

interface MutableEvalState {
  issue: JiraIssueInput;
  teamworkGraph: TeamworkGraphSignal;
  waiver: ReleaseWaiver | null | undefined;
}

function cloneState(opts: EvaluateOptions): MutableEvalState {
  return {
    issue: structuredClone(opts.issue),
    teamworkGraph: structuredClone(opts.teamworkGraph),
    waiver: opts.waiver ? structuredClone(opts.waiver) : opts.waiver,
  };
}

function applyResolveBlockers(state: MutableEvalState): void {
  state.issue.linkedIssues = state.issue.linkedIssues.map((l) =>
    l.isBlocking && !l.isResolved
      ? { ...l, isResolved: true, statusName: 'Done', statusCategoryKey: 'done' }
      : l
  );
}

function applyResolveSubtasks(state: MutableEvalState): void {
  state.issue.linkedIssues = state.issue.linkedIssues.map((l) =>
    l.relation === 'subtask' && !l.isResolved
      ? { ...l, isResolved: true, statusName: 'Done', statusCategoryKey: 'done' }
      : l
  );
}

function applyAddConfluenceBrief(state: MutableEvalState): void {
  const existing = state.issue.remoteDocs.some(
    (d) => d.isConfluence && d.hasRollbackSection && d.hasTestPlanSection
  );
  if (!existing) {
    state.issue.remoteDocs = [
      ...state.issue.remoteDocs,
      {
        title: `Release Readiness Brief — ${state.issue.key}`,
        url: `https://confluence.atlassian.net/wiki/pages/simulated-${state.issue.key}`,
        isConfluence: true,
        pageId: 'simulated-brief',
        hasRollbackSection: true,
        hasTestPlanSection: true,
        ageDays: 0,
      },
    ];
  }
}

function applyCompleteSpec(state: MutableEvalState): void {
  state.issue.descriptionAdf =
    'Context: Complete production release specification with explicit operational scope and rollout guardrails. ' +
    'Acceptance Criteria: Given staging validation passes, When feature is deployed, Then all release checks succeed cleanly. ' +
    'Test Plan: Automated unit, integration, and canary verification tests verified. ' +
    'Rollback Plan: Feature flag kill switch and instant artifact rollback verified.';
}

function applyResolveIncidents(state: MutableEvalState): void {
  state.issue.recentRelatedIncidents = [];
}

function applySatisfyPolicy(state: MutableEvalState, requiredLabels: string[]): void {
  if (!state.issue.assigneeDisplayName) {
    state.issue.assigneeDisplayName = 'Assigned Release Owner';
    state.issue.assigneeAccountId = state.issue.assigneeAccountId ?? 'simulated-owner';
  }
  const existing = new Set(state.issue.labels.map((l) => l.toLowerCase()));
  for (const req of requiredLabels) {
    if (!existing.has(req.toLowerCase())) {
      state.issue.labels.push(req);
      existing.add(req.toLowerCase());
    }
  }
}

function applyRebalanceWorkload(state: MutableEvalState): void {
  state.teamworkGraph = {
    ...state.teamworkGraph,
    assigneeActiveItemsCount: Math.min(state.teamworkGraph.assigneeActiveItemsCount, 4),
    crossProjectSpread: Math.min(state.teamworkGraph.crossProjectSpread ?? 1, 2),
    workloadRiskTier: 'HEALTHY',
  };
}

function applySimulatedWaiver(state: MutableEvalState, nowIso: string): void {
  if (!state.waiver) {
    const nowMs = Date.parse(nowIso) || Date.now();
    state.waiver = {
      id: 'simulated-waiver',
      issueKey: state.issue.key,
      approvedByAccountId: 'release-lead',
      approvedByName: 'Release Lead (Simulated)',
      reason: 'Simulated 72h auditable release waiver with feature flag mitigation',
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + 72 * 3_600_000).toISOString(),
    };
  }
}

function buildCandidates(
  baseline: CoreShipGateReport,
  opts: EvaluateOptions
): CandidateMutation[] {
  const candidates: CandidateMutation[] = [];
  const policy = baseline.policyUsed;

  const blockerCheck = baseline.checks.find((c) => c.id === 'blockers');
  const openSubtasks = opts.issue.linkedIssues.filter(
    (l) => l.relation === 'subtask' && !l.isResolved
  );

  if (baseline.openBlockers.length > 0) {
    const keys = baseline.openBlockers.map((b) => b.key).join(', ');
    candidates.push({
      id: 'resolve_open_blockers',
      pillarId: 'blockers',
      title: `Resolve ${baseline.openBlockers.length} open blocker(s): ${keys}`,
      description: `Close or unlink blocking issue(s) (${keys}) to clear the hard HOLD gate and recover dependency points.`,
      effort: 'engineering',
      apply: applyResolveBlockers,
    });
  } else if (openSubtasks.length > 0 && blockerCheck && blockerCheck.score < blockerCheck.maxScore) {
    const keys = openSubtasks.map((s) => s.key).join(', ');
    candidates.push({
      id: 'complete_subtasks',
      pillarId: 'blockers',
      title: `Complete ${openSubtasks.length} remaining subtask(s): ${keys}`,
      description: `Finish open subtask(s) (${keys}) to reach full dependency graph confidence.`,
      effort: 'engineering',
      apply: applyResolveSubtasks,
    });
  }

  const confCheck = baseline.checks.find((c) => c.id === 'confluence_runbook');
  if (confCheck && confCheck.score < confCheck.maxScore) {
    candidates.push({
      id: 'generate_confluence_brief',
      pillarId: 'confluence_runbook',
      title: 'Generate & link Confluence Release Brief (with Rollback & Test Plan)',
      description: 'One-click ShipGate action creates a fresh Confluence Storage-Format runbook and links it back to Jira.',
      effort: 'instant',
      autoFixableAction: 'generate_confluence_brief',
      apply: applyAddConfluenceBrief,
    });
  }

  const incidentCheck = baseline.checks.find((c) => c.id === 'incident_risk');
  if (incidentCheck && incidentCheck.score < incidentCheck.maxScore && baseline.recentIncidents.length > 0) {
    const incKeys = baseline.recentIncidents.slice(0, 3).map((i) => i.key).join(', ');
    candidates.push({
      id: 'resolve_incidents',
      pillarId: 'incident_risk',
      title: `Triage & resolve active component incident(s): ${incKeys}`,
      description: 'Clear active bugs/incidents in the same component to eliminate regression risk and hard incident holds.',
      effort: 'engineering',
      apply: applyResolveIncidents,
    });
  }

  const specCheck = baseline.checks.find((c) => c.id === 'spec_completeness');
  if (specCheck && specCheck.score < specCheck.maxScore) {
    candidates.push({
      id: 'complete_spec_criteria',
      pillarId: 'spec_completeness',
      title: 'Add structured Acceptance Criteria, Test Plan & complete checklists',
      description: 'Update the Jira ADF description with clear Acceptance Criteria, completed task items, and rollback notes.',
      effort: 'quick',
      apply: applyCompleteSpec,
    });
  }

  const policyCheck = baseline.checks.find((c) => c.id === 'team_policy');
  if (policyCheck && policyCheck.score < policyCheck.maxScore) {
    candidates.push({
      id: 'satisfy_team_policy',
      pillarId: 'team_policy',
      title: 'Assign release owner & add required policy labels',
      description: policyCheck.remediation ?? 'Ensure issue owner and required team release labels are set.',
      effort: 'quick',
      apply: (st) => applySatisfyPolicy(st, policy.requiredLabels),
    });
  }

  const twgCheck = baseline.checks.find((c) => c.id === 'teamwork_graph');
  if (twgCheck && twgCheck.status !== 'PASS') {
    candidates.push({
      id: 'rebalance_twg_workload',
      pillarId: 'teamwork_graph',
      title: 'Rebalance overloaded assignee workload / confirm on-call handoff',
      description:
        'Teamwork Graph detected high active work-item load or cross-project context switching; redistribute or assign backup on-call.',
      effort: 'quick',
      apply: applyRebalanceWorkload,
    });
  }

  return candidates;
}

/**
 * Pure, deterministic counterfactual What-If remediation planner.
 * Computes exact point deltas & minimum cumulative path to reach SHIP without heuristic drift.
 */
export function buildRemediationPlan(
  opts: EvaluateOptions,
  baseline: CoreShipGateReport
): RemediationPlan {
  const candidates = buildCandidates(baseline, opts);
  const hasHardBlocker = baseline.policyUsed.blockOnOpenBlocker && baseline.openBlockers.length > 0;
  const waiverEligible = !hasHardBlocker && baseline.effectiveVerdict !== 'SHIP' && !baseline.waiver;
  const waiverBlockedReason = hasHardBlocker
    ? `Waivers cannot bypass ${baseline.openBlockers.length} open hard blocker(s): ${baseline.openBlockers.map((b) => b.key).join(', ')}.`
    : undefined;

  const evalState = (state: MutableEvalState) =>
    evaluateReleaseReadinessCore({
      ...opts,
      issue: state.issue,
      teamworkGraph: state.teamworkGraph,
      waiver: state.waiver,
      nowIso: baseline.evaluatedAt,
    });

  // 1. Measure exact individual counterfactual impact of each candidate
  const evaluatedSteps: Array<{ step: RemediationStep; candidate: CandidateMutation }> = [];
  for (const cand of candidates) {
    const state = cloneState(opts);
    cand.apply(state);
    const projected = evalState(state);
    const scoreDelta = projected.score - baseline.score;
    const unblocksHardGate = baseline.rawVerdict === 'HOLD' && projected.rawVerdict !== 'HOLD';

    if (scoreDelta > 0 || unblocksHardGate) {
      evaluatedSteps.push({
        candidate: cand,
        step: {
          id: cand.id,
          pillarId: cand.pillarId,
          title: cand.title,
          description: cand.description,
          effort: cand.effort,
          scoreDelta,
          projectedScore: projected.score,
          projectedVerdict: projected.effectiveVerdict,
          unblocksHardGate,
          autoFixableAction: cand.autoFixableAction,
        },
      });
    }
  }

  const effortRank: Record<RemediationEffort, number> = {
    instant: 0,
    quick: 1,
    engineering: 2,
  };

  evaluatedSteps.sort((a, b) => {
    if (a.step.unblocksHardGate !== b.step.unblocksHardGate) {
      return a.step.unblocksHardGate ? -1 : 1;
    }
    if (b.step.scoreDelta !== a.step.scoreDelta) {
      return b.step.scoreDelta - a.step.scoreDelta;
    }
    return effortRank[a.step.effort] - effortRank[b.step.effort];
  });

  // 2. Greedy cumulative shortest path to SHIP (hard-gate unblockers first, then highest delta / lowest effort)
  const minimumPathToShip: CumulativeRemediationStep[] = [];
  const runningState = cloneState(opts);
  let runningReport = baseline;

  if (baseline.effectiveVerdict !== 'SHIP') {
    const remaining = [...evaluatedSteps];
    let stepNum = 1;

    while (runningReport.effectiveVerdict !== 'SHIP' && remaining.length > 0) {
      // Pick the single remaining candidate that yields the largest improvement from the CURRENT running state
      let bestIdx = 0;
      let bestScore = -1;
      let bestReport = runningReport;

      for (let i = 0; i < remaining.length; i++) {
        const trialState: MutableEvalState = {
          issue: structuredClone(runningState.issue),
          teamworkGraph: structuredClone(runningState.teamworkGraph),
          waiver: runningState.waiver ? structuredClone(runningState.waiver) : runningState.waiver,
        };
        remaining[i].candidate.apply(trialState);
        const trialReport = evalState(trialState);
        const unblocksNow =
          runningReport.rawVerdict === 'HOLD' && trialReport.rawVerdict !== 'HOLD' ? 1000 : 0;
        const reachesShipNow = trialReport.effectiveVerdict === 'SHIP' ? 500 : 0;
        const delta = trialReport.score - runningReport.score;
        const effortBonus = (2 - effortRank[remaining[i].candidate.effort]) * 0.5;
        const rankValue = unblocksNow + reachesShipNow + delta * 10 + effortBonus;

        if (rankValue > bestScore) {
          bestScore = rankValue;
          bestIdx = i;
          bestReport = trialReport;
        }
      }

      const [chosen] = remaining.splice(bestIdx, 1);
      chosen.candidate.apply(runningState);
      const delta = bestReport.score - runningReport.score;
      const verdictChanged = bestReport.effectiveVerdict !== runningReport.effectiveVerdict;

      if (delta > 0 || verdictChanged) {
        minimumPathToShip.push({
          stepNumber: stepNum++,
          stepId: chosen.step.id,
          title: chosen.step.title,
          effort: chosen.step.effort,
          scoreBefore: runningReport.score,
          scoreAfter: bestReport.score,
          delta,
          verdictAfter: bestReport.effectiveVerdict,
        });
        runningReport = bestReport;
      }
    }
  }

  // 3. Compute max attainable score if ALL fixes are applied
  const allFixesState = cloneState(opts);
  for (const item of evaluatedSteps) {
    item.candidate.apply(allFixesState);
  }
  const maxReport = evalState(allFixesState);

  return {
    alreadyShipReady: baseline.effectiveVerdict === 'SHIP',
    currentScore: baseline.score,
    currentVerdict: baseline.effectiveVerdict,
    targetShipScore: baseline.policyUsed.minShipScore,
    steps: evaluatedSteps.map((e) => e.step),
    minimumPathToShip,
    projectedScoreAfterPath: runningReport.score,
    projectedVerdictAfterPath: runningReport.effectiveVerdict,
    maxAttainableScore: maxReport.score,
    waiverEligible,
    waiverBlockedReason,
  };
}

/**
 * Counterfactual What-If Simulator invoked by MCP (`simulate-ship-remediation`),
 * Rovo Release Commander, and UI preview workflows.
 */
export function simulateCounterfactualReadiness(
  opts: EvaluateOptions,
  assumptions: CounterfactualAssumptions = {}
): CounterfactualSimulationResult {
  const baseline = evaluateReleaseReadinessCore(opts);
  const remediationPlan = buildRemediationPlan(opts, baseline);

  const state = cloneState(opts);
  const assumptionsApplied: string[] = [];

  if (assumptions.resolveBlockers) {
    applyResolveBlockers(state);
    assumptionsApplied.push('Resolved all open blocking issues');
  }
  if (assumptions.resolveSubtasks) {
    applyResolveSubtasks(state);
    assumptionsApplied.push('Completed all unfinished subtasks');
  }
  if (assumptions.addConfluenceBrief) {
    applyAddConfluenceBrief(state);
    assumptionsApplied.push('Generated & linked Confluence Release Brief (with Rollback & Test Plan)');
  }
  if (assumptions.completeSpec) {
    applyCompleteSpec(state);
    assumptionsApplied.push('Completed Acceptance Criteria, Test Plan & Rollback notes');
  }
  if (assumptions.resolveIncidents) {
    applyResolveIncidents(state);
    assumptionsApplied.push('Triaged & resolved active component incidents');
  }
  if (assumptions.satisfyPolicy) {
    applySatisfyPolicy(state, baseline.policyUsed.requiredLabels);
    assumptionsApplied.push('Assigned release owner & added required policy labels');
  }
  if (assumptions.rebalanceWorkload) {
    applyRebalanceWorkload(state);
    assumptionsApplied.push('Rebalanced Teamwork Graph assignee workload');
  }
  if (assumptions.applyWaiver) {
    applySimulatedWaiver(state, baseline.evaluatedAt);
    assumptionsApplied.push('Applied 72-hour auditable release waiver');
  }

  const simulated = evaluateReleaseReadinessCore({
    ...opts,
    issue: state.issue,
    teamworkGraph: state.teamworkGraph,
    waiver: state.waiver,
    nowIso: baseline.evaluatedAt,
  });

  const changedChecks = baseline.checks
    .map((before) => {
      const after = simulated.checks.find((c) => c.id === before.id) ?? before;
      return {
        id: before.id,
        title: before.title,
        beforeScore: before.score,
        afterScore: after.score,
        beforeStatus: before.status,
        afterStatus: after.status,
      };
    })
    .filter((c) => c.beforeScore !== c.afterScore || c.beforeStatus !== c.afterStatus);

  return {
    issueKey: baseline.issueKey,
    baselineScore: baseline.score,
    baselineVerdict: baseline.effectiveVerdict,
    simulatedScore: simulated.score,
    simulatedVerdict: simulated.effectiveVerdict,
    scoreDelta: simulated.score - baseline.score,
    assumptionsApplied,
    changedChecks,
    remediationPlan,
  };
}

/**
 * Formats a concise Markdown PR / Slack gate snippet for engineering workflows.
 */
export function buildMarkdownGateBadge(report: ShipGateReport): string {
  const icon =
    report.effectiveVerdict === 'SHIP'
      ? '✅'
      : report.effectiveVerdict === 'CAUTION'
        ? '⚠️'
        : '🛑';

  const lines: string[] = [
    `### ${icon} ShipGate Readiness: **${report.effectiveVerdict}** (${report.score}/100) — \`${report.issueKey}\``,
    '',
    '| Context Pillar | Status | Score | Finding |',
    '|---|---:|---:|---|',
    ...report.checks.map(
      (c) => `| ${c.title} | **${c.status}** | ${c.score}/${c.maxScore} | ${c.summary} |`
    ),
  ];

  if (report.remediationPlan.minimumPathToShip.length > 0) {
    lines.push('', '**Fastest Path to SHIP:**');
    for (const s of report.remediationPlan.minimumPathToShip) {
      lines.push(
        `${s.stepNumber}. ${s.title} (\`${s.scoreBefore} -> ${s.scoreAfter}\`, \`${s.delta >= 0 ? '+' : ''}${s.delta} pts\`, verdict: **${s.verdictAfter}**)`
      );
    }
  }

  return lines.join('\n');
}

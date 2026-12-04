import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Code,
  CodeBlock,
  Heading,
  Inline,
  Label,
  LineChart,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  Textfield,
  Toggle,
  xcss,
  useProductContext,
} from '@forge/react';
import { invokeData } from './bridge';
import { buildMarkdownGateBadge } from '../engine/simulator';
import type {
  CheckStatus,
  CounterfactualAssumptions,
  CounterfactualSimulationResult,
  GateVerdict,
  RemediationEffort,
  ShipGateReport,
  WorkloadRiskTier,
} from '../types/shipgate';

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

const subtleCardStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

function verdictAppearance(verdict: GateVerdict): 'success' | 'moved' | 'removed' {
  if (verdict === 'SHIP') return 'success';
  if (verdict === 'CAUTION') return 'moved';
  return 'removed';
}

function checkAppearance(status: CheckStatus): 'success' | 'moved' | 'removed' {
  if (status === 'PASS') return 'success';
  if (status === 'WARN') return 'moved';
  return 'removed';
}

function workloadAppearance(tier?: WorkloadRiskTier): 'success' | 'moved' | 'removed' {
  if (tier === 'OVERLOADED') return 'removed';
  if (tier === 'ELEVATED') return 'moved';
  return 'success';
}

function effortTagColor(effort: RemediationEffort): 'green' | 'blue' | 'purple' {
  if (effort === 'instant') return 'green';
  if (effort === 'quick') return 'blue';
  return 'purple';
}

function effortLabel(effort: RemediationEffort): string {
  if (effort === 'instant') return '1-CLICK INSTANT';
  if (effort === 'quick') return 'QUICK UPDATE';
  return 'ENGINEERING FIX';
}

function progressAppearance(score: number): 'success' | 'default' | 'inverse' {
  if (score >= 80) return 'success';
  return 'default';
}

const IssuePanelApp = () => {
  const context = useProductContext();
  const issueKey = (context as any)?.extension?.issue?.key as string | undefined;

  const [report, setReport] = useState<ShipGateReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    title: string;
    body: string;
    appearance: 'success' | 'information' | 'warning';
  } | null>(null);

  const [showWaiverForm, setShowWaiverForm] = useState<boolean>(false);
  const [waiverReason, setWaiverReason] = useState<string>('');

  // What-If Simulator interactive toggles
  const [assumptions, setAssumptions] = useState<CounterfactualAssumptions>({
    resolveBlockers: true,
    addConfluenceBrief: true,
    resolveIncidents: false,
    completeSpec: false,
    satisfyPolicy: false,
    rebalanceWorkload: false,
    applyWaiver: false,
  });
  const [simResult, setSimResult] = useState<CounterfactualSimulationResult | null>(null);

  const loadReadiness = useCallback(async () => {
    if (!issueKey) return;
    setLoading(true);
    setError(null);
    try {
      const data = await invokeData<ShipGateReport>('getIssueReadiness', { issueKey });
      setReport(data);
      setSimResult(null);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to evaluate release readiness.');
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    if (issueKey) {
      void loadReadiness();
    }
  }, [issueKey, loadReadiness]);

  const handleGenerateBrief = async () => {
    if (!issueKey) return;
    setBusyAction('brief');
    setError(null);
    setNotice(null);
    try {
      const res = await invokeData<{ title: string; webUrl: string; report: ShipGateReport }>(
        'generateConfluenceBrief',
        { issueKey }
      );
      setReport(res.report);
      setSimResult(null);
      setNotice({
        title: 'Confluence Release Brief created & linked',
        body: `Created "${res.title}" and linked it to ${issueKey}. Confidence score refreshed.`,
        appearance: 'success',
      });
    } catch (err: any) {
      setError(err?.message ?? 'Could not create Confluence Release Brief.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePostComment = async () => {
    if (!issueKey) return;
    setBusyAction('comment');
    setError(null);
    setNotice(null);
    try {
      const res = await invokeData<{ commentId: string; report: ShipGateReport }>(
        'postGateComment',
        { issueKey }
      );
      setReport(res.report);
      setNotice({
        title: 'Gate summary posted to Jira comments',
        body: `Posted ShipGate report (${res.report.effectiveVerdict} · ${res.report.score}/100) as comment #${res.commentId}.`,
        appearance: 'success',
      });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to post Jira comment.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitWaiver = async () => {
    if (!issueKey) return;
    setBusyAction('waiver');
    setError(null);
    setNotice(null);
    try {
      const res = await invokeData<{ report: ShipGateReport }>('recordWaiver', {
        issueKey,
        reason: waiverReason,
        expiresInHours: 72,
      });
      setReport(res.report);
      setSimResult(null);
      setWaiverReason('');
      setShowWaiverForm(false);
      setNotice({
        title: 'Release waiver recorded (72h TTL)',
        body: `Auditable waiver saved for ${issueKey}. Effective verdict: ${res.report.effectiveVerdict}.`,
        appearance: 'information',
      });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save release waiver.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearWaiver = async () => {
    if (!issueKey) return;
    setBusyAction('clearWaiver');
    setError(null);
    try {
      const refreshed = await invokeData<ShipGateReport>('clearWaiver', { issueKey });
      setReport(refreshed);
      setSimResult(null);
      setNotice({
        title: 'Waiver revoked',
        body: `Effective verdict restored to raw policy gate (${refreshed.effectiveVerdict}).`,
        appearance: 'warning',
      });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to clear waiver.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSimulation = async () => {
    if (!issueKey) return;
    setBusyAction('simulate');
    setError(null);
    try {
      const result = await invokeData<CounterfactualSimulationResult>('simulateRemediation', {
        issueKey,
        assumptions,
      });
      setSimResult(result);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to run What-If remediation simulation.');
    } finally {
      setBusyAction(null);
    }
  };

  if (!issueKey || loading) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>ShipGate is evaluating Jira, Confluence, and Teamwork Graph context...</Text>
        </Inline>
      </Box>
    );
  }

  if (error && !report) {
    return (
      <SectionMessage appearance="error" title="ShipGate evaluation failed">
        <Text>{error}</Text>
        <Button onClick={loadReadiness}>Retry evaluation</Button>
      </SectionMessage>
    );
  }

  if (!report) return null;

  const historyData = report.history.map((snap, index) => ({
    run: `#${index + 1} (${snap.source})`,
    score: snap.score,
  }));

  const mcpSnippet = JSON.stringify(
    {
      server: 'shipgate-mcp',
      tool: 'simulate-ship-remediation',
      arguments: {
        issueKey: report.issueKey,
        resolveBlockers: true,
        addConfluenceBrief: true,
      },
    },
    null,
    2
  );

  const markdownBadge = buildMarkdownGateBadge(report);
  const plan = report.remediationPlan;

  return (
    <Stack space="space.200">
      {/* Hero Verdict Card */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Heading as="h3">ShipGate Confidence: {report.score}/100</Heading>
              <Lozenge appearance={verdictAppearance(report.effectiveVerdict)} isBold>
                {report.effectiveVerdict}
              </Lozenge>
              {report.waiver ? <Lozenge appearance="inprogress">WAIVER ACTIVE</Lozenge> : null}
            </Inline>
            <Button appearance="subtle" isDisabled={busyAction !== null} onClick={loadReadiness}>
              Re-evaluate
            </Button>
          </Inline>

          <ProgressBar
            value={report.score / 100}
            appearance={progressAppearance(report.score)}
            ariaLabel="ShipGate release confidence score"
          />

          <Inline space="space.150" alignBlock="center">
            <Text size="small">
              Blockers:{' '}
              <Badge appearance={report.openBlockers.length > 0 ? 'important' : 'added'}>
                {report.openBlockers.length}
              </Badge>
            </Text>
            <Text size="small">
              Confluence Docs: <Badge>{report.confluenceDocs.length}</Badge>
            </Text>
            <Text size="small">
              Teamwork Graph:{' '}
              <Badge appearance="primary">{report.teamworkGraph.linkedObjectsCount}</Badge>
            </Text>
            <Text size="small">
              Recent Incidents:{' '}
              <Badge appearance={report.recentIncidents.length > 0 ? 'important' : 'default'}>
                {report.recentIncidents.length}
              </Badge>
            </Text>
          </Inline>

          <ButtonGroup>
            <Button
              appearance="primary"
              isDisabled={busyAction !== null}
              onClick={handleGenerateBrief}
            >
              {busyAction === 'brief' ? 'Generating Brief...' : 'Generate Confluence Release Brief'}
            </Button>
            <Button isDisabled={busyAction !== null} onClick={handlePostComment}>
              {busyAction === 'comment' ? 'Posting...' : 'Post Gate Comment'}
            </Button>
            {report.effectiveVerdict !== 'SHIP' && !report.waiver ? (
              <Button
                appearance="subtle"
                isDisabled={busyAction !== null}
                onClick={() => setShowWaiverForm((prev) => !prev)}
              >
                {showWaiverForm ? 'Cancel Waiver' : 'Record Waiver'}
              </Button>
            ) : null}
            {report.waiver ? (
              <Button
                appearance="warning"
                isDisabled={busyAction !== null}
                onClick={handleClearWaiver}
              >
                Revoke Waiver
              </Button>
            ) : null}
          </ButtonGroup>
        </Stack>
      </Box>

      {error ? (
        <SectionMessage appearance="error" title="Action error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {notice ? (
        <SectionMessage appearance={notice.appearance} title={notice.title}>
          <Text>{notice.body}</Text>
        </SectionMessage>
      ) : null}

      {report.waiver ? (
        <SectionMessage
          appearance="information"
          title={`Active Waiver by ${report.waiver.approvedByName}`}
        >
          <Text>
            Reason: {report.waiver.reason}
            {report.waiver.expiresAt ? ` (Expires: ${report.waiver.expiresAt})` : ''}
          </Text>
        </SectionMessage>
      ) : null}

      {showWaiverForm ? (
        <Box xcss={subtleCardStyle}>
          <Stack space="space.100">
            <Heading as="h4">Record Auditable Release Waiver (72h TTL)</Heading>
            <Text size="small">
              Waivers elevate CAUTION gates to SHIP (hard open blockers still remain protected).
              Every waiver is stored in Forge KVS audit history.
            </Text>
            <Textfield
              name="waiverReason"
              placeholder="e.g. Approved by Release Lead — mitigated via feature flag checkout.v2"
              value={waiverReason}
              onChange={(e: any) => setWaiverReason(e?.target?.value ?? '')}
            />
            <Inline space="space.100">
              <Button
                appearance="primary"
                isDisabled={busyAction !== null || waiverReason.trim().length < 6}
                onClick={handleSubmitWaiver}
              >
                {busyAction === 'waiver' ? 'Saving...' : 'Confirm Waiver'}
              </Button>
              <Button appearance="subtle" onClick={() => setShowWaiverForm(false)}>
                Cancel
              </Button>
            </Inline>
          </Stack>
        </Box>
      ) : null}

      {/* Detailed Tabs */}
      <Tabs id="shipgate-issue-tabs">
        <TabList>
          <Tab>Context Checks ({report.checks.length})</Tab>
          <Tab>Path to SHIP ({plan.minimumPathToShip.length})</Tab>
          <Tab>Graph &amp; Docs</Tab>
          <Tab>Drift &amp; MCP</Tab>
        </TabList>

        {/* Tab 1: 6-Pillar Context Checks */}
        <TabPanel>
          <Box paddingBlockStart="space.150">
            <Stack space="space.150">
              {report.checks.map((check) => (
                <Box key={check.id} xcss={subtleCardStyle}>
                  <Stack space="space.075">
                    <Inline spread="space-between" alignBlock="center">
                      <Inline space="space.100" alignBlock="center">
                        <Lozenge appearance={checkAppearance(check.status)} isBold>
                          {check.status}
                        </Lozenge>
                        <Text weight="semibold">{check.title}</Text>
                      </Inline>
                      <Text size="small">
                        {check.score} / {check.maxScore} pts
                      </Text>
                    </Inline>
                    <ProgressBar value={check.maxScore > 0 ? check.score / check.maxScore : 1} />
                    <Text size="small">{check.summary}</Text>
                    {check.details.map((d, idx) => (
                      <Text key={`${check.id}-d-${idx}`} size="small">
                        • {d}
                      </Text>
                    ))}
                    {check.remediation ? (
                      <Text size="small" weight="semibold">
                        Next step: {check.remediation}
                      </Text>
                    ) : null}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </Box>
        </TabPanel>

        {/* Tab 2: Deterministic Counterfactual Path to SHIP Simulator */}
        <TabPanel>
          <Box paddingBlockStart="space.150">
            <Stack space="space.150">
              {plan.alreadyShipReady ? (
                <SectionMessage
                  appearance="success"
                  title={`Ready to SHIP (${report.score}/100)`}
                >
                  <Text>
                    All release gates meet your team policy threshold (&gt;= {plan.targetShipScore}
                    /100). Max attainable confidence: {plan.maxAttainableScore}/100.
                  </Text>
                </SectionMessage>
              ) : (
                <Box xcss={subtleCardStyle}>
                  <Stack space="space.100">
                    <Inline spread="space-between" alignBlock="center">
                      <Heading as="h4">Fastest Cumulative Path to SHIP</Heading>
                      <Inline space="space.075" alignBlock="center">
                        <Lozenge appearance={verdictAppearance(plan.currentVerdict)} isBold>
                          {plan.currentScore} {plan.currentVerdict}
                        </Lozenge>
                        <Text size="small">→</Text>
                        <Lozenge
                          appearance={verdictAppearance(plan.projectedVerdictAfterPath)}
                          isBold
                        >
                          {plan.projectedScoreAfterPath} {plan.projectedVerdictAfterPath}
                        </Lozenge>
                      </Inline>
                    </Inline>
                    <Text size="small">
                      Computed deterministically via counterfactual re-evaluation (zero heuristics).
                      {plan.waiverBlockedReason
                        ? ` ${plan.waiverBlockedReason}`
                        : plan.waiverEligible
                          ? ' Eligible for a 72-hour auditable waiver (no hard blockers open).'
                          : ''}
                    </Text>

                    {plan.minimumPathToShip.map((step) => {
                      const detail = plan.steps.find((s) => s.id === step.stepId);
                      return (
                        <Box key={step.stepId} xcss={cardStyle}>
                          <Stack space="space.075">
                            <Inline spread="space-between" alignBlock="center">
                              <Inline space="space.075" alignBlock="center">
                                <Badge appearance="primary">{step.stepNumber}</Badge>
                                <Text weight="semibold">{step.title}</Text>
                              </Inline>
                              <Inline space="space.075" alignBlock="center">
                                <Lozenge appearance="success" isBold>
                                  +{step.delta} pts
                                </Lozenge>
                                <Lozenge appearance={verdictAppearance(step.verdictAfter)}>
                                  {step.scoreAfter} {step.verdictAfter}
                                </Lozenge>
                              </Inline>
                            </Inline>
                            <TagGroup>
                              <Tag
                                text={effortLabel(step.effort)}
                                color={effortTagColor(step.effort)}
                              />
                              {detail?.unblocksHardGate ? (
                                <Tag text="UNBLOCKS HARD HOLD" color="red" />
                              ) : null}
                            </TagGroup>
                            {detail?.autoFixableAction === 'generate_confluence_brief' ? (
                              <Button
                                appearance="primary"
                                isDisabled={busyAction !== null}
                                onClick={handleGenerateBrief}
                              >
                                {busyAction === 'brief'
                                  ? 'Generating Brief...'
                                  : 'Run 1-Click Fix: Generate Confluence Brief'}
                              </Button>
                            ) : null}
                          </Stack>
                        </Box>
                      );
                    })}
                  </Stack>
                </Box>
              )}

              {/* Interactive Counterfactual What-If Controls */}
              <Box xcss={subtleCardStyle}>
                <Stack space="space.100">
                  <Heading as="h4">Interactive What-If Counterfactual Sandbox</Heading>
                  <Text size="small">
                    Test hypothetical fixes without mutating Jira (backed by the same{' '}
                    <Code>simulate-ship-remediation</Code> MCP engine):
                  </Text>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="sim-blockers"
                      isChecked={Boolean(assumptions.resolveBlockers)}
                      onChange={() =>
                        setAssumptions((prev) => ({
                          ...prev,
                          resolveBlockers: !prev.resolveBlockers,
                        }))
                      }
                    />
                    <Label labelFor="sim-blockers">Assume open blockers are resolved</Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="sim-brief"
                      isChecked={Boolean(assumptions.addConfluenceBrief)}
                      onChange={() =>
                        setAssumptions((prev) => ({
                          ...prev,
                          addConfluenceBrief: !prev.addConfluenceBrief,
                        }))
                      }
                    />
                    <Label labelFor="sim-brief">
                      Assume fresh Confluence Rollback Brief is linked
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="sim-incidents"
                      isChecked={Boolean(assumptions.resolveIncidents)}
                      onChange={() =>
                        setAssumptions((prev) => ({
                          ...prev,
                          resolveIncidents: !prev.resolveIncidents,
                        }))
                      }
                    />
                    <Label labelFor="sim-incidents">
                      Assume active component incidents are triaged
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="sim-spec"
                      isChecked={Boolean(assumptions.completeSpec)}
                      onChange={() =>
                        setAssumptions((prev) => ({
                          ...prev,
                          completeSpec: !prev.completeSpec,
                        }))
                      }
                    />
                    <Label labelFor="sim-spec">
                      Assume Acceptance Criteria &amp; checklists are complete
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="sim-waiver"
                      isChecked={Boolean(assumptions.applyWaiver)}
                      onChange={() =>
                        setAssumptions((prev) => ({
                          ...prev,
                          applyWaiver: !prev.applyWaiver,
                        }))
                      }
                    />
                    <Label labelFor="sim-waiver">
                      Test 72h Auditable Waiver (respects hard blocker guardrails)
                    </Label>
                  </Inline>

                  <Button
                    appearance="primary"
                    isDisabled={busyAction !== null}
                    onClick={handleRunSimulation}
                  >
                    {busyAction === 'simulate'
                      ? 'Simulating...'
                      : 'Run Live What-If Simulation'}
                  </Button>

                  {simResult ? (
                    <SectionMessage
                      appearance={simResult.simulatedVerdict === 'SHIP' ? 'success' : 'information'}
                      title={`Simulated Result: ${simResult.simulatedScore}/100 ${simResult.simulatedVerdict} (${simResult.scoreDelta >= 0 ? '+' : ''}${simResult.scoreDelta} pts)`}
                    >
                      <Stack space="space.050">
                        <Text size="small">
                          Baseline: {simResult.baselineScore} ({simResult.baselineVerdict}) →
                          Simulated: {simResult.simulatedScore} ({simResult.simulatedVerdict})
                        </Text>
                        {simResult.changedChecks.length === 0 ? (
                          <Text size="small">
                            No pillar scores changed under these assumptions.
                          </Text>
                        ) : (
                          simResult.changedChecks.map((c) => (
                            <Text key={c.id} size="small">
                              • {c.title}: {c.beforeScore} ({c.beforeStatus}) → {c.afterScore} (
                              {c.afterStatus})
                            </Text>
                          ))
                        )}
                      </Stack>
                    </SectionMessage>
                  ) : null}
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* Tab 3: Connected Graph & Docs */}
        <TabPanel>
          <Box paddingBlockStart="space.150">
            <Stack space="space.150">
              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Heading as="h4">Open Blockers ({report.openBlockers.length})</Heading>
                  {report.openBlockers.length === 0 ? (
                    <Text size="small">No unresolved blockers linked to {report.issueKey}.</Text>
                  ) : (
                    report.openBlockers.map((b) => (
                      <Inline key={b.key} space="space.100" alignBlock="center">
                        <Lozenge appearance="removed">{b.key}</Lozenge>
                        <Text size="small">
                          [{b.statusName} · {b.priorityName}] {b.summary}
                        </Text>
                      </Inline>
                    ))
                  )}
                </Stack>
              </Box>

              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Heading as="h4">
                    Linked Confluence Runbooks ({report.confluenceDocs.length})
                  </Heading>
                  {report.confluenceDocs.length === 0 ? (
                    <Text size="small">
                      No Confluence specs or runbooks linked yet. Use &quot;Generate Confluence
                      Release Brief&quot; above to create one automatically.
                    </Text>
                  ) : (
                    report.confluenceDocs.map((doc, idx) => (
                      <Stack key={`doc-${idx}`} space="space.050">
                        <Link href={doc.url}>{doc.title}</Link>
                        <TagGroup>
                          <Tag
                            text={
                              doc.hasRollbackSection ? 'Rollback Plan ✓' : 'No Rollback Section'
                            }
                            color={doc.hasRollbackSection ? 'green' : 'yellow'}
                          />
                          <Tag
                            text={doc.hasTestPlanSection ? 'Test Plan ✓' : 'No Test Plan'}
                            color={doc.hasTestPlanSection ? 'green' : 'grey'}
                          />
                          {doc.ageDays !== undefined ? (
                            <Tag text={`Updated ${doc.ageDays}d ago`} color="blue" />
                          ) : null}
                        </TagGroup>
                      </Stack>
                    ))
                  )}
                </Stack>
              </Box>

              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Inline spread="space-between" alignBlock="center">
                    <Heading as="h4">Atlassian Teamwork Graph Explorer</Heading>
                    <Inline space="space.075" alignBlock="center">
                      <Lozenge appearance={report.teamworkGraph.available ? 'success' : 'default'}>
                        {report.teamworkGraph.available ? 'LIVE GRAPH' : 'FALLBACK'}
                      </Lozenge>
                      <Lozenge
                        appearance={workloadAppearance(report.teamworkGraph.workloadRiskTier)}
                      >
                        LOAD: {report.teamworkGraph.workloadRiskTier ?? 'HEALTHY'}
                      </Lozenge>
                    </Inline>
                  </Inline>
                  {report.teamworkGraph.issueAri ? (
                    <Text size="small">
                      ARI: <Code>{report.teamworkGraph.issueAri}</Code>
                    </Text>
                  ) : null}
                  <Text size="small">{report.teamworkGraph.note}</Text>
                  <Inline space="space.150" alignBlock="center">
                    <Text size="small">
                      Active Assignee Items:{' '}
                      <Badge>{report.teamworkGraph.assigneeActiveItemsCount}</Badge>
                    </Text>
                    <Text size="small">
                      Cross-Project Spread:{' '}
                      <Badge appearance="primary">
                        {report.teamworkGraph.crossProjectSpread ?? 0}
                      </Badge>
                    </Text>
                    {report.teamworkGraph.queryLatencyMs !== undefined ? (
                      <Text size="small">
                        GraphQL Latency: <Code>{report.teamworkGraph.queryLatencyMs}ms</Code>
                      </Text>
                    ) : null}
                  </Inline>
                  {report.teamworkGraph.connectedProjects &&
                  report.teamworkGraph.connectedProjects.length > 0 ? (
                    <TagGroup>
                      {report.teamworkGraph.connectedProjects.map((proj) => (
                        <Tag key={proj} text={`Project: ${proj}`} color="blue" />
                      ))}
                    </TagGroup>
                  ) : null}
                  {report.teamworkGraph.connectedEntities.slice(0, 8).map((ent, idx) => (
                    <Text key={`twg-${idx}`} size="small">
                      • [{ent.type}] {ent.key ? `${ent.key}: ` : ''}
                      {ent.title}
                      {ent.status ? ` (${ent.status})` : ''}
                    </Text>
                  ))}
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* Tab 4: Drift History, MCP & PR Summary */}
        <TabPanel>
          <Box paddingBlockStart="space.150">
            <Stack space="space.150">
              {historyData.length >= 2 ? (
                <LineChart
                  data={historyData}
                  xAccessor="run"
                  yAccessor="score"
                  title="ShipGate Confidence Drift"
                  subtitle={`Recent evaluations stored in Forge KVS for ${report.issueKey}`}
                  height={220}
                />
              ) : (
                <Box xcss={subtleCardStyle}>
                  <Text size="small">
                    Score drift chart activates once 2+ evaluations have been recorded for{' '}
                    {report.issueKey}. Click Re-evaluate or update the issue to track readiness
                    drift over time.
                  </Text>
                </Box>
              )}

              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Heading as="h4">Rovo Agent &amp; Atlassian MCP (6 Native Tools)</Heading>
                  <Text size="small">
                    Ask <Code>ShipGate Commander</Code> in Rovo Chat or connect{' '}
                    <Code>shipgate-mcp</Code> in Claude Code / Cursor / Rovo Studio:
                  </Text>
                  <Text size="small">
                    • <Code>evaluate-ship-readiness</Code> — 6-pillar deterministic score &amp;
                    verdict
                  </Text>
                  <Text size="small">
                    • <Code>simulate-ship-remediation</Code> — counterfactual What-If &amp; fastest
                    path to SHIP
                  </Text>
                  <Text size="small">
                    • <Code>query-issue-context-graph</Code> — unified blockers, runbooks &amp;
                    Teamwork Graph payload
                  </Text>
                  <Text size="small">
                    • <Code>scan-release-readiness</Code> — project / fixVersion audit + systemic
                    pillar bottlenecks
                  </Text>
                  <Text size="small">
                    • <Code>get-shipgate-policy</Code> &amp; <Code>post-shipgate-report</Code> —
                    policy, drift history, ADF report &amp; waivers
                  </Text>
                  <CodeBlock language="json" text={mcpSnippet} shouldWrapLongLines />
                </Stack>
              </Box>

              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Heading as="h4">Pull Request / Slack Readiness Gate Badge</Heading>
                  <Text size="small">
                    Copy this auditable Markdown summary directly into a Pull Request description or
                    release Slack channel:
                  </Text>
                  <CodeBlock language="markdown" text={markdownBadge} shouldWrapLongLines />
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);

import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Code,
  Heading,
  Inline,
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
  xcss,
  useProductContext,
} from '@forge/react';
import { invokeData } from './bridge';
import type { CheckStatus, GateVerdict, ShipGateReport } from '../types/shipgate';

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
  const [notice, setNotice] = useState<{ title: string; body: string; appearance: 'success' | 'information' | 'warning' } | null>(null);

  const [showWaiverForm, setShowWaiverForm] = useState<boolean>(false);
  const [waiverReason, setWaiverReason] = useState<string>('');

  const loadReadiness = useCallback(async () => {
    if (!issueKey) return;
    setLoading(true);
    setError(null);
    try {
      const data = await invokeData<ShipGateReport>('getIssueReadiness', { issueKey });
      setReport(data);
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
              {report.waiver ? (
                <Lozenge appearance="inprogress">WAIVER ACTIVE</Lozenge>
              ) : null}
            </Inline>
            <Button
              appearance="subtle"
              isDisabled={busyAction !== null}
              onClick={loadReadiness}
            >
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
              Blockers: <Badge appearance={report.openBlockers.length > 0 ? 'important' : 'added'}>{report.openBlockers.length}</Badge>
            </Text>
            <Text size="small">
              Confluence Docs: <Badge>{report.confluenceDocs.length}</Badge>
            </Text>
            <Text size="small">
              Teamwork Graph Entities: <Badge appearance="primary">{report.teamworkGraph.linkedObjectsCount}</Badge>
            </Text>
            <Text size="small">
              Recent Bugs/Incidents: <Badge appearance={report.recentIncidents.length > 0 ? 'important' : 'default'}>{report.recentIncidents.length}</Badge>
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
            <Button
              isDisabled={busyAction !== null}
              onClick={handlePostComment}
            >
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
        <SectionMessage appearance="information" title={`Active Waiver by ${report.waiver.approvedByName}`}>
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
              Waivers elevate CAUTION gates to SHIP (hard open blockers still remain protected). Every waiver is stored in Forge KVS audit history.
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
          <Tab>Connected Graph & Docs</Tab>
          <Tab>Drift History & MCP</Tab>
        </TabList>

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
                  <Heading as="h4">Linked Confluence Runbooks ({report.confluenceDocs.length})</Heading>
                  {report.confluenceDocs.length === 0 ? (
                    <Text size="small">
                      No Confluence specs or runbooks linked yet. Use "Generate Confluence Release Brief" above to create one automatically.
                    </Text>
                  ) : (
                    report.confluenceDocs.map((doc, idx) => (
                      <Stack key={`doc-${idx}`} space="space.050">
                        <Link href={doc.url}>{doc.title}</Link>
                        <TagGroup>
                          <Tag
                            text={doc.hasRollbackSection ? 'Rollback Plan ✓' : 'No Rollback Section'}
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
                  <Heading as="h4">Atlassian Teamwork Graph Context</Heading>
                  <Text size="small">
                    Status:{' '}
                    <Lozenge appearance={report.teamworkGraph.available ? 'success' : 'default'}>
                      {report.teamworkGraph.available ? 'LIVE GRAPH' : 'FALLBACK'}
                    </Lozenge>{' '}
                    {report.teamworkGraph.note}
                  </Text>
                  {report.teamworkGraph.connectedEntities.slice(0, 6).map((ent, idx) => (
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
                    Score drift chart activates once 2+ evaluations have been recorded for {report.issueKey}. Click Re-evaluate or update the issue to track readiness drift over time.
                  </Text>
                </Box>
              )}

              <Box xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Heading as="h4">Rovo Agent & Atlassian MCP Integration</Heading>
                  <Text size="small">
                    Ask <Code>ShipGate Release Commander</Code> in Rovo Chat or call our Forge MCP server (<Code>shipgate-mcp</Code>) from Claude Code / Cursor before deploying:
                  </Text>
                  <Text size="small">
                    • <Code>evaluate-ship-readiness</Code> → checks if <Code>{report.issueKey}</Code> is safe to ship
                  </Text>
                  <Text size="small">
                    • <Code>query-issue-context-graph</Code> → retrieves blockers, runbooks & Teamwork Graph context
                  </Text>
                  <Text size="small">
                    • <Code>post-shipgate-report</Code> → records a readiness gate comment or waiver
                  </Text>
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

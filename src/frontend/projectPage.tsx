import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  DonutChart,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  Toggle,
  xcss,
  useProductContext,
} from '@forge/react';
import { invokeData } from './bridge';
import type { GateVerdict, ProjectReleaseSummary, TeamPolicy } from '../types/shipgate';
import type { AuditLogEntry } from '../services/storageService';

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

const statBoxStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

function verdictAppearance(v: GateVerdict): 'success' | 'moved' | 'removed' {
  if (v === 'SHIP') return 'success';
  if (v === 'CAUTION') return 'moved';
  return 'removed';
}

const ProjectControlTowerApp = () => {
  const context = useProductContext();
  const projectKey = (context as any)?.extension?.project?.key as string | undefined;

  const [summary, setSummary] = useState<ProjectReleaseSummary | null>(null);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [fixVersion, setFixVersion] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Editable policy state
  const [policyDraft, setPolicyDraft] = useState<TeamPolicy | null>(null);
  const [labelsInput, setLabelsInput] = useState<string>('');

  const loadTower = useCallback(
    async (versionFilter?: string) => {
      if (!projectKey) return;
      setLoading(true);
      setError(null);
      try {
        const [releaseData, logs] = await Promise.all([
          invokeData<ProjectReleaseSummary>('scanProjectRelease', {
            projectKey,
            fixVersion: versionFilter ?? (fixVersion || undefined),
            maxResults: 20,
          }),
          invokeData<AuditLogEntry[]>('getProjectAuditLog', { projectKey }),
        ]);
        setSummary(releaseData);
        setPolicyDraft(releaseData.policy);
        setLabelsInput(releaseData.policy.requiredLabels.join(', '));
        setAuditLog(Array.isArray(logs) ? logs : []);
      } catch (err: any) {
        setError(err?.message ?? 'Failed to scan project release readiness.');
      } finally {
        setLoading(false);
      }
    },
    [projectKey, fixVersion]
  );

  useEffect(() => {
    if (projectKey) {
      void loadTower();
    }
  }, [projectKey, loadTower]);

  const handleSavePolicy = async () => {
    if (!projectKey || !policyDraft) return;
    setBusy('policy');
    setError(null);
    setNotice(null);
    try {
      const requiredLabels = labelsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await invokeData<TeamPolicy>('updateProjectPolicy', {
        projectKey,
        policy: { ...policyDraft, requiredLabels },
      });
      setPolicyDraft(saved);
      setNotice('Release policy updated in Forge KVS. Rescanning project issues...');
      await loadTower();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save release policy.');
    } finally {
      setBusy(null);
    }
  };

  const handleSeedDemo = async () => {
    if (!projectKey) return;
    setBusy('seed');
    setError(null);
    setNotice(null);
    try {
      const res = await invokeData<{ message: string }>('seedDemoScenario', { projectKey });
      setNotice(res.message);
      await loadTower('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create demo issues.');
    } finally {
      setBusy(null);
    }
  };

  if (!projectKey || loading) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>ShipGate Release Control Tower is auditing open project issues...</Text>
        </Inline>
      </Box>
    );
  }

  const donutData = summary
    ? [
        { verdict: 'SHIP', count: summary.shipCount },
        { verdict: 'CAUTION', count: summary.cautionCount },
        { verdict: 'HOLD', count: summary.holdCount },
      ].filter((d) => d.count > 0)
    : [];

  const queueHead = {
    cells: [
      { key: 'issue', content: 'Issue', isSortable: true },
      { key: 'verdict', content: 'Gate', isSortable: true },
      { key: 'score', content: 'Confidence', isSortable: true },
      { key: 'blockers', content: 'Blockers' },
      { key: 'docs', content: 'Confluence' },
      { key: 'risk', content: 'Primary Risk Signal' },
    ],
  };

  const queueRows = (summary?.items ?? []).map((item) => ({
    key: item.issueKey,
    cells: [
      {
        key: 'issue',
        content: (
          <Stack space="space.025">
            <Text weight="semibold">
              {item.issueKey} — {item.summary.slice(0, 64)}
            </Text>
            <Text size="small">
              {item.issueType} · {item.status} · {item.assigneeName ?? 'Unassigned'}
            </Text>
          </Stack>
        ),
      },
      {
        key: 'verdict',
        content: (
          <Inline space="space.050">
            <Lozenge appearance={verdictAppearance(item.effectiveVerdict)} isBold>
              {item.effectiveVerdict}
            </Lozenge>
            {item.hasWaiver ? <Lozenge appearance="inprogress">WAIVED</Lozenge> : null}
          </Inline>
        ),
      },
      {
        key: 'score',
        content: <Text weight="semibold">{item.score}/100</Text>,
      },
      {
        key: 'blockers',
        content: (
          <Badge appearance={item.openBlockersCount > 0 ? 'important' : 'added'}>
            {item.openBlockersCount}
          </Badge>
        ),
      },
      {
        key: 'docs',
        content: (
          <Lozenge appearance={item.hasConfluenceDoc ? 'success' : 'default'}>
            {item.hasConfluenceDoc ? 'LINKED' : 'NONE'}
          </Lozenge>
        ),
      },
      {
        key: 'risk',
        content: <Text size="small">{item.topRisk}</Text>,
      },
    ],
  }));

  return (
    <Stack space="space.250">
      {/* Header Bar */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center">
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center">
                <Heading as="h2">ShipGate Release Control Tower — {projectKey}</Heading>
                {summary ? (
                  <Lozenge appearance={verdictAppearance(summary.releaseVerdict)} isBold>
                    RELEASE {summary.releaseVerdict}
                  </Lozenge>
                ) : null}
              </Inline>
              <Text size="small">
                Context-aware release gating powered by Jira, Confluence, Atlassian Teamwork Graph, Rovo Agents, and Atlassian MCP.
              </Text>
            </Stack>

            <ButtonGroup>
              <Button isDisabled={busy !== null} onClick={() => loadTower()}>
                Refresh Scan
              </Button>
              <Button
                appearance="primary"
                isDisabled={busy !== null}
                onClick={handleSeedDemo}
              >
                {busy === 'seed' ? 'Seeding Demo...' : 'Seed Demo Release Scenario'}
              </Button>
            </ButtonGroup>
          </Inline>

          <Inline space="space.150" alignBlock="end">
            <Box>
              <Label labelFor="fixVersionFilter">Filter by Fix Version (optional)</Label>
              <Textfield
                id="fixVersionFilter"
                placeholder="e.g. v2.4.0"
                value={fixVersion}
                onChange={(e: any) => setFixVersion(e?.target?.value ?? '')}
              />
            </Box>
            <Button onClick={() => loadTower(fixVersion)}>Apply Filter</Button>
          </Inline>
        </Stack>
      </Box>

      {error ? (
        <SectionMessage appearance="error" title="Control Tower Error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {notice ? (
        <SectionMessage appearance="success" title="ShipGate Notice">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      {/* Summary KPIs + Donut */}
      {summary ? (
        <Box xcss={cardStyle}>
          <Stack space="space.200">
            <Inline space="space.200" spread="space-between">
              <Box xcss={statBoxStyle}>
                <Stack space="space.050">
                  <Text size="small">Average Confidence</Text>
                  <Heading as="h3">{summary.averageScore} / 100</Heading>
                </Stack>
              </Box>
              <Box xcss={statBoxStyle}>
                <Stack space="space.050">
                  <Text size="small">Open Issues Scanned</Text>
                  <Heading as="h3">{summary.totalIssues}</Heading>
                </Stack>
              </Box>
              <Box xcss={statBoxStyle}>
                <Stack space="space.050">
                  <Text size="small">SHIP Ready</Text>
                  <Heading as="h3">{summary.shipCount}</Heading>
                </Stack>
              </Box>
              <Box xcss={statBoxStyle}>
                <Stack space="space.050">
                  <Text size="small">CAUTION</Text>
                  <Heading as="h3">{summary.cautionCount}</Heading>
                </Stack>
              </Box>
              <Box xcss={statBoxStyle}>
                <Stack space="space.050">
                  <Text size="small">HOLD (Blocked)</Text>
                  <Heading as="h3">{summary.holdCount}</Heading>
                </Stack>
              </Box>
            </Inline>

            <ProgressBar
              value={summary.averageScore / 100}
              appearance={summary.averageScore >= 80 ? 'success' : 'default'}
              ariaLabel="Average release confidence"
            />

            {donutData.length > 0 ? (
              <DonutChart
                data={donutData}
                colorAccessor="verdict"
                valueAccessor="count"
                labelAccessor="verdict"
                title="Release Gate Distribution"
                subtitle={`Scanned ${summary.totalIssues} open issue(s) in ${projectKey}`}
                height={240}
                showMarkLabels
              />
            ) : null}
          </Stack>
        </Box>
      ) : null}

      {/* Main Workspace Tabs */}
      <Tabs id="shipgate-tower-tabs">
        <TabList>
          <Tab>Release Queue ({summary?.totalIssues ?? 0})</Tab>
          <Tab>Release Gate Policy</Tab>
          <Tab>Audit Trail ({auditLog.length})</Tab>
        </TabList>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            {summary && summary.items.length > 0 ? (
              <DynamicTable
                head={queueHead}
                rows={queueRows}
                rowsPerPage={10}
                defaultSortKey="score"
                defaultSortOrder="ASC"
              />
            ) : (
              <EmptyState
                header="No open issues in scope"
                description="Create issues in this project or click 'Seed Demo Release Scenario' above to instantly test a realistic HOLD -> Fix -> SHIP release gate."
                primaryAction={
                  <Button appearance="primary" onClick={handleSeedDemo}>
                    Seed Demo Release Scenario
                  </Button>
                }
              />
            )}
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            {policyDraft ? (
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h3">Team Release Policy ({projectKey})</Heading>
                  <Text size="small">
                    All rules are enforced consistently across the Jira Issue Panel, Rovo Agent, Background Trigger, and Atlassian MCP tools.
                  </Text>

                  <Inline space="space.200">
                    <Box>
                      <Label labelFor="minShipScore">Minimum SHIP Score (50-100)</Label>
                      <Textfield
                        id="minShipScore"
                        value={String(policyDraft.minShipScore)}
                        onChange={(e: any) =>
                          setPolicyDraft({
                            ...policyDraft,
                            minShipScore: Number(e?.target?.value ?? 80),
                          })
                        }
                      />
                    </Box>
                    <Box>
                      <Label labelFor="minCautionScore">Minimum CAUTION Score (10-95)</Label>
                      <Textfield
                        id="minCautionScore"
                        value={String(policyDraft.minCautionScore)}
                        onChange={(e: any) =>
                          setPolicyDraft({
                            ...policyDraft,
                            minCautionScore: Number(e?.target?.value ?? 55),
                          })
                        }
                      />
                    </Box>
                  </Inline>

                  <Box>
                    <Label labelFor="requiredLabels">Required Release Labels (comma-separated, optional)</Label>
                    <Textfield
                      id="requiredLabels"
                      placeholder="e.g. qa-signed-off, security-reviewed"
                      value={labelsInput}
                      onChange={(e: any) => setLabelsInput(e?.target?.value ?? '')}
                    />
                  </Box>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="blockOnOpenBlocker"
                      isChecked={policyDraft.blockOnOpenBlocker}
                      onChange={() =>
                        setPolicyDraft({
                          ...policyDraft,
                          blockOnOpenBlocker: !policyDraft.blockOnOpenBlocker,
                        })
                      }
                    />
                    <Label labelFor="blockOnOpenBlocker">
                      Hard-HOLD whenever any linked blocking issue is still open
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="blockOnHighPriorityIncident"
                      isChecked={policyDraft.blockOnHighPriorityIncident}
                      onChange={() =>
                        setPolicyDraft({
                          ...policyDraft,
                          blockOnHighPriorityIncident: !policyDraft.blockOnHighPriorityIncident,
                        })
                      }
                    />
                    <Label labelFor="blockOnHighPriorityIncident">
                      Hard-HOLD when a High/Critical bug or incident is active in the same component
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="requireConfluenceRunbook"
                      isChecked={policyDraft.requireConfluenceRunbook}
                      onChange={() =>
                        setPolicyDraft({
                          ...policyDraft,
                          requireConfluenceRunbook: !policyDraft.requireConfluenceRunbook,
                        })
                      }
                    />
                    <Label labelFor="requireConfluenceRunbook">
                      Require a linked Confluence Release Runbook (FAIL instead of WARN when missing)
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="requireRollbackPlan"
                      isChecked={policyDraft.requireRollbackPlan}
                      onChange={() =>
                        setPolicyDraft({
                          ...policyDraft,
                          requireRollbackPlan: !policyDraft.requireRollbackPlan,
                        })
                      }
                    />
                    <Label labelFor="requireRollbackPlan">
                      Require Rollback / Mitigation section inside Confluence doc or issue spec
                    </Label>
                  </Inline>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="autoCommentOnHold"
                      isChecked={policyDraft.autoCommentOnHold}
                      onChange={() =>
                        setPolicyDraft({
                          ...policyDraft,
                          autoCommentOnHold: !policyDraft.autoCommentOnHold,
                        })
                      }
                    />
                    <Label labelFor="autoCommentOnHold">
                      Auto-post ShipGate warning comment if an issue transitions to Done while HOLD
                    </Label>
                  </Inline>

                  <Button
                    appearance="primary"
                    isDisabled={busy !== null}
                    onClick={handleSavePolicy}
                  >
                    {busy === 'policy' ? 'Saving Policy...' : 'Save Policy to Forge KVS'}
                  </Button>
                </Stack>
              </Box>
            ) : null}
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.100">
              {auditLog.length === 0 ? (
                <Text size="small">No audit events recorded yet for {projectKey}.</Text>
              ) : (
                auditLog.map((entry) => (
                  <Box key={entry.id} xcss={statBoxStyle}>
                    <Inline spread="space-between" alignBlock="center">
                      <Inline space="space.100" alignBlock="center">
                        <Lozenge appearance="inprogress">{entry.action.toUpperCase()}</Lozenge>
                        <Text weight="semibold">{entry.issueKey}</Text>
                        <Text size="small">{entry.summary}</Text>
                      </Inline>
                      <Text size="small">
                        {entry.actor} · {entry.timestamp.slice(0, 19).replace('T', ' ')} UTC
                      </Text>
                    </Inline>
                  </Box>
                ))
              )}
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectControlTowerApp />
  </React.StrictMode>
);

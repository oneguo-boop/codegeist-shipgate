import Resolver from '@forge/resolver';
import { ForgeJiraClient } from '../services/jiraClient';
import { ForgeConfluenceClient } from '../services/confluenceClient';
import { ForgeTeamworkGraphClient } from '../services/teamworkGraphClient';
import { ForgeStorageService } from '../services/storageService';
import { ReadinessOrchestrator } from '../services/readinessOrchestrator';
import type { TeamPolicy } from '../types/shipgate';

const orchestrator = new ReadinessOrchestrator({
  jira: new ForgeJiraClient(),
  confluence: new ForgeConfluenceClient(),
  teamworkGraph: new ForgeTeamworkGraphClient(),
  storage: new ForgeStorageService(),
});

const resolver = new Resolver();

resolver.define('getIssueReadiness', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  if (!issueKey) {
    throw new Error('Missing issueKey in request context.');
  }
  const cloudId = (context as any)?.cloudId as string | undefined;
  return orchestrator.evaluateIssue({
    issueKey,
    cloudId,
    source: 'panel',
    recordSnapshot: true,
  });
});

resolver.define('generateConfluenceBrief', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  if (!issueKey) {
    throw new Error('Missing issueKey.');
  }
  const cloudId = (context as any)?.cloudId as string | undefined;
  const preferredSpaceKey =
    typeof payload?.spaceKey === 'string' && payload.spaceKey.trim()
      ? payload.spaceKey.trim()
      : undefined;

  return orchestrator.generateAndLinkConfluenceBrief({
    issueKey,
    cloudId,
    preferredSpaceKey,
  });
});

resolver.define('postGateComment', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  if (!issueKey) {
    throw new Error('Missing issueKey.');
  }
  const cloudId = (context as any)?.cloudId as string | undefined;
  return orchestrator.postGateSummaryComment({ issueKey, cloudId });
});

resolver.define('recordWaiver', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  const reason = String(payload?.reason ?? '').trim();
  const expiresInHours =
    typeof payload?.expiresInHours === 'number' ? payload.expiresInHours : 72;
  const cloudId = (context as any)?.cloudId as string | undefined;

  return orchestrator.recordWaiver({
    issueKey,
    reason,
    expiresInHours,
    cloudId,
  });
});

resolver.define('clearWaiver', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  const cloudId = (context as any)?.cloudId as string | undefined;
  return orchestrator.clearWaiver(issueKey, cloudId);
});

resolver.define('scanProjectRelease', async ({ payload, context }) => {
  const projectKey = String(
    payload?.projectKey ?? (context as any)?.extension?.project?.key ?? ''
  ).trim();
  if (!projectKey) {
    throw new Error('Missing projectKey.');
  }
  const cloudId = (context as any)?.cloudId as string | undefined;
  const fixVersion =
    typeof payload?.fixVersion === 'string' && payload.fixVersion.trim()
      ? payload.fixVersion.trim()
      : undefined;
  const maxResults =
    typeof payload?.maxResults === 'number' ? payload.maxResults : 20;

  return orchestrator.scanProjectRelease({
    projectKey,
    cloudId,
    fixVersion,
    maxResults,
  });
});

resolver.define('updateProjectPolicy', async ({ payload, context }) => {
  const projectKey = String(
    payload?.projectKey ?? (context as any)?.extension?.project?.key ?? ''
  ).trim();
  if (!projectKey) {
    throw new Error('Missing projectKey.');
  }
  const policy = (payload?.policy ?? {}) as Partial<TeamPolicy>;
  return orchestrator.updatePolicy(projectKey, policy);
});

resolver.define('getProjectAuditLog', async ({ payload, context }) => {
  const projectKey = String(
    payload?.projectKey ?? (context as any)?.extension?.project?.key ?? ''
  ).trim();
  if (!projectKey) {
    return [];
  }
  return orchestrator.getAuditLog(projectKey);
});

resolver.define('seedDemoScenario', async ({ payload, context }) => {
  const projectKey = String(
    payload?.projectKey ?? (context as any)?.extension?.project?.key ?? ''
  ).trim();
  if (!projectKey) {
    throw new Error('Missing projectKey.');
  }
  return orchestrator.seedDemo(projectKey);
});

resolver.define('simulateRemediation', async ({ payload, context }) => {
  const issueKey = String(
    payload?.issueKey ?? (context as any)?.extension?.issue?.key ?? ''
  ).trim();
  if (!issueKey) {
    throw new Error('Missing issueKey.');
  }
  const cloudId = (context as any)?.cloudId as string | undefined;
  return orchestrator.simulateRemediation({
    issueKey,
    cloudId,
    assumptions: (payload?.assumptions ?? {}) as Record<string, boolean>,
  });
});

export const resolverHandler = resolver.getDefinitions();

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractConfluencePageId } from '../src/services/jiraClient';
import { buildAtlassianUserAri, buildJiraIssueAri } from '../src/services/teamworkGraphClient';
import { extractProjectKey } from '../src/services/readinessOrchestrator';
import { isHighPriority } from '../src/engine/evaluator';

describe('ShipGate utility & skill contract checks', () => {
  it('extracts Confluence page IDs from standard Cloud URLs', () => {
    expect(
      extractConfluencePageId('https://acme.atlassian.net/wiki/spaces/ENG/pages/987654321/Runbook')
    ).toBe('987654321');
    expect(
      extractConfluencePageId('https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=123456')
    ).toBe('123456');
    expect(extractConfluencePageId('https://github.com/org/repo/pull/42')).toBeUndefined();
  });

  it('constructs valid Atlassian Teamwork Graph ARIs', () => {
    expect(buildJiraIssueAri('cloud-abc', '10042')).toBe('ari:cloud:jira:cloud-abc:issue/10042');
    expect(buildAtlassianUserAri('712020:abc')).toBe('ari:cloud:identity::user/712020:abc');
  });

  it('extracts uppercase Jira project keys and classifies high priorities', () => {
    expect(extractProjectKey('ship-42')).toBe('SHIP');
    expect(extractProjectKey('ENG_CORE-9')).toBe('ENG_CORE');
    expect(isHighPriority('Highest')).toBe(true);
    expect(isHighPriority('P1')).toBe(true);
    expect(isHighPriority('Low')).toBe(false);
    expect(isHighPriority(undefined)).toBe(false);
  });

  it('ships valid rovo:skill SKILL.md frontmatter with name and description', () => {
    const skillPath = resolve(process.cwd(), 'skills/ship-readiness-audit/SKILL.md');
    const content = readFileSync(skillPath, 'utf8');
    expect(content.startsWith('---\n')).toBe(true);
    expect(content).toMatch(/^name:\s+ship-readiness-audit$/m);
    expect(content).toMatch(/^description:\s+.+$/m);
    expect(content).toContain('evaluate-ship-readiness');
    expect(content).toContain('query-issue-context-graph');
    expect(content).toContain('simulate-ship-remediation');
  });

  it('preserves Runs on Atlassian invariant (zero external egress) and wires all 6 MCP tools in manifest.yml', () => {
    const manifestPath = resolve(process.cwd(), 'manifest.yml');
    const manifest = readFileSync(manifestPath, 'utf8');
    expect(manifest).not.toMatch(/^\s*external:/m);
    expect(manifest).toContain('rovo:mcp:');
    expect(manifest).toContain('rovo:agent:');
    expect(manifest).toContain('rovo:skill:');
    for (const tool of [
      'evaluate-ship-readiness',
      'scan-release-readiness',
      'query-issue-context-graph',
      'simulate-ship-remediation',
      'get-shipgate-policy',
      'post-shipgate-report',
    ]) {
      expect(manifest).toContain(tool);
    }
  });
});

import api, { route } from '@forge/api';
import type {
  IncidentSummary,
  JiraIssueInput,
  LinkedIssueSummary,
  RemoteDocSummary,
} from '../types/shipgate';

export interface JiraServicePort {
  getCurrentUser(): Promise<{ accountId: string; displayName: string }>;
  fetchIssueInput(issueKey: string, options?: { useAppAuth?: boolean }): Promise<JiraIssueInput>;
  searchProjectIssueKeys(
    projectKey: string,
    options?: { fixVersion?: string; maxResults?: number }
  ): Promise<string[]>;
  postIssueComment(issueKey: string, adfBody: Record<string, unknown>, useAppAuth?: boolean): Promise<{ id: string }>;
  addRemoteLink(issueKey: string, title: string, url: string): Promise<void>;
  seedDemoScenario(projectKey: string): Promise<{
    featureKey: string;
    blockerKey: string;
    dependencyKey: string;
    message: string;
  }>;
}

const RESOLVED_CATEGORIES = new Set(['done']);
const BLOCKING_RELATIONS = new Set(['is blocked by', 'blocked by', 'depends on']);

function requester(useAppAuth?: boolean) {
  return useAppAuth ? api.asApp() : api.asUser();
}

function isConfluenceUrl(url: string): boolean {
  return /\/wiki\/|confluence/i.test(url);
}

export function extractConfluencePageId(url: string): string | undefined {
  const m =
    url.match(/\/pages\/(\d+)/i) ||
    url.match(/[?&]pageId=(\d+)/i) ||
    url.match(/\/wiki\/x\/([A-Za-z0-9_-]+)/i);
  if (m && /^\d+$/.test(m[1])) {
    return m[1];
  }
  return undefined;
}

function parseLinkedIssues(fields: Record<string, any>): LinkedIssueSummary[] {
  const results: LinkedIssueSummary[] = [];

  const issueLinks = Array.isArray(fields.issuelinks) ? fields.issuelinks : [];
  for (const link of issueLinks) {
    const typeName = String(link?.type?.name ?? '');
    if (link.inwardIssue) {
      const inward = link.inwardIssue;
      const relation = String(link?.type?.inward ?? typeName).toLowerCase();
      const statusCategoryKey = String(inward.fields?.status?.statusCategory?.key ?? 'indeterminate');
      const isBlocking =
        BLOCKING_RELATIONS.has(relation) ||
        (typeName.toLowerCase().includes('block') && relation.includes('blocked by'));
      results.push({
        key: String(inward.key),
        summary: String(inward.fields?.summary ?? ''),
        statusName: String(inward.fields?.status?.name ?? 'Unknown'),
        statusCategoryKey,
        priorityName: String(inward.fields?.priority?.name ?? 'Medium'),
        issueTypeName: String(inward.fields?.issuetype?.name ?? 'Task'),
        relation,
        isBlocking,
        isResolved: RESOLVED_CATEGORIES.has(statusCategoryKey.toLowerCase()),
      });
    }
    if (link.outwardIssue) {
      const outward = link.outwardIssue;
      const relation = String(link?.type?.outward ?? typeName).toLowerCase();
      const statusCategoryKey = String(outward.fields?.status?.statusCategory?.key ?? 'indeterminate');
      const isBlocking = BLOCKING_RELATIONS.has(relation);
      results.push({
        key: String(outward.key),
        summary: String(outward.fields?.summary ?? ''),
        statusName: String(outward.fields?.status?.name ?? 'Unknown'),
        statusCategoryKey,
        priorityName: String(outward.fields?.priority?.name ?? 'Medium'),
        issueTypeName: String(outward.fields?.issuetype?.name ?? 'Task'),
        relation,
        isBlocking,
        isResolved: RESOLVED_CATEGORIES.has(statusCategoryKey.toLowerCase()),
      });
    }
  }

  const subtasks = Array.isArray(fields.subtasks) ? fields.subtasks : [];
  for (const sub of subtasks) {
    const statusCategoryKey = String(sub.fields?.status?.statusCategory?.key ?? 'indeterminate');
    results.push({
      key: String(sub.key),
      summary: String(sub.fields?.summary ?? ''),
      statusName: String(sub.fields?.status?.name ?? 'Unknown'),
      statusCategoryKey,
      priorityName: String(sub.fields?.priority?.name ?? 'Medium'),
      issueTypeName: String(sub.fields?.issuetype?.name ?? 'Sub-task'),
      relation: 'subtask',
      isBlocking: false,
      isResolved: RESOLVED_CATEGORIES.has(statusCategoryKey.toLowerCase()),
    });
  }

  return results;
}

export class ForgeJiraClient implements JiraServicePort {
  async getCurrentUser(): Promise<{ accountId: string; displayName: string }> {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { accountId: 'unknown', displayName: 'Jira User' };
    }
    const data = await res.json();
    return {
      accountId: String(data.accountId ?? 'unknown'),
      displayName: String(data.displayName ?? 'Jira User'),
    };
  }

  async fetchIssueInput(
    issueKey: string,
    options?: { useAppAuth?: boolean }
  ): Promise<JiraIssueInput> {
    const req = requester(options?.useAppAuth);
    const fieldsParam =
      'summary,description,status,priority,issuetype,assignee,labels,components,fixVersions,duedate,updated,issuelinks,subtasks,project';

    const issueRes = await req.requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=${fieldsParam}`,
      { headers: { Accept: 'application/json' } }
    );

    if (!issueRes.ok) {
      const errText = await issueRes.text();
      throw new Error(`Jira issue lookup failed for ${issueKey} (${issueRes.status}): ${errText}`);
    }

    const issueData = await issueRes.json();
    const fields = issueData.fields ?? {};
    const projectKey = String(fields.project?.key ?? issueKey.split('-')[0]);
    const components: string[] = Array.isArray(fields.components)
      ? fields.components.map((c: any) => String(c.name)).filter(Boolean)
      : [];

    const [remoteDocs, recentRelatedIncidents] = await Promise.all([
      this.fetchRemoteLinks(issueKey, options?.useAppAuth),
      this.fetchRecentRelatedIncidents(projectKey, issueKey, components, options?.useAppAuth),
    ]);

    return {
      id: String(issueData.id ?? ''),
      key: String(issueData.key ?? issueKey),
      summary: String(fields.summary ?? ''),
      descriptionAdf: fields.description,
      statusName: String(fields.status?.name ?? 'Unknown'),
      statusCategoryKey: String(fields.status?.statusCategory?.key ?? 'indeterminate'),
      priorityName: String(fields.priority?.name ?? 'Medium'),
      issueTypeName: String(fields.issuetype?.name ?? 'Task'),
      assigneeAccountId: fields.assignee?.accountId ? String(fields.assignee.accountId) : undefined,
      assigneeDisplayName: fields.assignee?.displayName ? String(fields.assignee.displayName) : undefined,
      labels: Array.isArray(fields.labels) ? fields.labels.map(String) : [],
      components,
      fixVersions: Array.isArray(fields.fixVersions)
        ? fields.fixVersions.map((v: any) => String(v.name)).filter(Boolean)
        : [],
      dueDate: fields.duedate ? String(fields.duedate) : undefined,
      updated: fields.updated ? String(fields.updated) : undefined,
      linkedIssues: parseLinkedIssues(fields),
      remoteDocs,
      recentRelatedIncidents,
    };
  }

  private async fetchRemoteLinks(
    issueKey: string,
    useAppAuth?: boolean
  ): Promise<RemoteDocSummary[]> {
    try {
      const res = await requester(useAppAuth).requestJira(
        route`/rest/api/3/issue/${issueKey}/remotelink`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) return [];
      const raw = await res.json();
      if (!Array.isArray(raw)) return [];

      return raw
        .map((item: any) => {
          const url = String(item?.object?.url ?? '');
          const title = String(item?.object?.title ?? url);
          const isConf =
            isConfluenceUrl(url) ||
            String(item?.application?.type ?? '').toLowerCase().includes('confluence');
          return {
            title,
            url,
            isConfluence: isConf,
            pageId: isConf ? extractConfluencePageId(url) : undefined,
          };
        })
        .filter((d) => d.url.length > 0);
    } catch {
      return [];
    }
  }

  private async fetchRecentRelatedIncidents(
    projectKey: string,
    excludeIssueKey: string,
    components: string[],
    useAppAuth?: boolean
  ): Promise<IncidentSummary[]> {
    try {
      const safeProject = projectKey.replace(/[^A-Za-z0-9_]/g, '');
      const safeExclude = excludeIssueKey.replace(/[^A-Za-z0-9_-]/g, '');
      let jql = `project = "${safeProject}" AND issuetype in (Bug, Incident) AND statusCategory != Done AND updated >= -14d AND key != "${safeExclude}"`;
      if (components.length > 0) {
        const compList = components
          .slice(0, 3)
          .map((c) => `"${c.replace(/"/g, '')}"`)
          .join(', ');
        jql += ` AND component in (${compList})`;
      }
      jql += ' ORDER BY priority DESC, updated DESC';

      const res = await requester(useAppAuth).requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jql,
          maxResults: 10,
          fields: ['summary', 'status', 'priority', 'updated'],
        }),
      });

      if (!res.ok) return [];
      const data = await res.json();
      const issues = Array.isArray(data?.issues) ? data.issues : [];
      return issues.map((it: any) => ({
        key: String(it.key),
        summary: String(it.fields?.summary ?? ''),
        statusName: String(it.fields?.status?.name ?? 'Open'),
        priorityName: String(it.fields?.priority?.name ?? 'Medium'),
        updated: String(it.fields?.updated ?? ''),
      }));
    } catch {
      return [];
    }
  }

  async searchProjectIssueKeys(
    projectKey: string,
    options?: { fixVersion?: string; maxResults?: number }
  ): Promise<string[]> {
    const safeProject = projectKey.replace(/[^A-Za-z0-9_]/g, '');
    const maxResults = Math.max(1, Math.min(options?.maxResults ?? 20, 40));
    let jql = `project = "${safeProject}" AND statusCategory != Done`;
    if (options?.fixVersion && options.fixVersion.trim()) {
      const safeVer = options.fixVersion.trim().replace(/"/g, '');
      jql += ` AND fixVersion = "${safeVer}"`;
    }
    jql += ' ORDER BY updated DESC';

    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jql,
        maxResults,
        fields: ['summary'],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Jira JQL search failed (${res.status}): ${errText}`);
    }

    const data = await res.json();
    const issues = Array.isArray(data?.issues) ? data.issues : [];
    return issues.map((it: any) => String(it.key));
  }

  async postIssueComment(
    issueKey: string,
    adfBody: Record<string, unknown>,
    useAppAuth?: boolean
  ): Promise<{ id: string }> {
    const res = await requester(useAppAuth).requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ body: adfBody }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to post comment on ${issueKey} (${res.status}): ${errText}`);
    }

    const data = await res.json();
    return { id: String(data.id ?? '') };
  }

  async addRemoteLink(issueKey: string, title: string, url: string): Promise<void> {
    await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        object: {
          url,
          title,
        },
      }),
    });
  }

  async seedDemoScenario(projectKey: string): Promise<{
    featureKey: string;
    blockerKey: string;
    dependencyKey: string;
    message: string;
  }> {
    const user = await this.getCurrentUser();

    // Find available issue types in project
    const metaRes = await api
      .asUser()
      .requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, {
        headers: { Accept: 'application/json' },
      });

    let taskTypeName = 'Task';
    let bugTypeName = 'Task';
    if (metaRes.ok) {
      const meta = await metaRes.json();
      const types: Array<{ name: string; subtask?: boolean }> = Array.isArray(meta.issueTypes)
        ? meta.issueTypes
        : Array.isArray(meta.values)
          ? meta.values
          : [];
      const nonSubtasks = types.filter((t) => !t.subtask);
      const foundTask = nonSubtasks.find((t) => /^(story|task)$/i.test(t.name));
      const foundBug = nonSubtasks.find((t) => /^bug$/i.test(t.name));
      if (foundTask) taskTypeName = foundTask.name;
      else if (nonSubtasks[0]) taskTypeName = nonSubtasks[0].name;
      bugTypeName = foundBug ? foundBug.name : taskTypeName;
    }

    const createIssue = async (payload: Record<string, unknown>): Promise<string> => {
      const r = await api.asUser().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: payload }),
      });
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`Could not create demo issue (${r.status}): ${txt}`);
      }
      const d = await r.json();
      return String(d.key);
    };

    const makeDoc = (paragraphs: string[]) => ({
      type: 'doc',
      version: 1,
      content: paragraphs.map((p) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: p }],
      })),
    });

    const featureKey = await createIssue({
      project: { key: projectKey },
      issuetype: { name: taskTypeName },
      summary: '[ShipGate Demo] Launch v2.4 Checkout Webhook Retry Pipeline',
      assignee: user.accountId !== 'unknown' ? { accountId: user.accountId } : undefined,
      labels: ['release-candidate', 'shipgate-demo'],
      description: makeDoc([
        'Context: Adds exponential backoff and idempotency keys to checkout webhook delivery.',
        'Acceptance Criteria: Given a transient 503 response from partner endpoint, When retry worker executes, Then webhook retries up to 5 times without duplicate charges.',
        'Test Plan: Integration tests cover duplicate delivery, timeout backoff, and dead-letter queue alerts.',
        'Rollback Plan: Toggle feature flag checkout.webhook.retry.v2 off to revert immediately to synchronous dispatch.',
      ]),
    });

    const blockerKey = await createIssue({
      project: { key: projectKey },
      issuetype: { name: bugTypeName },
      summary: '[ShipGate Demo] P1 Blocker: Idempotency cache key misses tenant prefix under high load',
      labels: ['shipgate-demo', 'security'],
      description: makeDoc([
        'Critical regression discovered in staging load test: Redis idempotency cache omitted tenantId prefix.',
        'Must be fixed before shipping the Checkout Webhook Retry Pipeline.',
      ]),
    });

    const dependencyKey = await createIssue({
      project: { key: projectKey },
      issuetype: { name: taskTypeName },
      summary: '[ShipGate Demo] Provision dead-letter queue CloudWatch alarm',
      labels: ['shipgate-demo'],
      description: makeDoc([
        'Acceptance Criteria: Alert routes to on-call PagerDuty channel when DLQ depth > 25 messages.',
      ]),
    });

    // Link blockerKey -> blocks -> featureKey (best effort: link types may vary by site)
    try {
      await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: { name: 'Blocks' },
          inwardIssue: { key: blockerKey },
          outwardIssue: { key: featureKey },
        }),
      });
    } catch {
      // Some custom Jira sites rename the Blocks link type; demo issues are still created.
    }

    return {
      featureKey,
      blockerKey,
      dependencyKey,
      message: `Created demo release scenario: ${featureKey} (blocked by ${blockerKey}) + ${dependencyKey}. Open ${featureKey} to inspect ShipGate HOLD -> Resolve -> SHIP flow!`,
    };
  }
}

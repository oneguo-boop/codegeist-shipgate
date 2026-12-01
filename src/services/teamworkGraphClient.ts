import api from '@forge/api';
import type { TeamworkGraphSignal } from '../types/shipgate';

export interface TeamworkGraphPort {
  fetchIssueContext(params: {
    cloudId?: string;
    issueId: string;
    assigneeAccountId?: string;
    useAppAuth?: boolean;
  }): Promise<TeamworkGraphSignal>;
}

const JIRA_WORK_ITEM_QUERY = `
  query ShipGateJiraWorkItem($id: ID!) {
    jiraWorkItem(id: $id) {
      id
      key
      summary
      status {
        name
      }
      issueType {
        name
      }
      assignee {
        name
      }
    }
  }
`;

const ASSIGNEE_WORKLOAD_QUERY = `
  query ShipGateAssigneeWorkload($id: ID!) {
    atlassianUserAssignedJiraWorkItems(id: $id, first: 15) {
      nodes {
        issueKey
        title
      }
    }
  }
`;

export function buildJiraIssueAri(cloudId: string, issueId: string): string {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

export function buildAtlassianUserAri(accountId: string): string {
  return `ari:cloud:identity::user/${accountId}`;
}

export class ForgeTeamworkGraphClient implements TeamworkGraphPort {
  async fetchIssueContext(params: {
    cloudId?: string;
    issueId: string;
    assigneeAccountId?: string;
    useAppAuth?: boolean;
  }): Promise<TeamworkGraphSignal> {
    if (!params.cloudId || !params.issueId) {
      return {
        available: false,
        linkedObjectsCount: 0,
        assigneeActiveItemsCount: 0,
        connectedEntities: [],
        note: 'Cloud ID or Issue ID unavailable for Teamwork Graph ARI resolution.',
      };
    }

    const issueAri = buildJiraIssueAri(params.cloudId, params.issueId);
    const requester: any = params.useAppAuth ? api.asApp() : api.asUser();

    if (typeof requester?.requestTeamworkGraph !== 'function') {
      return {
        available: false,
        issueAri,
        linkedObjectsCount: 0,
        assigneeActiveItemsCount: 0,
        connectedEntities: [],
        note: 'Teamwork Graph client method unavailable in current runtime.',
      };
    }

    const connectedEntities: TeamworkGraphSignal['connectedEntities'] = [];
    let available = false;
    let assigneeActiveItemsCount = 0;

    try {
      const issueRes = await requester.requestTeamworkGraph(JIRA_WORK_ITEM_QUERY, {
        id: issueAri,
      });

      if (issueRes.ok) {
        const payload = await issueRes.json();
        const item = payload?.data?.jiraWorkItem;
        if (item) {
          available = true;
          connectedEntities.push({
            type: 'JiraWorkItem',
            key: item.key ? String(item.key) : undefined,
            title: String(item.summary ?? item.key ?? 'Jira Work Item'),
            status: item.status?.name ? String(item.status.name) : undefined,
          });
        }
      }
    } catch {
      // Soft fallback: TWG scopes or index may not be active on a fresh sandbox.
    }

    if (params.assigneeAccountId) {
      try {
        const userAri = buildAtlassianUserAri(params.assigneeAccountId);
        const workloadRes = await requester.requestTeamworkGraph(ASSIGNEE_WORKLOAD_QUERY, {
          id: userAri,
        });

        if (workloadRes.ok) {
          const payload = await workloadRes.json();
          const nodes = payload?.data?.atlassianUserAssignedJiraWorkItems?.nodes;
          if (Array.isArray(nodes)) {
            available = true;
            assigneeActiveItemsCount = nodes.length;
            for (const n of nodes.slice(0, 5)) {
              connectedEntities.push({
                type: 'AssignedWorkItem',
                key: n.issueKey ? String(n.issueKey) : undefined,
                title: String(n.title ?? n.issueKey ?? 'Assigned Work Item'),
              });
            }
          }
        }
      } catch {
        // Degrade smoothly if assignee workload traversal is restricted.
      }
    }

    return {
      available,
      issueAri,
      linkedObjectsCount: connectedEntities.length,
      assigneeActiveItemsCount,
      connectedEntities,
      note: available
        ? `Queried Atlassian Teamwork Graph for ${issueAri}.`
        : 'Teamwork Graph returned empty or requires org-level Teamwork Graph indexing on this site; Jira + Confluence direct signals remain active.',
    };
  }
}

export type GateVerdict = 'SHIP' | 'CAUTION' | 'HOLD';

export type CheckStatus = 'PASS' | 'WARN' | 'FAIL';

export type CheckId =
  | 'blockers'
  | 'spec_completeness'
  | 'confluence_runbook'
  | 'teamwork_graph'
  | 'incident_risk'
  | 'team_policy';

export interface ShipGateCheck {
  id: CheckId;
  title: string;
  status: CheckStatus;
  score: number; // 0..maxScore
  maxScore: number;
  summary: string;
  details: string[];
  remediation?: string;
}

export interface LinkedIssueSummary {
  key: string;
  summary: string;
  statusName: string;
  statusCategoryKey: string; // 'new' | 'indeterminate' | 'done'
  priorityName: string;
  issueTypeName: string;
  relation: string; // e.g. 'is blocked by', 'blocks', 'subtask', 'relates to'
  isBlocking: boolean;
  isResolved: boolean;
}

export interface RemoteDocSummary {
  title: string;
  url: string;
  isConfluence: boolean;
  pageId?: string;
  hasRollbackSection?: boolean;
  hasTestPlanSection?: boolean;
  lastUpdated?: string;
  ageDays?: number;
}

export interface TeamworkGraphSignal {
  available: boolean;
  issueAri?: string;
  linkedObjectsCount: number;
  assigneeActiveItemsCount: number;
  connectedEntities: Array<{
    type: string;
    title: string;
    key?: string;
    status?: string;
  }>;
  note?: string;
}

export interface IncidentSummary {
  key: string;
  summary: string;
  statusName: string;
  priorityName: string;
  updated: string;
}

export interface ReleaseWaiver {
  id: string;
  issueKey: string;
  approvedByAccountId: string;
  approvedByName: string;
  reason: string;
  createdAt: string;
  expiresAt?: string;
}

export interface ScoreSnapshot {
  timestamp: string;
  score: number;
  verdict: GateVerdict;
  source: 'panel' | 'trigger' | 'mcp' | 'rovo' | 'tower';
  actor?: string;
}

export interface TeamPolicy {
  minShipScore: number; // default 80
  minCautionScore: number; // default 55
  blockOnOpenBlocker: boolean; // default true
  blockOnHighPriorityIncident: boolean; // default true
  requireConfluenceRunbook: boolean; // default false (if true, missing runbook -> FAIL; else WARN)
  requireRollbackPlan: boolean; // default true (checks runbook text when Confluence page exists)
  requireAssignee: boolean; // default true
  requireAcceptanceCriteria: boolean; // default true
  requiredLabels: string[]; // optional labels every releasable issue must carry
  staleDocThresholdDays: number; // default 90
  autoCommentOnHold: boolean; // default false (opt-in to avoid noisy Jira threads)
}

export interface JiraIssueInput {
  id: string;
  key: string;
  summary: string;
  descriptionAdf?: unknown;
  statusName: string;
  statusCategoryKey: string;
  priorityName: string;
  issueTypeName: string;
  assigneeAccountId?: string;
  assigneeDisplayName?: string;
  labels: string[];
  components: string[];
  fixVersions: string[];
  dueDate?: string;
  updated?: string;
  linkedIssues: LinkedIssueSummary[];
  remoteDocs: RemoteDocSummary[];
  recentRelatedIncidents: IncidentSummary[];
}

export interface ShipGateReport {
  issueKey: string;
  issueSummary: string;
  issueStatus: string;
  issuePriority: string;
  issueType: string;
  assigneeName: string | null;
  fixVersions: string[];
  evaluatedAt: string;
  score: number; // 0..100
  rawVerdict: GateVerdict;
  effectiveVerdict: GateVerdict; // may be elevated from CAUTION to SHIP when active waiver exists
  waiver: ReleaseWaiver | null;
  checks: ShipGateCheck[];
  openBlockers: LinkedIssueSummary[];
  confluenceDocs: RemoteDocSummary[];
  teamworkGraph: TeamworkGraphSignal;
  recentIncidents: IncidentSummary[];
  recommendedActions: string[];
  history: ScoreSnapshot[];
  policyUsed: TeamPolicy;
}

export interface ProjectReleaseSummary {
  projectKey: string;
  evaluatedAt: string;
  totalIssues: number;
  shipCount: number;
  cautionCount: number;
  holdCount: number;
  averageScore: number;
  releaseVerdict: GateVerdict;
  items: Array<{
    issueKey: string;
    summary: string;
    status: string;
    priority: string;
    issueType: string;
    assigneeName: string | null;
    fixVersions: string[];
    score: number;
    effectiveVerdict: GateVerdict;
    openBlockersCount: number;
    hasConfluenceDoc: boolean;
    hasWaiver: boolean;
    topRisk: string;
  }>;
  policy: TeamPolicy;
}

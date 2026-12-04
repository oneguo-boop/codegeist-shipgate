import type { TeamPolicy } from '../types/shipgate';

export const DEFAULT_TEAM_POLICY: TeamPolicy = {
  minShipScore: 80,
  minCautionScore: 55,
  blockOnOpenBlocker: true,
  blockOnHighPriorityIncident: true,
  requireConfluenceRunbook: false,
  requireRollbackPlan: true,
  requireAssignee: true,
  requireAcceptanceCriteria: true,
  requiredLabels: [],
  staleDocThresholdDays: 90,
  autoCommentOnHold: false,
};

export type PolicyPresetId = 'balanced' | 'strict_enterprise' | 'fast_canary';

export interface PolicyPreset {
  id: PolicyPresetId;
  name: string;
  description: string;
  policy: TeamPolicy;
}

export const POLICY_PRESETS: Record<PolicyPresetId, PolicyPreset> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced Engineering',
    description: 'Hard-blocks open blockers & P1 incidents, recommends Confluence runbooks (SHIP >= 80).',
    policy: { ...DEFAULT_TEAM_POLICY, requiredLabels: [] },
  },
  strict_enterprise: {
    id: 'strict_enterprise',
    name: 'Strict Production / SOC2',
    description: 'Mandates linked Confluence rollback runbooks, qa-signed-off label, auto-HOLD alerts (SHIP >= 88).',
    policy: {
      minShipScore: 88,
      minCautionScore: 65,
      blockOnOpenBlocker: true,
      blockOnHighPriorityIncident: true,
      requireConfluenceRunbook: true,
      requireRollbackPlan: true,
      requireAssignee: true,
      requireAcceptanceCriteria: true,
      requiredLabels: ['qa-signed-off'],
      staleDocThresholdDays: 45,
      autoCommentOnHold: true,
    },
  },
  fast_canary: {
    id: 'fast_canary',
    name: 'Fast Canary / Feature-Flagged',
    description: 'Blocks open blockers only; lightweight docs & lower ship bar for progressive rollouts (SHIP >= 72).',
    policy: {
      minShipScore: 72,
      minCautionScore: 45,
      blockOnOpenBlocker: true,
      blockOnHighPriorityIncident: false,
      requireConfluenceRunbook: false,
      requireRollbackPlan: false,
      requireAssignee: true,
      requireAcceptanceCriteria: false,
      requiredLabels: [],
      staleDocThresholdDays: 180,
      autoCommentOnHold: false,
    },
  },
};

export function getPolicyPreset(id: PolicyPresetId): TeamPolicy {
  const preset = POLICY_PRESETS[id] ?? POLICY_PRESETS.balanced;
  return normalizePolicy(preset.policy);
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizePolicy(input?: Partial<TeamPolicy> | null): TeamPolicy {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_TEAM_POLICY, requiredLabels: [] };
  }

  const minShipScore = clampInt(input.minShipScore, DEFAULT_TEAM_POLICY.minShipScore, 50, 100);
  const rawCaution = clampInt(input.minCautionScore, DEFAULT_TEAM_POLICY.minCautionScore, 10, 95);
  const minCautionScore = Math.min(rawCaution, minShipScore - 5);

  const requiredLabels = Array.isArray(input.requiredLabels)
    ? Array.from(
        new Set(
          input.requiredLabels
            .map((l) => (typeof l === 'string' ? l.trim() : ''))
            .filter((l) => l.length > 0 && l.length <= 64)
        )
      )
    : [];

  return {
    minShipScore,
    minCautionScore,
    blockOnOpenBlocker:
      typeof input.blockOnOpenBlocker === 'boolean'
        ? input.blockOnOpenBlocker
        : DEFAULT_TEAM_POLICY.blockOnOpenBlocker,
    blockOnHighPriorityIncident:
      typeof input.blockOnHighPriorityIncident === 'boolean'
        ? input.blockOnHighPriorityIncident
        : DEFAULT_TEAM_POLICY.blockOnHighPriorityIncident,
    requireConfluenceRunbook:
      typeof input.requireConfluenceRunbook === 'boolean'
        ? input.requireConfluenceRunbook
        : DEFAULT_TEAM_POLICY.requireConfluenceRunbook,
    requireRollbackPlan:
      typeof input.requireRollbackPlan === 'boolean'
        ? input.requireRollbackPlan
        : DEFAULT_TEAM_POLICY.requireRollbackPlan,
    requireAssignee:
      typeof input.requireAssignee === 'boolean'
        ? input.requireAssignee
        : DEFAULT_TEAM_POLICY.requireAssignee,
    requireAcceptanceCriteria:
      typeof input.requireAcceptanceCriteria === 'boolean'
        ? input.requireAcceptanceCriteria
        : DEFAULT_TEAM_POLICY.requireAcceptanceCriteria,
    requiredLabels,
    staleDocThresholdDays: clampInt(
      input.staleDocThresholdDays,
      DEFAULT_TEAM_POLICY.staleDocThresholdDays,
      7,
      365
    ),
    autoCommentOnHold:
      typeof input.autoCommentOnHold === 'boolean'
        ? input.autoCommentOnHold
        : DEFAULT_TEAM_POLICY.autoCommentOnHold,
  };
}

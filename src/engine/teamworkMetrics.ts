import type { WorkloadRiskTier } from '../types/shipgate';

export function extractProjectKeysFromEntities(
  keys: Array<string | undefined>
): string[] {
  const set = new Set<string>();
  for (const raw of keys) {
    if (!raw) continue;
    const match = raw.trim().match(/^([A-Za-z][A-Za-z0-9_]{1,15})-\d+$/);
    if (match) {
      set.add(match[1].toUpperCase());
    }
  }
  return Array.from(set).sort();
}

export function classifyWorkloadRisk(
  activeItemsCount: number,
  crossProjectSpread: number
): WorkloadRiskTier {
  if (activeItemsCount >= 10 || (activeItemsCount >= 7 && crossProjectSpread >= 4)) {
    return 'OVERLOADED';
  }
  if (activeItemsCount >= 6 || crossProjectSpread >= 3) {
    return 'ELEVATED';
  }
  return 'HEALTHY';
}

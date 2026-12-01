import { kvs } from '@forge/kvs';
import type { ReleaseWaiver, ScoreSnapshot, TeamPolicy } from '../types/shipgate';
import { DEFAULT_TEAM_POLICY, normalizePolicy } from '../engine/policy';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  projectKey: string;
  issueKey: string;
  action: 'evaluate' | 'waiver' | 'brief_created' | 'comment_posted' | 'policy_updated' | 'demo_seeded';
  summary: string;
  actor: string;
}

export interface StorageServicePort {
  getPolicy(projectKey: string): Promise<TeamPolicy>;
  savePolicy(projectKey: string, partial: Partial<TeamPolicy>): Promise<TeamPolicy>;
  getHistory(issueKey: string): Promise<ScoreSnapshot[]>;
  appendHistory(issueKey: string, snapshot: ScoreSnapshot): Promise<ScoreSnapshot[]>;
  getWaiver(issueKey: string): Promise<ReleaseWaiver | null>;
  saveWaiver(waiver: ReleaseWaiver): Promise<void>;
  clearWaiver(issueKey: string): Promise<void>;
  getAuditLog(projectKey: string): Promise<AuditLogEntry[]>;
  appendAuditLog(entry: AuditLogEntry): Promise<void>;
}

const sanitizeKey = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96);

export class ForgeStorageService implements StorageServicePort {
  async getPolicy(projectKey: string): Promise<TeamPolicy> {
    try {
      const saved = await kvs.get<Partial<TeamPolicy>>(`policy:${sanitizeKey(projectKey)}`);
      return normalizePolicy(saved);
    } catch {
      return { ...DEFAULT_TEAM_POLICY, requiredLabels: [] };
    }
  }

  async savePolicy(projectKey: string, partial: Partial<TeamPolicy>): Promise<TeamPolicy> {
    const existing = await this.getPolicy(projectKey);
    const merged = normalizePolicy({ ...existing, ...partial });
    await kvs.set(`policy:${sanitizeKey(projectKey)}`, merged);
    return merged;
  }

  async getHistory(issueKey: string): Promise<ScoreSnapshot[]> {
    try {
      const items = await kvs.get<ScoreSnapshot[]>(`history:${sanitizeKey(issueKey)}`);
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  }

  async appendHistory(issueKey: string, snapshot: ScoreSnapshot): Promise<ScoreSnapshot[]> {
    const existing = await this.getHistory(issueKey);
    const last = existing[existing.length - 1];
    // Avoid spamming duplicate identical consecutive readings within 60 seconds
    if (
      last &&
      last.score === snapshot.score &&
      last.verdict === snapshot.verdict &&
      Math.abs(Date.parse(snapshot.timestamp) - Date.parse(last.timestamp)) < 60_000
    ) {
      return existing;
    }
    const updated = [...existing, snapshot].slice(-20);
    try {
      await kvs.set(`history:${sanitizeKey(issueKey)}`, updated);
    } catch {
      // Storage failure should never block readiness evaluation
    }
    return updated;
  }

  async getWaiver(issueKey: string): Promise<ReleaseWaiver | null> {
    try {
      const waiver = await kvs.get<ReleaseWaiver>(`waiver:${sanitizeKey(issueKey)}`);
      return waiver ?? null;
    } catch {
      return null;
    }
  }

  async saveWaiver(waiver: ReleaseWaiver): Promise<void> {
    await kvs.set(`waiver:${sanitizeKey(waiver.issueKey)}`, waiver);
  }

  async clearWaiver(issueKey: string): Promise<void> {
    await kvs.delete(`waiver:${sanitizeKey(issueKey)}`);
  }

  async getAuditLog(projectKey: string): Promise<AuditLogEntry[]> {
    try {
      const logs = await kvs.get<AuditLogEntry[]>(`audit:${sanitizeKey(projectKey)}`);
      return Array.isArray(logs) ? logs : [];
    } catch {
      return [];
    }
  }

  async appendAuditLog(entry: AuditLogEntry): Promise<void> {
    try {
      const existing = await this.getAuditLog(entry.projectKey);
      const updated = [entry, ...existing].slice(0, 40);
      await kvs.set(`audit:${sanitizeKey(entry.projectKey)}`, updated);
    } catch {
      // Non-blocking audit logging
    }
  }
}

import api, { route } from '@forge/api';
import type { RemoteDocSummary, ShipGateReport } from '../types/shipgate';
import { buildConfluenceReleaseBriefStorage } from '../engine/confluenceBrief';

export interface ConfluenceServicePort {
  enrichConfluenceDocs(docs: RemoteDocSummary[], useAppAuth?: boolean): Promise<RemoteDocSummary[]>;
  createReleaseBriefPage(
    report: ShipGateReport,
    preferredSpaceKey?: string
  ): Promise<{ pageId: string; title: string; webUrl: string }>;
}

const ROLLBACK_REGEX = /rollback|roll\s*back|revert|feature\s*flag|kill\s*switch|backout|mitigation|回滚/i;
const TEST_PLAN_REGEX = /test\s*plan|verification|qa\s*plan|staging|canary|smoke\s*test|integration\s*test|测试计划/i;

export class ForgeConfluenceClient implements ConfluenceServicePort {
  async enrichConfluenceDocs(
    docs: RemoteDocSummary[],
    useAppAuth?: boolean
  ): Promise<RemoteDocSummary[]> {
    const req = useAppAuth ? api.asApp() : api.asUser();
    const enriched: RemoteDocSummary[] = [];

    for (const doc of docs) {
      if (!doc.isConfluence || !doc.pageId) {
        enriched.push(doc);
        continue;
      }

      try {
        const res = await req.requestConfluence(
          route`/wiki/api/v2/pages/${doc.pageId}?body-format=storage`,
          { headers: { Accept: 'application/json' } }
        );

        if (!res.ok) {
          enriched.push(doc);
          continue;
        }

        const page = await res.json();
        const bodyValue = String(page?.body?.storage?.value ?? '');
        const lastUpdated = page?.version?.createdAt
          ? String(page.version.createdAt)
          : undefined;
        const ageDays = lastUpdated
          ? Math.max(0, Math.floor((Date.now() - Date.parse(lastUpdated)) / 86_400_000))
          : undefined;

        enriched.push({
          ...doc,
          title: page?.title ? String(page.title) : doc.title,
          hasRollbackSection: ROLLBACK_REGEX.test(bodyValue),
          hasTestPlanSection: TEST_PLAN_REGEX.test(bodyValue),
          lastUpdated,
          ageDays: Number.isFinite(ageDays) ? ageDays : undefined,
        });
      } catch {
        // Confluence may not be installed on Jira-only sites; degrade cleanly.
        enriched.push(doc);
      }
    }

    return enriched;
  }

  async createReleaseBriefPage(
    report: ShipGateReport,
    preferredSpaceKey?: string
  ): Promise<{ pageId: string; title: string; webUrl: string }> {
    const spacesRes = await api
      .asUser()
      .requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
        headers: { Accept: 'application/json' },
      });

    if (!spacesRes.ok) {
      const errText = await spacesRes.text();
      throw new Error(
        `Confluence is unavailable or not installed on this site (${spacesRes.status}): ${errText}`
      );
    }

    const spacesData = await spacesRes.json();
    const spaces: Array<{ id: string; key: string; name: string; type?: string }> = Array.isArray(
      spacesData?.results
    )
      ? spacesData.results
      : [];

    if (spaces.length === 0) {
      throw new Error('No accessible Confluence spaces found for the current user.');
    }

    const chosen =
      (preferredSpaceKey
        ? spaces.find((s) => s.key.toLowerCase() === preferredSpaceKey.toLowerCase())
        : undefined) ??
      spaces.find((s) => s.type === 'global') ??
      spaces[0];

    const { title, storageHtml } = buildConfluenceReleaseBriefStorage(report);

    const createRes = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spaceId: String(chosen.id),
        status: 'current',
        title,
        body: {
          representation: 'storage',
          value: storageHtml,
        },
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(`Failed to create Confluence Release Brief (${createRes.status}): ${errText}`);
    }

    const created = await createRes.json();
    const base = String(created?._links?.base ?? '');
    const webui = String(created?._links?.webui ?? '');
    const webUrl = base && webui ? `${base}${webui}` : webui || `/wiki/spaces/${chosen.key}/pages/${created.id}`;

    return {
      pageId: String(created.id),
      title: String(created.title ?? title),
      webUrl,
    };
  }
}

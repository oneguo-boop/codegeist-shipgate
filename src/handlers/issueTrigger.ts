import { ForgeJiraClient } from '../services/jiraClient';
import { ForgeConfluenceClient } from '../services/confluenceClient';
import { ForgeTeamworkGraphClient } from '../services/teamworkGraphClient';
import { ForgeStorageService } from '../services/storageService';
import { ReadinessOrchestrator } from '../services/readinessOrchestrator';

const orchestrator = new ReadinessOrchestrator({
  jira: new ForgeJiraClient(),
  confluence: new ForgeConfluenceClient(),
  teamworkGraph: new ForgeTeamworkGraphClient(),
  storage: new ForgeStorageService(),
});

/**
 * Background Jira Trigger (`avi:jira:updated:issue`):
 * Automatically re-evaluates ShipGate confidence when an issue is updated,
 * records drift history in Forge KVS, and optionally posts an automated HOLD alert
 * if the team enabled `autoCommentOnHold` in their project policy and the issue
 * transitioned into a Done/Release status while still HOLD.
 */
export async function handleIssueUpdatedTrigger(event: any, context: any): Promise<void> {
  const issueKey: string | undefined = event?.issue?.key;
  if (!issueKey) return;

  const cloudId: string | undefined = context?.cloudId;

  try {
    const report = await orchestrator.evaluateIssue({
      issueKey,
      cloudId,
      source: 'trigger',
      useAppAuth: true,
      recordSnapshot: true,
    });

    // Check if status changed to a Done/Release category while gate verdict is HOLD
    const changelogItems: Array<{ field?: string; toString?: string }> =
      Array.isArray(event?.changelog?.items) ? event.changelog.items : [];
    const statusChanged = changelogItems.some((item) => item.field === 'status');
    const isReleaseLikeStatus = /done|ready for release|released|deploy|ship/i.test(
      report.issueStatus
    );

    if (
      statusChanged &&
      isReleaseLikeStatus &&
      report.effectiveVerdict === 'HOLD' &&
      report.policyUsed.autoCommentOnHold
    ) {
      await orchestrator.postGateSummaryComment({
        issueKey,
        cloudId,
        useAppAuth: true,
      });
    }
  } catch (err) {
    console.error(`[ShipGate trigger] failed evaluating ${issueKey}:`, err);
  }
}

import type { ShipGateReport } from '../types/shipgate';

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a valid Confluence Cloud Storage Format (XHTML) Release Readiness & Rollback Brief
 * suitable for `POST /wiki/api/v2/pages` with `body.representation = "storage"`.
 */
export function buildConfluenceReleaseBriefStorage(report: ShipGateReport): {
  title: string;
  storageHtml: string;
} {
  const title = `Release Readiness Brief — ${report.issueKey}: ${report.issueSummary}`.slice(0, 240);

  const verdictColor =
    report.effectiveVerdict === 'SHIP'
      ? 'Green'
      : report.effectiveVerdict === 'CAUTION'
        ? 'Yellow'
        : 'Red';

  const checkRows = report.checks
    .map(
      (c) =>
        `<tr>` +
        `<td><strong>${escapeXml(c.title)}</strong></td>` +
        `<td>${escapeXml(c.status)} (${c.score}/${c.maxScore})</td>` +
        `<td>${escapeXml(c.summary)}</td>` +
        `</tr>`
    )
    .join('');

  const blockersBlock =
    report.openBlockers.length === 0
      ? '<p>No open blocking issues detected at evaluation time.</p>'
      : `<ul>${report.openBlockers
          .map(
            (b) =>
              `<li><strong>${escapeXml(b.key)}</strong> [${escapeXml(b.statusName)} / ${escapeXml(
                b.priorityName
              )}] — ${escapeXml(b.summary)}</li>`
          )
          .join('')}</ul>`;

  const actionsBlock =
    report.remediationPlan?.minimumPathToShip?.length > 0
      ? `<ol>${report.remediationPlan.minimumPathToShip
          .map(
            (s) =>
              `<li><strong>${escapeXml(s.title)}</strong> — Projected confidence: ${s.scoreBefore} &rarr; <strong>${s.scoreAfter}/100</strong> (+${s.delta} pts, verdict: ${escapeXml(s.verdictAfter)})</li>`
          )
          .join('')}</ol>`
      : report.recommendedActions.length === 0
        ? '<p>All readiness gates passed. Proceed with standard progressive rollout.</p>'
        : `<ul>${report.recommendedActions.map((a) => `<li>${escapeXml(a)}</li>`).join('')}</ul>`;

  const storageHtml = [
    `<ac:structured-macro ac:name="info"><ac:rich-text-body>`,
    `<p><strong>ShipGate Release Readiness Verdict:</strong> `,
    `<ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${verdictColor}</ac:parameter>`,
    `<ac:parameter ac:name="title">${escapeXml(report.effectiveVerdict)} (${report.score}/100)</ac:parameter></ac:structured-macro>`,
    ` — Generated for <strong>${escapeXml(report.issueKey)}</strong> at ${escapeXml(report.evaluatedAt)}.</p>`,
    `</ac:rich-text-body></ac:structured-macro>`,

    `<h2>1. Release Context Summary</h2>`,
    `<table><tbody>`,
    `<tr><th>Jira Issue</th><td>${escapeXml(report.issueKey)} — ${escapeXml(report.issueSummary)}</td></tr>`,
    `<tr><th>Status / Priority</th><td>${escapeXml(report.issueStatus)} / ${escapeXml(report.issuePriority)}</td></tr>`,
    `<tr><th>Release Owner</th><td>${escapeXml(report.assigneeName ?? 'Unassigned')}</td></tr>`,
    `<tr><th>Target Fix Version(s)</th><td>${escapeXml(report.fixVersions.join(', ') || 'Unspecified')}</td></tr>`,
    `<tr><th>Teamwork Graph Linked Objects</th><td>${report.teamworkGraph.linkedObjectsCount}</td></tr>`,
    `</tbody></table>`,

    `<h2>2. Automated Context Gate Checks</h2>`,
    `<table><thead><tr><th>Check</th><th>Status &amp; Score</th><th>Summary</th></tr></thead>`,
    `<tbody>${checkRows}</tbody></table>`,

    `<h2>3. Open Blockers &amp; Dependencies</h2>`,
    blockersBlock,

    `<h2>4. Test Plan &amp; Verification</h2>`,
    `<ul>`,
    `<li>Verify automated unit &amp; integration test suite passes on release candidate commit.</li>`,
    `<li>Validate acceptance criteria for ${escapeXml(report.issueKey)} in staging environment.</li>`,
    `<li>Monitor error rates, latency p95, and logs for 30 minutes post-deploy.</li>`,
    `</ul>`,

    `<h2>5. Rollback Plan &amp; Mitigation</h2>`,
    `<ul>`,
    `<li><strong>Feature Flag / Kill Switch:</strong> Disable feature toggle immediately if error budget degrades.</li>`,
    `<li><strong>Deployment Rollback:</strong> Revert to previous known-good release artifact if regression persists &gt; 5 minutes.</li>`,
    `<li><strong>Incident Escalation:</strong> Page release owner (${escapeXml(report.assigneeName ?? 'TBD')}) and link incident ticket to ${escapeXml(report.issueKey)}.</li>`,
    `</ul>`,

    `<h2>6. Recommended Actions Before Ship</h2>`,
    actionsBlock,
  ].join('\n');

  return { title, storageHtml };
}

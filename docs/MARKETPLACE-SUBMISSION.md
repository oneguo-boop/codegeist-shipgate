# Atlassian Marketplace Submission Kit — ShipGate (Codegeist 2026 Bonus Track: Best Marketplace Published App — $1,500 × 6 Winners)

> **Why submit to Marketplace?** Codegeist 2026 awards **$1,500 to 6 winners** in the *Best Marketplace Published App* bonus track, and the official rules explicitly accept **either a published listing link OR a submitted Marketplace review ticket (`AMKT-XXXXX`)** before the December 22, 2026 deadline!

---

## Pre-Submission Checklist

1. **Forge Production Deployment & Sharing Enabled**:
   ```bash
   cd /home/ubuntu/谷歌扩展/codegeist-shipgate
   npx forge login
   npx forge register "ShipGate"
   npx forge deploy -e production
   npx forge install -e production   # verify live on your own Atlassian Developer site
   ```
   Then open **Atlassian Developer Console** (`https://developer.atlassian.com/console/myapps/`) → select **ShipGate** → **Distribution** → toggle **Sharing** to **Enabled** (fill Privacy Policy URL, Terms URL, Support URL below) so both Devpost judges AND Marketplace reviewers can install it!

2. **Microsite URLs (Deploy `docs/web/index.html` to `lukaslabs.top/shipgate`)**:
   - **App Homepage / Docs**: `https://lukaslabs.top/shipgate/`
   - **Privacy Policy**: `https://lukaslabs.top/shipgate/#privacy`
   - **Terms of Use / EULA**: `https://lukaslabs.top/shipgate/#terms`
   - **Support Email / Portal**: `support@lukaslabs.top` / `https://lukaslabs.top/shipgate/#support`

3. **App Assets**:
   - Logo (SVG ready at `assets/shipgate-icon.svg`; export 512×512 PNG for Marketplace icon upload)
   - Capture 3 clean 1840×900 screenshots from your live Jira site after running **Seed Demo Release Scenario**:
     1. *Screenshot 1*: Jira Issue Panel showing 6-Pillar Confidence Score (`HOLD` / `SHIP`) + Quick Actions
     2. *Screenshot 2*: ShipGate Release Control Tower with `DonutChart`, KPI bar, and Risk Queue
     3. *Screenshot 3*: Rovo Commander Agent & Confluence Release Readiness Brief

---

## Ready-to-Paste Marketplace Listing Fields

- **App Name**: `ShipGate — Release Confidence & MCP Gate`
- **Summary (max 160 chars)**: `Context-aware release confidence engine for Jira, Confluence, Teamwork Graph, Rovo Agents, and Atlassian MCP. Runs 100% on Atlassian Forge.`
- **Pricing**: `Free` (fastest Marketplace review & zero billing setup delay)
- **Categories**: `Project management`, `DevOps`, `AI & Automation`, `Release management`
- **Runs on Atlassian Verification**:
  - External compute: **None** (100% Forge serverless runtime)
  - External storage: **None** (100% Forge KVS)
  - External egress / third-party APIs: **None** (`permissions.external` not declared)
  - Personal data stored outside Atlassian: **None**
  - Data residency: **Inherits host Atlassian product data residency automatically**

### 3 Highlight Cards (Marketplace Overview)
1. **6-Pillar Deterministic Release Confidence**: Automatically scores Jira issues (0–100) across open blockers, ADF acceptance criteria, Confluence rollback runbooks, Teamwork Graph workload signals, recent component incidents, and custom team policies.
2. **Rovo Agent, Rovo Skill & Atlassian MCP Server**: Ask ShipGate Commander in Rovo Chat or connect Claude Code / Cursor via `rovo:mcp` so AI coding agents verify release gates before merging or deploying.
3. **100% Runs on Atlassian — Zero External Egress**: Built natively on Forge UI Kit 2 and Forge KVS with configurable release policies, 72-hour auditable waivers, one-click Confluence Release Briefs, and automated score drift tracking.

---

## After Submitting on Marketplace Partner Portal
1. Go to `https://marketplace.atlassian.com/manage/vendors` → **Create new app** → select your Forge app **ShipGate**.
2. Fill the fields above, attach the 3 screenshots + icon, and click **Submit for review**.
3. Copy the resulting **Marketplace Approval Ticket ID (`AMKT-...`)** or live Marketplace URL into your Devpost Codegeist 2026 submission form under **Best Marketplace Published App**!

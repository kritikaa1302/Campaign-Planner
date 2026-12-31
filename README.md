# EDMO 360 Campaign Planner
Turns an event brief into approved, ready-to-launch campaigns for the fictional Connected University. Node 18+, no dependencies.

**Live demo:** https://campaign-planner-xqih.onrender.com/

## Setup
```
git clone https://github.com/kritikaa1302/Campaign-Planner
cd edmo-campaign-planner
npm test
npm start
```
Open http://localhost:3000. Accounts (password `demo123`): `marketing@example.edu` (full access), `advisor@example.edu` (refused by UI and API).

Optional LLM copy: `ANTHROPIC_API_KEY=... npm start` (see `.env.example`; the file is not loaded automatically). Without a key, or if the call fails, templates are used.

## Architecture
```
Browser (public/index.html)
   | JSON + bearer token
src/app.js        auth, role check, approval gates, audit
   |-- src/rules.js      channels, estimates, checks (pure)
   |-- src/generator.js  template | LLM, one generate() interface
   |-- src/store.js      JSON file
```

## Chat panel
Open **Plan with chat** and type: `Plan a webinar for the Online MBA on Jan 14 with $4,000`. It asks for anything missing and needs a Confirm button before every approval and launch. It uses the same API as the screens, so the same checks apply. Parsing is pattern-based (`src/chat.js`); goal defaults to 100, time to 6 pm, audience to working professionals.

## Data model
- **Campaign**: id, brief, options[], assets[], status (draft, drafting, launched), live[], launchedAt
- **Option**: channel, audience, reason, budget, cpr, estimated, selected
- **Asset**: id, type (ad, landing, form), channel, content, variant, approved
- **Audit**: user, time, action, campaignId

## Key decisions
- Every gate and check runs on the server. Launch re-runs the checks.
- Editing or regenerating removes approval. Re-approving the plan replaces the drafts. Launched campaigns are read-only.
- Selected budgets cannot exceed the paid budget. Falling short of the goal is shown but allowed.
- Costs per registration (assumed): Meta $40, LinkedIn $90, Google $55, retargeting $30, email $10, organic $8. Email and organic are included in the paid budget.
- Character limits: Google 30/90 (from the assignment). Others are my assumptions, in `src/rules.js`.
- Form consent wording is always templated, never LLM-written.

## Known limits
- Demo login: passwords are hardcoded and sessions live in memory (restart signs you out).
- The promise check is a keyword pattern, so unusual phrasing can slip through or be over-flagged.
- The file store suits one server. On hosts with temporary disks, data is lost on redeploy unless `DATA_FILE` points to a persistent disk.
- The landing page is edited as copy and is not published at its own URL.

## Next
Database (Postgres), real authentication, published landing page with working form submissions, stronger claim checking, LLM understanding in chat.

## Use of AI tools
Used claude code and chatgpt for UI and error resolving.

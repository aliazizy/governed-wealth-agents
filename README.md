# Governed Wealth Agents

A portfolio demonstration by [Ali Azizi](https://github.com/aliazizy), with a fictional Kelvin family-office workspace.

[![Tests](https://github.com/aliazizy/governed-wealth-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/aliazizy/governed-wealth-agents/actions/workflows/ci.yml)

A wealth-management **demonstration application** showing how specialist AI agents can work with financial records while keeping access control, calculations and approval decisions in application code.

Built with **Node.js, browser JavaScript and Google Gemini native function calling**. It includes persistent records, twelve stakeholder dashboards, family intake, human-reviewed proposals and reproducible strategy simulations. No npm runtime packages are required.

## Screenshots

Actual local runs with fictional records and deterministic calculations:

![Fictional family dashboard](docs/images/family-dashboard.jpg)

![Deterministic strategy comparison](docs/images/wealth-strategy.jpg)

Screenshots show the demonstration interface; they do not establish live model accuracy or investment outcomes.

## Contents

- [Start](#start)
- [Quick fictional preview](#quick-fictional-preview)
- [First walkthrough](#first-walkthrough)
- [Architecture and project layout](#architecture-and-project-layout)
- [Configuration reference](#configuration-reference)
- [Working features](#working-features)
- [Live AI agents](#live-ai-agents)
- [Storage, access and limitations](#storage-access-and-limitations)
- [Validation](#validation)
- [Fictional demo family](#fictional-demo-family)
- [Run All Agents](#run-all-agents)
- [Azure hosting](#azure-hosting)
- [Family Wealth Strategist](#family-wealth-strategist)
- [AI family onboarding](#ai-family-onboarding)
- [Family intake](#family-intake)
- [HTTP interface](#http-interface)
- [Troubleshooting and recovery](#troubleshooting-and-recovery)
- [Development and contribution notes](#development-and-contribution-notes)
- [Licence](#licence)

## Start

Requires Node.js 22 or later; Node.js 24 is recommended. No npm packages are required.

```sh
git clone https://github.com/aliazizy/governed-wealth-agents.git
cd governed-wealth-agents
# From this repository's root directory:
node --version
cp .env.example .env
npm start
```

No `npm install` is needed: the application uses Node.js built-ins. Leave `GEMINI_API_KEY` blank to explore records, permissions and deterministic calculations without a paid AI call. AI agents and AI extraction require a valid server-side key. A `.env` change takes effect after restarting the server.

Open http://localhost:3000 and create the initial administrator account. Use a password with at least 12 characters. Initial financial records are illustrative and can be edited or archived. The previous prototype's browser-local records are not imported.

The administrator can create stakeholder accounts in **Settings & people**, assign roles, disable accounts, and preview stakeholder dashboards. Preview mode applies the selected role's server permissions; changes still affect the shared workspace. Use the profile button to change your password. Password changes and account permission changes revoke existing sessions.

## Quick fictional preview

For a disposable, credential-free browser demonstration, run:

```sh
npm run demo:preview
```

Open http://127.0.0.1:8315 and sign in with `principal@kelvin.example` / `KelvinDemo!2026`. These are deliberately public **fictional demo credentials**, not access to a hosted/client workspace. The preview binds only to loopback, uses a new temporary data directory, disables Gemini calls even if a key is present, and removes its temporary records on normal shutdown (`Ctrl+C`). All numerical strategy tools remain available. AI-agent integration is covered by mocked regression tests; configure your own isolated installation separately for deliberate live-provider use.

This command creates no cloud resources and reads no existing `data/office.json`. Do not expose a shared-password demo to a public network.

## First walkthrough

1. Start locally and create the initial administrator account; there is no built-in production password. Local setup uses your own password. Azure first-user setup additionally requires the private bootstrap code described below.
2. Inspect **Settings & people**, create a stakeholder account or preview a role, and compare visible records. Administrator role preview changes the effective permission set; edits still affect the same workspace.
3. Create or edit one illustrative holding/account and check the recalculated dashboard. Cash belongs in cash accounts, not a duplicate holding.
4. When configured for Gemini, ask **Portfolio analyst** to explain allocation using available evidence. Inspect the saved result and tool trace.
5. Ask the coordinator to propose a review task. Verify that it remains pending until you explicitly accept it.
6. Open **Wealth strategy** to compare hypothetical strategies and assumptions. Numerical forecasts come from the calculation engine; an AI narrative is not the calculation source.
7. For intake, create an invitation using synthetic contact details, complete one route, request a correction if necessary and approve only after reviewing the proposed records.

For a fuller fictional dataset and stakeholder logins, stop the server and follow [Fictional demo family](#fictional-demo-family). Do not load shared demo credentials into a publicly accessible workspace.

## Architecture and project layout

```mermaid
flowchart TD
    Browser[Browser dashboards and review queues] --> Server[Node HTTP server and sessions]
    Server --> Access[Role and record checks]
    Access --> Store[Serialised atomic JSON store]
    Access --> Engine[Deterministic strategy engine]
    Access --> Runner[Bounded specialist agent runner]
    Runner <--> Gemini[Google Gemini native function calling]
    Runner --> Tools[Permission-scoped server tools]
    Tools --> Store
    Tools --> Engine
    Runner --> Proposals[Pending change proposals]
    Browser --> Review[Human accepts or rejects]
    Review --> Recheck[Revalidate fields permissions and current records]
    Recheck --> Store
```

| Path | Responsibility |
| --- | --- |
| `server.mjs` | HTTP routes, sessions, request guards, records and review decisions |
| `lib/config.mjs` | Selected `.env` settings loaded at process startup |
| `lib/auth.mjs` | Password hashing/verification and safe user fields |
| `lib/schema.mjs` | Record contracts, role permissions and financial summaries |
| `lib/store.mjs` | Persistent store, serialised writes and audit events |
| `lib/agents.mjs` | Specialist instructions, bounded tool loop and saved runs |
| `lib/gemini.mjs` | Provider requests, transient retry handling and quota errors |
| `lib/agent-batches.mjs` | Sequential specialist reviews and coordinator synthesis |
| `lib/strategist.mjs` | Numerical scenarios, input validation and saved replay snapshots |
| `lib/onboarding.mjs` | Proposed profile/goal changes and approval checks |
| `lib/intake.mjs` | Invitations, case-scoped intake, extraction and review |
| `lib/demo.mjs`, `lib/strategy-demo.mjs` | Fictional examples and demonstration goals |
| `public/` | Browser UI, styles and intake interface |
| `test/` | Unit, HTTP, access-control and provider-mocked regression tests |
| `scripts/` | Demo loading and explicit live-provider checks |

The orchestrator calls the Gemini API directly; this project does **not** use LangGraph or MCP. The selected specialists run sequentially in a batch, rather than independently communicating through an autonomous agent network. Persistent runs, traces, batches and source snapshots are application records, not a LangGraph checkpoint service.

## Configuration reference

Start from `.env.example`; keep `.env` private. `lib/config.mjs` loads an explicit allowlist from `.env` and those project values override inherited values for the listed settings.

| Setting | Default/behavior | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` locally; `0.0.0.0` when Azure hostname is present | Bind address; changing it does not bypass Host validation |
| `DATA_DIR` | `./data` | Private persistent store directory, relative to working directory |
| `GEMINI_API_KEY` | unset | Server-only provider credential |
| `GEMINI_MODEL` | `.env.example`: `gemini-2.5-flash`; code fallback: `gemini-flash-latest` | General single-agent model; restart after changes |
| `GEMINI_INTAKE_MODEL` | `gemini-3.5-flash-lite` | Intake extraction; set in the **process/cloud environment**, since this key is not in the `.env` loader allowlist |
| `COOKIE_SECURE` | not enabled unless exactly `true` | Secure cookie flag; enable behind correctly configured HTTPS |
| `ALLOWED_HOSTS` | localhost/127.0.0.1 plus configured names | Comma-separated additional Host names; Azure hostname is used as a default when present |
| `BOOTSTRAP_TOKEN` | unset | Private first-admin setup code required in Azure hosting mode |
| `SEED_DEMO_DATA` | enabled only by exact `true` | Seed a fresh store with fictional records without shared-password demo users |

The UI batch selector uses the model allowlist in `lib/agent-batches.mjs`; it does not automatically use `GEMINI_MODEL`. The current default batch/strategist choice is `gemini-3.5-flash-lite`, with `gemini-2.5-flash` also listed for batches. Model identifiers reflect this codebase, not a guarantee that a provider enables them for your account. Check quota/model availability before live use.

## Working features

- **Wealth and investments:** Editable holdings, cost bases, valuations, cash accounts, liabilities, allocation, unrealised returns, policy ranges, and net worth snapshots. Cash is counted only in accounts. Property operating metrics do not add a second property valuation.
- **Payments and distributions:** Create requests, review details, approve or decline, record approver and time, and calculate remaining liquidity. Decisions are final on that request; create a new request for amendments. Non-administrators cannot approve their own requests. No external transfer occurs. Approved grant financial terms are locked while impact and milestone reporting remain editable.
- **Entities:** Create holding companies, trusts, foundations and property entities; link parents and ownership percentages; display an ownership tree. Cyclic ownership and archiving referenced entities are blocked.
- **Documents:** Upload files up to 2 MB, maintain versions, download original versions, edit metadata, and archive documents. Choose family-role sharing or private-to-role sharing when creating a record. Only the uploader or administrator may change a document.
- **Accounting:** Maintain transaction records and progress reconciliation from Unmatched to Matched to Reviewed. Ledger reconciliation does not automatically overwrite bank balances.
- **Planning:** Manage tax/compliance reviews, estate and succession tasks, beneficiary notes, meetings, agendas, minutes, philanthropy requests, impact milestones, property operations and collaboration tasks. Each record also supports a persisted discussion thread for authorised viewers.
- **Reporting:** Download JSON reports and per-collection CSV exports; print reports; inspect a server-recorded audit trail. Reports include only records authorised for the current role.
- **Stakeholders:** Twelve dashboards and collection permissions for principals, heirs, family councils, office managers, investment advisers, trustees, legal/tax advisers, accountants, banks, regulatory liaisons, philanthropy partners and property managers.

## Live AI agents

Set these values in a local `.env` file (ignored by Git) or your server environment, then restart. Explicit project `.env` values take precedence over inherited environment values:

```dotenv
GEMINI_API_KEY=your-own-valid-gemini-api-key
GEMINI_MODEL=gemini-flash-latest
```

Do not paste keys into chat or frontend code. `.env.example` documents configuration. A key being present does not mean the provider has accepted it.

The **AI workspace** provides portfolio, liquidity, compliance and coordinator agents. The server runs a bounded Gemini native function-calling loop with three general-purpose tools (onboarding and strategy add their own scoped tools):

1. `list_records`: Reads only collections and records allowed for the authenticated stakeholder role. Document metadata is available; file bytes are excluded.
2. `wealth_summary`: Computes GBP totals from authorised records and saved FX rates.
3. `propose_task`: Stages a task proposal. It creates no task until the user accepts it in the proposals queue.

Agent runs persist their question, answer, tool-call trace, token count, model, status and proposals. Provider failures appear as failures, with no simulated fallback. Agents cannot approve requests, transfer funds, execute trades, submit filings, send messages, or modify financial records. Requests use the Gemini GenerateContent API. Consult your Google account agreement for data-handling details.

Running an agent sends the question and tool-returned records to Google Gemini. Run it only with records you are authorised to share with that provider. Transient 429/503 responses retry at most twice, respecting provider delay; daily quota failures stop immediately with a clear error. Interrupted runs are marked failed after a server restart. Normal tests mock the provider and make no external calls. The separate `npm run check:ai` script makes a real request using only freshly generated sample records; it requires explicit approval when run by an assistant and may incur API charges.

## Storage, access and limitations

Persistent records, password hashes, document bytes, run history and audit events live in `data/office.json` (directory mode 0700, file mode 0600). Writes are serialised and atomically replace the file. Back up the whole data directory securely. The application is intended to run as one local server process. This JSON store is not an encrypted enterprise database or a tamper-proof audit system.

Sessions use HttpOnly, SameSite=Strict cookies, expire after eight hours, and are held in server memory; restarting signs users out. This is session expiry, not persistent cross-device identity or SSO. Passwords are salted and hashed with scrypt. Mutation requests require a CSRF token and same-origin checks. By default only localhost/127.0.0.1 Host names are accepted; configured `ALLOWED_HOSTS` or the Azure hostname extend that allowlist. Local binding and Host checks do not replace production network/access controls. Set `COOKIE_SECURE=true` when adapting it to HTTPS; the Azure setup below is demonstration hosting, not enterprise hardening.

Permissions are role based within one family workspace, not a multi-tenant or per-beneficiary entitlement system. Family-shared records are accessible to roles permitted for that collection. Private-to-role records are accessible to their creator, the selected role and administrators. Administrators can inspect all records in collections available to their role. Do not use this as a finished production system for regulated client operations.

GBP is the reporting currency. USD/EUR conversions use manually maintained GBP-per-unit rates in Settings, with a recorded update date. These are not live market rates. Opening historical snapshots are labelled illustrative and full historical aggregates are restricted to the administrator; new financial edits append calculated snapshots. Unrealised return on cost is not time-weighted or annualised investment performance. Tax dates are internal records, not automatically verified statutory requirements. Banking feeds, live quotes, actual payments, tax submission, email/calendar delivery, external document providers, encryption at rest, MFA/SSO and legal compliance certification are not connected.

## Validation

```sh
npm test
```

The [GitHub Actions workflow](.github/workflows/ci.yml) runs the offline suite on Node.js 22 and 24 without model credentials.

The local suite verifies authentication, role restrictions, CSRF/origin checks, persistent CRUD, numerical validation, entity cycles, references, decisions, document versions, currency calculations, actual stakeholder isolation, password/session lifecycle, dashboard rendering and mocked live-agent tool/proposal protocols. It never requires an external API key.

For the opt-in, isolated live Gemini suite covering all four agents and human proposal acceptance:

```sh
npm run test:e2e:gemini
```

This sends only generated sample data to Google and uses the configured API quota. You can run a single unresolved agent with `node scripts/e2e-gemini.mjs "Family office coordinator"`.

## Fictional demo family

The Kelvin demo includes five family members, twelve stakeholder login accounts, a linked ownership structure, multi-currency accounts, investments, properties, payments, grants, planning records, tasks and downloadable sample documents. All names, contacts and financial information are fictional.

With the server stopped, run `npm run demo:load` to install it. The loader backs up the private data file, preserves modified existing records, and avoids duplicates on subsequent runs. Start the server again afterwards.

Demo principal login: `principal@kelvin.example` with password `KelvinDemo!2026`. The other demo login prefixes are `heir`, `council`, `office`, `investments`, `trustee`, `tax`, `accounting`, `bank`, `compliance`, `philanthropy`, and `property`, all at `@kelvin.example` with the same demonstration password. The principal becomes administrator only when no accounts already exist. These local demonstration accounts are for fictional data only.

## Run All Agents

In **AI workspace**, choose a Gemini model and click **Run All Agents**. The default is Gemini 3.5 Flash-Lite. Role-scoped specialist reviews run sequentially on the server, with 62-second gaps between agents. The coordinator runs last, receives the findings and run IDs from this batch only, and produces one combined report with prioritised actions, conflicting findings and explicit coverage gaps for failed reviews. Open **View combined report** on the coordinator step to read it. Progress and each result are persisted; navigation and page reloads do not cancel the queue. View each result from the progress panel or run history. Existing reviews are retained. Task proposals remain pending until explicitly accepted.

Only one single-agent run or batch can run per account at a time. A batch reserves its number of selected reviews (four, or five when the strategist is available) against the app’s hourly run allowance of ten. A reservation is not a count of Gemini HTTP requests or billable tokens: an agent may make multiple tool-loop requests. Partial failures retain successful findings; provider daily quota failures skip remaining queued reviews. Server restarts mark unfinished batches **Interrupted**; completed reviews remain available and a new batch can be started.

## Azure hosting

The application supports Azure App Service on Node.js 24. The existing demonstration uses an F1 Free plan; deployment support does not establish the current availability of a hosted service. Use your own resource names and persistent data directory.

Set `HOST=0.0.0.0`, `ALLOWED_HOSTS=<your-app>.azurewebsites.net`, `DATA_DIR=/home/<your-app>/data`, and `COOKIE_SECURE=true` in App Service settings. Azure's `WEBSITE_HOSTNAME` is also recognised automatically. The deployment archive should contain only `server.mjs`, `package.json`, `lib/`, and `public/`; never include `.env`, `data/`, Git metadata or review artifacts.

On Azure, first-user setup stays locked until the server has a non-empty `BOOTSTRAP_TOKEN`. The administrator enters this private workspace setup code when creating their own account and password. `GEMINI_API_KEY` belongs only in server-side App Service settings. These credentials require approval before an assistant transfers them to Azure. They are not embedded in the code package or returned by the public auth endpoint.

`SEED_DEMO_DATA=true` seeds a fresh data directory with the complete fictional family and sample documents, without creating the shared-password demo accounts. Existing cloud data is preserved on subsequent deployments. The local demo data and previously saved local AI reviews are separate and are not uploaded.

Free-tier idle shutdowns, daily CPU quotas and restarts can interrupt agent batches. Completed reviews persist on the home storage volume; interrupted queues are marked accordingly. This remains a demonstration app rather than an enterprise production deployment.

## Family Wealth Strategist

Open **Wealth strategy** to run saved strategy tests, or choose **Family Wealth Strategist** in the AI workspace. Principals, office managers, investment advisers and accountants with access to holdings, cash, liabilities and goals can use it. Other roles cannot access forecasts or private saved analyses. Run All Agents includes the strategist before the final coordinator report for eligible roles (five agents); other roles retain four reviews.

The numerical engine compares current mix, stability, balanced, growth and immediate debt repayment, plus optional custom weights. Six scenarios cover the base assumptions, a first-year market shock, persistent higher inflation, property vacancy, extra spending and a capital-call liquidity requirement. The UI shows real and nominal 10th/50th/90th percentile forecasts, conditional goal-and-spending success frequencies, liquidity gaps, debt service, spending, one-off goal outflows, policy exceptions, drawdowns and asset depletion. Download JSON or CSV from a saved analysis.

**Calculation conventions:** Goals specify amounts in today’s money, currency and a target date. One-off spending goals are inflated and deducted once; wealth-floor goals are tested against real net worth. Recurring spending grows with inflation from year two; external contributions remain nominal. Investment returns already include investment income, so property rents are not added again. Principal repayment reduces assets and liabilities equally; unpaid interest capitalises. Pending/approved ledger requests are shown as starting commitments but are not automatically classified as future consumption: distributions may already be included in spending, while acquisitions and capital calls transfer assets. Explicitly classify consumption in the budget or one-off goals to avoid double counting.

**Simulation conventions:** Seeded common-factor correlated normal annual returns are floored at -99%. Annual asset-class returns, volatility, non-negative common correlation, inflation, fees, tax drag, debt rate, spending, contributions and cash-reserve assumptions are editable. The default return assumptions are fictional examples, not current market forecasts. The same random shocks are reused across strategies and scenarios for comparability. Annual rebalancing assumes even illiquid assets can be traded, without trading costs, lock-ups or transaction-level timing. Liquidity gaps are measured separately against cash, equities and fixed income. A mathematically funded goal can therefore still have an important liquidity warning. Stress magnitudes are explicit saved scenario definitions. There is no historical market-data backtest, FX-path simulation, jurisdiction-specific tax calculation, or guarantee of goal achievement.

Each saved analysis records its engine version, inputs, source records, as-of date, seed and fingerprints. Source snapshots allow exact replay after live records change. Gemini reads these calculations through `get_strategy_analysis`; `test_strategy` tests a bounded custom allocation and saves a new comparison. At most two numerical calculations may be created per agent run. No trading, payment, policy or accounting records are modified by forecasts or strategy testing. AI interpretations require human review and may contain mistakes; the numerical tables are the source for calculated values.

Fresh and existing fictional Kelvin demos receive three explicit goals: GBP 100M real wealth floor in ten years, GBP 2M education/enterprise capital in four years, and GBP 5M foundation endowment in eight years. Existing custom goals are preserved. These are fictional goals for demonstrations.

`npm test` covers analytical arithmetic, inflation, principal and interest accounting, calendar-year targets, goal funding, conditional liquidity, seeded reproducibility, immutable source snapshots, input limits and access controls. `npm run test:e2e:strategist` makes real Gemini calls using only an isolated fictional family, exercises retrieval and custom testing, and saves evidence in ignored `artifacts/strategist-live-e2e.json`.

Background methodology: [SEC investor education on goals, horizons, risk and allocation](https://www.investor.gov/introduction-investing/getting-started/asset-allocation), and [multivariate-normal covariance documentation](https://numpy.org/doc/stable/reference/random/generated/numpy.random.multivariate_normal.html). These references do not supply or endorse the demonstration return assumptions.

## AI family onboarding

In **AI workspace**, use **Family onboarding** to share family information and define measurable goals. The assistant reads permitted records, asks for missing details, and can continue the latest conversation (uncheck **Continue** to start fresh). Conversation context is limited to the five previous turns and scoped to the same user and role.

The **Family onboarding assistant** drafts family profile and goal creations or updates; it cannot save those records directly. Review each pending proposal’s current and proposed fields, then choose **Approve & save** or **Reject**. Approval revalidates fields, write permissions, family access and whether the existing record has changed. Stale proposals require a fresh draft. Approved changes and decisions are audited. New profiles must be approved before the assistant can link goals to their IDs.

Family principals and office management can draft profiles and goals. Investment advisers can draft permitted goals but cannot edit family profiles. Other roles do not have onboarding access. Onboarding is a separate conversation and does not add a step to **Run All Agents**.

## Family intake

In the administrator workspace, open **Family intake** and choose self-service with documents, adviser-led meeting or manual self-service. Generate a 48-hour, single-use invitation for a new email address. Copy the private link or open an email draft to send it. Administrators can revoke or replace an unused link. The recipient sets a password and signs in with their invited email for later visits.

Intake accounts are limited to their own case, including after approval. In each route, the recipient first saves the number and relationships of additional family members. Manual and document routes then collect an editable family profile, member information, goals and current situation. Document intake accepts up to six PDF, JPEG or PNG files (2 MB each). Recipients can enter everything manually, or consent to send the files to Gemini, review the extracted suggestion and apply it to their draft.

For adviser-led cases, the recipient submits the basic details. The administrator records a meeting in **Governance**, selects it in the submitted intake case and saves the transcript. With consent, Gemini drafts the family details and proposes follow-up tasks. The administrator verifies the fields, picks an active workspace assignee for each task and approves the submission. Transcripts and meeting extraction suggestions stay restricted to administrators.

Approval creates a new private family profile, member and goal records, and any assigned tasks in one transaction. Reviewers can also request corrections. Existing family records are preserved. The app opens email drafts and links transcripts to existing Governance meetings. Appointment scheduling and mail delivery use your existing calendar and email client.

Intake extraction uses the existing server-side Gemini key and defaults to `gemini-3.5-flash-lite`. Override it with `GEMINI_INTAKE_MODEL` if needed. The intake store contains uploaded files and transcripts, so apply the same access and backup controls as for other private workspace data.

Run `node --test test/intake.test.mjs` for the isolated three-route test with a mock provider. Set `LIVE_KELVIN_INTAKE=1` to run the same test with real Gemini requests and synthetic documents and transcript.

## HTTP interface

This application serves its own browser UI; it does not ship generated OpenAPI documentation. Inspect `server.mjs` and `lib/intake.mjs` for complete request shapes. Authenticated writes require the session cookie, CSRF token and permitted origin; do not treat the list below as an unauthenticated API.

| Route family | Purpose |
| --- | --- |
| `/api/auth`, `/api/setup`, `/api/logout`, `/api/password` | Sign-in/setup/session/password lifecycle |
| `/api/state` | Role-filtered records, summaries, runs, proposals and available features |
| `/api/users`, `/api/view-role`, `/api/settings` | Administrator/stakeholder configuration |
| `/api/records/{collection}` and record-specific paths | Scoped list/create/update/archive, decisions and comments |
| `/api/documents/{id}/versions` | Protected document versions and downloads |
| `/api/agents/run`, `/api/agents/run-all` | Single review or queued specialist batch |
| `/api/proposals/{id}/decision` | Explicit accept/reject with permission and stale-record checks |
| `/api/strategy/analyse` and strategy-specific paths | Saved deterministic comparisons and retrieval |
| `/api/intake` and intake-specific paths | Invitations, case review and recipient workflows |
| `/api/export` | Authorised JSON/CSV reports |

Common outcomes include 400 for invalid input, 401 for missing/expired authentication, 403 for permission/host/origin restrictions, 404 for inaccessible/missing records, 409 for state conflicts, 429 for rate limits and 503 when required AI configuration is absent. An accepted agent request can return a saved run whose status is `Failed`; inspect the run status rather than assuming HTTP success means model success.

## Troubleshooting and recovery

| Symptom | What to check |
| --- | --- |
| No AI key/model is configured | Set the server-side key/model and restart; core records do not require AI |
| Gemini quota/rate-limit error | Check the selected model/account quota; daily quota failures stop rather than retrying indefinitely |
| `Unrecognised host` | Use localhost or configure `ALLOWED_HOSTS` for the intended hostname; binding to `0.0.0.0` alone is insufficient |
| Setup asks for a workspace code | In Azure, supply the private `BOOTSTRAP_TOKEN` to the intended first administrator |
| Sign-in lost after restart | Expected: sessions are in memory; persistent records remain in `DATA_DIR` |
| An agent batch is waiting | Reviews have deliberate 62-second gaps; inspect saved progress before starting another |
| Batch becomes Interrupted | A server restart/idle shutdown occurred; completed runs remain and a fresh batch can be started |
| Another run cannot start | Only one active single-agent run/batch per account is allowed; hourly reservations also apply |
| A proposal is stale | Review current records and request a fresh draft; approval does not overwrite a changed record blindly |
| A role cannot see data or a forecast | Inspect collection, record and strategy permissions; missing permission is not zero wealth |
| Tests fail with `listen EPERM` | The environment blocks loopback HTTP listeners; run the suite where local test servers are permitted |
| Data seems missing | Confirm `DATA_DIR` and working directory before creating a new workspace |

For recovery, stop the server and take a protected copy of the whole data directory. Restore only a known-good, consistent backup while the process is stopped, preserve restrictive filesystem permissions, restart and sign in again. Never copy a private store into Git or a deployment archive. The JSON store has no built-in encrypted backup service, horizontal replication or enterprise disaster recovery.

## Development and contribution notes

- Start with `npm test`; normal tests use isolated data and mock Gemini, with no API key required. Some tests start loopback HTTP servers.
- Live checks (`check:ai`, `test:e2e:gemini`, `test:e2e:strategist`, or intake with `LIVE_KELVIN_INTAKE=1`) are opt-in, send synthetic inputs to Google and may incur charges. Do not run them with real client records.
- Keep numerical rules in the deterministic engine and permissions in server-side checks. Do not rely on prompt text alone for authority boundaries.
- Add regression coverage for permission changes, replay/stale proposals, failure paths, financial edge cases and tool behavior when changing those areas.
- Distinguish persisted checkpoint-like application records from a resumable workflow engine: interrupted batches are marked and restarted, not automatically resumed after a crash.
- Exclude `.env`, `data/`, uploaded documents, test/review artifacts and cloud credentials from source control. A clean working tree or limited key scan does not prove Git history is clean.
- No benchmark proves production-scale performance, compliant financial advice or independently certified security. Document assumptions and missing controls when demonstrating the project.

## Licence

The prepared public source release uses the [MIT License](LICENSE), subject to confirmation of publication rights before release. Provider services and third-party material retain their own terms. Only fictional demo fixtures are included; private workspace data and credentials are excluded.

## Project scope and limitations

**Status:** working single-workspace demo with local and Azure demonstration hosting support. It is not a production banking platform, a multi-tenant client service, a trading system or regulated financial advice. All bundled/demo financial assumptions and identities are illustrative.

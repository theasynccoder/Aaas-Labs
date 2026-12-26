# AaaS Labs: Automated Attack and Security Labs

> A no-code security orchestration platform. Build a scan pipeline on a visual canvas, run it against a GitHub repository or a web domain, and receive a PDF security assessment by email, Slack or GitHub Issue.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express_4-339933?logo=node.js&logoColor=white)
![Django](https://img.shields.io/badge/Django-scanner_service-092E20?logo=django&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue)

> [!WARNING]
> **Authorised testing only.** This project runs active scanners (Nmap, Gobuster, Nikto, SQLMap, WPScan). Scan only systems you own or have written permission to test.
>
> **Local development only.** The current code is not hardened for public deployment. Read [Security considerations](#security-considerations) first.

---

## Table of contents

- [Overview](#overview)
- [Feature status](#feature-status)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Using the platform](#using-the-platform)
- [Analysis engine](#analysis-engine)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Security considerations](#security-considerations)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

Security tooling is powerful but fragmented: each scanner has its own flags, output format and report. AaaS Labs puts them behind one workflow model.

1. **Sign in** with GitHub.
2. **Create a workflow** and set its trigger: data source (GitHub or Domain), target URL and frequency.
3. **Add modules**: scanners or analysers, then at least one delivery channel.
4. **Execute** on demand, or let the scheduler run it every 2 to 24 hours.
5. **Receive** a single PDF report with severity counts, a risk score, OWASP and CWE coverage, secrets and flowcharts.

A separate **"Talk to your code"** assistant answers natural-language questions about any of your repositories using Google Gemini.

## Feature status

| Capability | Status | Notes |
|---|---|---|
| GitHub OAuth, repository listing | ✅ Working | Lists up to 100 repositories, public and private |
| "Talk to your code" assistant | ✅ Working | Sends a truncated subset of files to Gemini |
| Visual workflow builder | ✅ Working | React Flow canvas with validation |
| Repository analysis (static, dependency, AI) | ✅ Working | See [Analysis engine](#analysis-engine) for coverage |
| Domain scanning | ✅ Working | Requires the Django scanner and its binaries |
| Scheduled runs | ✅ Working | In-memory, single instance |
| PDF report, email, Slack, GitHub Issue | ✅ Working | Requires the matching credentials |
| Per-module settings (ports, wordlist, severity filter) | ⚠️ Partial | Most values are not applied by the backend |
| "OWASP" module on the canvas | ⚠️ Cosmetic | Repository analysis runs with or without it |
| Intelligence Feed and AI Remediation side panels | 🧪 Mock | Display hard-coded sample data |
| Report history page | 🧪 Mock | Placeholder entry; "Regenerate" is simulated |

## Architecture

Three services: a React single-page app, a Node.js API that owns authentication and orchestration, and a Django service that wraps the command-line scanners.

```mermaid
flowchart LR
    U([User]) --> FE["React SPA<br/>Vite :5173"]
    FE -- "REST + session cookie" --> API["Node / Express API<br/>:3000"]
    API --> DB[("MongoDB")]
    API -- "OAuth, contents, issues" --> GH["GitHub API"]
    API -- "analysis, diagrams" --> AI["Google Gemini"]
    API -- "POST /api/gobuster/scan/" --> DJ["Django scanner<br/>:8000"]
    DJ --> T["Gobuster, Nikto, Nmap,<br/>SQLMap, WPScan"]
    API --> PDF["PDFKit report<br/>reports/"]
    PDF --> OUT["Email / Slack / GitHub Issue"]
```

### Execution lifecycle

```mermaid
sequenceDiagram
    participant C as Client or cron
    participant N as Node API
    participant S as GitHub or Django scanner
    participant R as Report builder
    participant D as Dispatchers

    C->>N: Run workflow
    N->>N: Load workflow, read trigger node
    alt dataSource = GitHub
        N->>S: Fetch repository files
        N->>N: Static, dependency and AI analysis
    else dataSource = Domain
        N->>S: Health check (3 attempts, 5 s apart)
        N->>S: Run selected scanners
    end
    N->>R: Normalise findings, score risk
    R-->>N: One PDF on disk
    N->>N: Persist report path on the workflow
    N->>D: Email, Slack, GitHub Issue
    N-->>C: Result with per-channel status
```

### Design decisions

- **One report, one file.** The PDF is generated once per run. Email, download and preview all serve that same file.
- **Partial failure is tolerated.** Each domain scanner has its own timeout and status. A failed tool does not abort the others, and one failed delivery channel does not block the rest.
- **Graceful degradation.** If AI analysis fails, static findings are still reported. If the domain scan times out, a clearly labelled fallback report is produced.
- **Node types drive execution.** The backend checks which modules are present. It does **not** walk the edges; connections are validated in the UI only.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS 4, shadcn/ui (Radix), React Flow 11, Zustand, React Router 7, React Hook Form, Zod |
| API | Node.js, Express 4, Passport (GitHub), Mongoose 8, node-cron, Nodemailer |
| Reporting | PDFKit, Mermaid CLI, Sharp, Puppeteer |
| Scanner service | Python 3.11, Django, python-nmap |
| Scanners | Gobuster, Nikto, Nmap, SQLMap, WPScan |
| AI | Google Gemini (default `gemini-2.5-flash-lite`) |
| Data | MongoDB |

## Repository structure

```text
Aaas-Labs/
├── Aaas-Labs-React-Frontend/
│   └── src/
│       ├── pages/                 # Auth, Dashboard, WorkflowBuilder
│       ├── components/            # auth, dashboard, workflowbuilder, ui
│       ├── hooks/                 # API access: auth, GitHub, workflows
│       ├── lib/                   # Zustand store, constants
│       └── routes/                # Route table and private routes
├── AaaS-Labs-Node-Backend/
│   ├── server.js                  # Entry point
│   └── src/
│       ├── app.js                 # Express setup, MongoDB, middleware
│       ├── routes/ controllers/   # HTTP layer
│       ├── models/                # User, Workflow
│       ├── services/              # Orchestration, analysis, reporting
│       └── lib/                   # PDF theme, Mermaid renderer
└── AaaS-Labs-Django-Backend/
    ├── Gobuster/                  # Unified multi-tool scan endpoint
    ├── ZeroVuln/                  # Standalone Nmap endpoints
    ├── Dockerfile
    └── docker-compose.yaml
```

Key services in `AaaS-Labs-Node-Backend/src/services/`:

| File | Responsibility |
|---|---|
| `workflowExecutionService.js` | Orchestration, scheduling, delivery |
| `staticAnalysisService.js` | Rate limiting, secrets, injection patterns |
| `vulnerabilityDatabase.js` | Built-in dependency advisory table |
| `enhancedAnalysisService.js` | Structured Gemini security review |
| `analysisService.js` | Code Q&A and snippet analysis |
| `findingsService.js` | Finding model, risk score, OWASP and CWE coverage |
| `reportBuilderService.js` | Normalises scan output into report data |
| `unifiedPdfReportGenerator.js` | PDF layout |
| `flowChartService.js` | Mermaid generation and rendering |

## Getting started

### Prerequisites

| Requirement | Purpose |
|---|---|
| Node.js 20+ and npm | Frontend and API |
| MongoDB (local or Atlas) | Users and workflows |
| Docker and Docker Compose | Scanner service (recommended) |
| GitHub OAuth App | Sign-in and repository access |
| Gemini API key | AI analysis and diagrams |
| SMTP account, Slack webhook | Optional delivery channels |

### 1. Clone

```bash
git clone https://github.com/theasynccoder/Aaas-Labs.git
cd Aaas-Labs
```

### 2. Register a GitHub OAuth App

In **GitHub → Settings → Developer settings → OAuth Apps**, create an app with:

| Field | Value |
|---|---|
| Homepage URL | `http://localhost:5173` |
| Authorization callback URL | `http://localhost:3000/api/auth/github/callback` |

The callback URL is hard-coded in `src/config/passport.js`, so keep the API on port 3000.

### 3. Start the scanner service

```bash
cd AaaS-Labs-Django-Backend
docker compose up --build -d
curl http://localhost:8000/          # expect {"status": "ok", ...}
```

The image installs all five scanners. The first build takes a while.

<details>
<summary>Running without Docker</summary>

Install `nmap`, `gobuster`, `nikto`, `sqlmap`, `wpscan` and `curl` on your `PATH`, and place a wordlist at `/usr/share/wordlists/dirb/common.txt`.

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

</details>

### 4. Start the API

```bash
cd ../AaaS-Labs-Node-Backend
npm install
# create .env as described under Configuration
npm run prod                         # node server.js
```

For auto-reload, run `npx nodemon server.js`. `nodemon` is not listed as a dependency.

Start the API **from its own folder**: reports and temporary files are resolved against the working directory.

### 5. Start the frontend

```bash
cd ../Aaas-Labs-React-Frontend
npm install
echo "VITE_BACKEND_URL=http://localhost:3000" > .env
npm run dev
```

Open `http://localhost:5173`.

## Configuration

### API: `AaaS-Labs-Node-Backend/.env`

```dotenv
# Core (required)
MONGO_URI=mongodb://127.0.0.1:27017/aaas_labs
SESSION_SECRET=replace-with-a-long-random-string
FRONTEND_URL=http://localhost:5173
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

# AI
GEMINI_API_KEY=

# Email (optional)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

# Slack (optional)
SLACK_WEBHOOK_URL=
```

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | API port |
| `MONGO_URI` | none | Primary connection string. The process exits if unset |
| `MONGO_URI_FALLBACK` | `mongodb://127.0.0.1:27017/aaas_labs` | Used if the primary fails |
| `SESSION_SECRET` | none | Signs the session cookie |
| `FRONTEND_URL` | none | CORS origin and post-login redirect |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | none | OAuth App credentials |
| `GEMINI_API_KEY` | none | Enables AI features |
| `GEMINI_MODEL` | `gemini-2.5-flash-lite` | Model name |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | none | Required for email |
| `SMTP_PORT` | `587` | `465` switches to implicit TLS |
| `SMTP_FROM` | `SMTP_USER` | Sender address |
| `SLACK_WEBHOOK_URL` | none | Destination for all Slack alerts |
| `DJANGO_SCANNER_URL` | `http://127.0.0.1:8000/api/gobuster/scan/` | Scan endpoint |
| `DJANGO_SCANNER_BASE_URL` | derived from the above | Health-check URL |
| `DOMAIN_SCAN_TIMEOUT_MS` | `720000` | Whole domain scan |
| `NODE_DISPATCH_TIMEOUT_MS` | `20000` | Each delivery channel |
| `GITHUB_API_TIMEOUT_MS` | `15000` | Issue creation |
| `SLACK_API_TIMEOUT_MS` | `15000` | Slack webhook |
| `REPORT_DOWNLOAD_BASE_URL` | empty | Link prefix in emails (see [limitations](#known-limitations)) |

### Frontend: `Aaas-Labs-React-Frontend/.env`

| Variable | Description |
|---|---|
| `VITE_BACKEND_URL` | Base URL of the Node API |

## Using the platform

### Workflow modules

| Module | UI label | Data source | What it does |
|---|---|---|---|
| Trigger | Workflow Trigger | Both | Source, HTTPS target URL, frequency |
| `gobuster` | Recon Engine | Domain | Directory and file discovery |
| `nikto` | Web Vulnerability Scanner | Domain | Web server checks |
| `nmap` | Network Intelligence | Domain | Open ports and service versions |
| `sqlmap` | Injection Analyzer | Domain | SQL injection probing |
| `wpscan` | CMS Threat Scanner | Domain | WordPress checks |
| `owasp-vulnerabilities` | Vulnerability Correlator | GitHub | Marker only |
| `flow-chart` | Data Flow Mapper | GitHub | Summary and technical flowcharts |
| `email` | Alert Dispatcher | Both | Emails the PDF |
| `slack` | Team Alerting | Both | Posts a JSON summary |
| `github-issue` | Remediation Tracker | Both | Opens an issue in one of your repositories |

Gobuster runs on **every** domain scan, whether or not its module is on the canvas.

### Validation rules

A workflow can be saved when:

- it has a trigger with an `https://` URL,
- every module is connected, directly or indirectly, to the trigger,
- it ends in at least one delivery module,
- each delivery module is configured (double-click it),
- each module appears at most once and has one incoming connection.

**Save before you execute.** The server runs the stored version.

### Schedules

| Option | Cron expression |
|---|---|
| Every 2 hours | `0 */2 * * *` |
| Every 4 hours | `0 */4 * * *` |
| Every 6 hours | `0 */6 * * *` |
| Every 12 hours | `0 */12 * * *` |
| Once a day | `0 0 * * *` |

Times follow the server clock. The stored `nextRunAt` is an estimate and can differ from the actual cron firing time.

## Analysis engine

### Repository scans

| Stage | Method | Scope |
|---|---|---|
| Secrets | Regex: AWS, GitHub, API keys, passwords, private keys, database URLs, JWT and OAuth values | Every text line except full-line `//` and `#` comments |
| Injection | Regex: SQL, command injection, XSS sinks | Every line |
| Rate limiting | Route and limiter pattern matching | Express-style `router.<method>()` routes |
| Dependencies | Lookup in a built-in table | Root `package.json`, `requirements.txt`, `pom.xml`; exact version strings only |
| AI review | Gemini structured JSON | First 20 files, first 1,000 characters of each |

Treat every result as a **lead to verify**, not a confirmed vulnerability. The built-in advisory table is a small demonstration set and contains at least one wrong mapping (`CVE-2023-45811` is listed against `axios` but belongs to a different package). Use `npm audit`, `pip-audit` or OSV for authoritative dependency results.

### Domain scans

| Tool | Timeout | Skipped when |
|---|---|---|
| Gobuster | 60 s | Never. Wildcard responses are detected and filtered |
| Nikto | 120 s | Not selected |
| Nmap (`-sV -F --open`) | 120 s | Not selected |
| SQLMap (`--level=1 --risk=1 --forms`) | 180 s | No forms or query parameters found |
| WPScan | 120 s | Target does not look like WordPress |

### Risk score

```text
contribution = average over findings of (CVSS / 10 × severity weight × 10)
multiplier   = min(1 + 0.08 × finding count, 1.5)
score        = min(round(contribution × multiplier × exposure weight), 100)
```

| Severity | Critical | High | Medium | Low |
|---|---|---|---|---|
| Weight | 5 | 4 | 2 | 1 |

Exposure weight is `2` (internet-exposed), which workflows use by default.

| Score | 80–100 | 60–79 | 40–59 | 20–39 | 0–19 |
|---|---|---|---|---|---|
| Rating | Critical | High | Medium | Low | Minimal |

The score is a project heuristic, not a CVSS standard. A single Critical finding at CVSS 9.8 already scores 100. Findings with no CVSS value, including most domain scanner output, add nothing to the average and can lower it.

### Report contents

Cover page, executive summary, tool execution status (domain scans), risk methodology, detailed findings with remediation, OWASP Top 10 and CWE coverage, secrets results, architecture notes, flowcharts and a disclaimer.

A "Passed" entry in the coverage tables means no matching finding in a category the report treats as checked. It does **not** certify that the target is free of that weakness.

## API reference

### Node API (`:3000`)

Authentication uses the session cookie set by GitHub OAuth.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/auth/github` | No | Start OAuth (`user:email`, `repo`) |
| GET | `/api/auth/github/callback` | No | OAuth callback |
| GET | `/api/auth/user` | Yes | Current user, without the access token |
| GET | `/api/auth/logout` | No | End session |
| GET | `/api/github/repos` | Yes | List repositories |
| GET | `/api/github/repo/:owner/:repo` | Yes | All file contents |
| POST | `/api/code/security` | **No** | Body `{ code, language }` |
| POST | `/api/code/query` | **No** | Body `{ code: [{ path, content }], question }` |
| POST | `/api/flowchart/generate` | **No** | Body `{ text }`, returns `{ mermaidCode }` |
| GET | `/api/workflows` | Yes | List your workflows |
| POST | `/api/workflows` | Yes | Create: `{ id, name, nodes, edges }` |
| GET | `/api/workflows/:id` | Yes | Get one |
| PUT | `/api/workflows/:username/:id` | Yes | Update. Ownership comes from the session |
| DELETE | `/api/workflows/:id` | Yes | Delete |
| POST | `/api/workflows/:id/run` | Yes | Run synchronously |
| GET | `/api/workflows/:id/report/pdf` | Yes | Download latest report |
| GET | `/api/workflows/:id/report/pdf/preview` | Yes | Inline preview |
| GET | `/api/workflows/scheduler/status` | Yes | Scheduler state for all workflows |
| GET | `/reports/*` | **No** | Static report and diagram files |

### Scanner service (`:8000`)

None of these endpoints require authentication.

| Method | Path | Description |
|---|---|---|
| GET | `/` | Health check |
| POST | `/api/gobuster/scan/` | Multi-tool scan |
| POST | `/api/nmap/scan/` | Raw Nmap scan: `{ target, arguments }` |
| GET | `/api/nmap/arguments/` | Supported Nmap flags |

```bash
curl -X POST http://localhost:8000/api/gobuster/scan/ \
  -H "Content-Type: application/json" \
  -d '{"url": "https://your-own-site.example", "run_nmap": true, "run_nikto": true}'
```

Optional flags: `run_nikto`, `run_nmap`, `run_sqlmap`, `run_wpscan` (all default `false`) and `test_url` for SQLMap.

## Data model

**User**: `githubId` (unique), `username`, `avatar`, `email`, `accessToken`.

**Workflow**: `id` (unique), `ownerId`, `ownerUsername`, `name`, `nodes[]`, `edges[]`, timestamps, `lastRunAt`, `nextRunAt`, `lastRunStatus`, `lastRunMessage`, `lastRunPayload`, `lastReportId` and the report file paths.

## Security considerations

Resolve these before exposing any service beyond your machine.

| Priority | Issue | Recommended fix |
|---|---|---|
| Critical | Scanner endpoints are unauthenticated and accept any target; the Nmap endpoint also accepts arbitrary arguments | Keep the service on a private network, require a service token, allow-list flags and targets |
| Critical | `/reports` serves assessment files publicly | Remove the static mount or protect it with ownership checks |
| High | AI endpoints are unauthenticated and can consume your Gemini quota | Add `isAuthenticated` and rate limiting |
| High | Django `SECRET_KEY` is committed and `DEBUG` is on | Load from the environment, rotate the key, disable debug |
| High | GitHub tokens with full `repo` scope are stored in plain text | Encrypt at rest or move to a GitHub App with fine-grained permissions |
| Medium | Scheduler status returns every user's workflow IDs and names | Filter by the signed-in user |
| Medium | Sessions use the in-memory store with default cookie settings | Use a persistent store and set `secure`, `sameSite`, expiry |
| Medium | Part of the Gemini key is printed at startup | Remove the log line in `src/app.js` |
| Medium | Generated reports, debug files and a scan log are committed | Remove them, add to `.gitignore`, review Git history |

**Data handling:** repository contents, including private code, are sent to Google Gemini when AI features run.

## Known limitations

- **Duplicate domain findings.** Scanner results are collected both from the combined list and from each tool's section, so one open port can appear three times. Counts in domain reports are inflated.
- **Module settings.** Slack webhook, email subject, issue title prefix and severity filters are saved but ignored. Slack always uses `SLACK_WEBHOOK_URL`.
- **Run status.** A run is marked successful even if a delivery fails or the scan falls back. Check `reportDispatch` and the report itself.
- **Email download link.** The `REPORT_DOWNLOAD_BASE_URL` link points to a route that does not exist. Use the attachment or dashboard.
- **Ports in domain URLs.** A URL such as `host:8080` is passed to Nmap with the port attached, which Nmap cannot resolve.
- **Large repositories.** Files are fetched one request at a time, so GitHub rate limits and timeouts apply.
- **Scaling.** Schedules live in process memory. Multiple API instances would run duplicate jobs.
- **Undeclared dependency.** The frontend imports `zustand` without listing it in `package.json`.
- **Unused dependency path.** `psycopg` is in `requirements.txt`, but Django uses SQLite.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| API exits at startup | `MONGO_URI` is missing or both connections failed. For Atlas, allow-list your IP |
| Login redirects fail | Callback URL mismatch, or the API is not on port 3000 |
| CORS errors in the browser | `FRONTEND_URL` must match the frontend origin exactly, with no trailing slash |
| "Scanner reachable: NO" | Start the Django service and check `http://localhost:8000/` |
| Email fails with 535 | Use a Gmail App Password, with 2-Step Verification enabled |
| Flowcharts missing from the PDF | Check that Mermaid CLI and Puppeteer's Chromium installed. Inspect `temp/failed-mermaid/` |
| Docker build fails at Gobuster | `gobuster@latest` may need a newer Go than the base image provides. Pin a compatible version |
| Gemini HTTP 429 | Quota exceeded. Wait, or use a key with higher limits |

## Testing

There is no automated test suite or CI pipeline yet. The API folder has manual scripts:

```bash
cd AaaS-Labs-Node-Backend
node test-findings-fix.js      # finding model null-safety
node test-report-quality.js    # domain report normalisation
node test-mermaid.js           # diagram rendering
node test-flowchart.js         # flowchart generation
```

Frontend checks:

```bash
cd Aaas-Labs-React-Frontend
npm run lint
npm run build
```

## Roadmap

- [ ] Authenticate service-to-service calls and protect reports
- [ ] De-duplicate findings and calibrate the risk score
- [ ] Apply per-module settings in the backend
- [ ] Replace the built-in advisory table with OSV or GitHub Advisory data
- [ ] Move runs to a job queue with persistent scheduling
- [ ] Replace mock dashboard panels with live data
- [ ] Add unit and integration tests with CI

## Contributing

1. Fork the repository and create a branch: `git checkout -b feature/short-name`.
2. Keep changes focused. Run the frontend lint and build.
3. Use [Conventional Commits](https://www.conventionalcommits.org/), for example `fix: de-duplicate nmap findings`.
4. Open a pull request describing the change and how you verified it.

Never commit `.env` files, credentials or reports from real targets.

## License

Released under the MIT License. Each service carries its own `LICENSE` file with its copyright notice:
[Frontend](Aaas-Labs-React-Frontend/LICENSE) · [Node API](AaaS-Labs-Node-Backend/LICENSE) · [Scanner service](AaaS-Labs-Django-Backend/LICENSE)

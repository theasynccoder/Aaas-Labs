# AaaS Labs - Automated Attack and Security Labs

AaaS Labs is an automated security assessment and remediation orchestration platform. It allows users to build custom, visual, no-code workflows to audit source code and deployed web domains for vulnerabilities (OWASP Top 10, SANS 25, etc.), generate interactive remediation flowcharts using AI, and produce professional PDF reports or send notifications via Slack, GitHub Issues, and Email.

---

## 🏗️ Architecture & Component Overview

The project is structured into three main sub-projects:

1. **`Aaas-Labs-React-Frontend`**:
   - The user interface built with React, TypeScript, Vite, Tailwind CSS, ShadCN UI, and Reactflow (used for the visual no-code workflow builder).
   - Serves the dashboard, code scanner, chat interface, workflow manager, and report views.
   - Runs by default on **`http://localhost:5173`**.

2. **`AaaS-Labs-Node-Backend`**:
   - The primary application server and orchestration engine built with Node.js, Express, MongoDB (Mongoose), and Passport.js (GitHub OAuth).
   - Coordinates user workflows, triggers scans, requests reports, processes code audits using Gemini AI, compiles flowcharts with Mermaid CLI, and generates PDFs.
   - Runs by default on **`http://localhost:3000`**.

3. **`AaaS-Labs-Django-Backend`**:
   - A dedicated security scanner microservice built with Python and Django.
   - Integrates tools like Nmap, Gobuster, Nikto, SQLMap, and WPScan to perform vulnerability scanning on active web domains.
   - Runs by default on **`http://localhost:8000`**.

---

## 🛠️ Prerequisites

Make sure the following are installed and running on your system:
- **Node.js** (v18+ recommended) & **npm** / **yarn**
- **Docker & Docker Compose** (for running the Django microservice easily)
- **MongoDB** (local installation or MongoDB Atlas cluster connection URI)

---

## 🚀 How to Run the Project

Follow these steps in order to start all parts of the application:

### Step 1: Start the Django Backend (Security Scanner)

The Django backend runs inside Docker for easier setup of external scanning tools.

1. Navigate to the Django directory:
   ```bash
   cd AaaS-Labs-Django-Backend
   ```
2. Build and run the containers:
   ```bash
   docker-compose up --build -d
   ```
   *Note: This will spin up the scanner service on `http://localhost:8000`.*
3. Alternatively (without Docker), you can set it up locally if Python, Nmap, and Gobuster are installed on your path:
   ```bash
   pip install -r requirements.txt
   python manage.py runserver 8000
   ```

### Step 2: Start the Node.js Backend (Orchestration Engine)

1. Navigate to the Node backend directory:
   ```bash
   cd AaaS-Labs-Node-Backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Verify or configure the environment variables in `.env`. An active `.env` is already configured in the folder. Key fields:
   - `PORT=3000`
   - `MONGO_URI=<your_mongodb_connection_uri>`
   - `GITHUB_CLIENT_ID=<github_oauth_client_id>`
   - `GITHUB_CLIENT_SECRET=<github_oauth_client_secret>`
   - `GEMINI_API_KEY=<gemini_api_key>`
   - `DJANGO_SCANNER_URL=http://localhost:8000/api/gobuster/scan/`
4. Start the development server:
   ```bash
   npm run dev
   ```
   *Note: This starts the Express server on `http://localhost:3000`.*

### Step 3: Start the React Frontend

1. Navigate to the React frontend directory:
   ```bash
   cd Aaas-Labs-React-Frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set the backend URL in `.env` (it's already configured to point to the Node backend):
   ```env
   VITE_BACKEND_URL=http://localhost:3000
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   *Note: The frontend will open in your browser at `http://localhost:5173`.*

---

## ⚙️ Environment Variables Reference

### Node.js Backend (`.env`)
```env
PORT=3000
MONGO_URI=mongodb+srv://...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
SESSION_SECRET=...
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash-lite
FRONTEND_URL=http://localhost:5173
DJANGO_SCANNER_URL=http://localhost:8000/api/gobuster/scan/
```

### React Frontend (`.env`)
```env
VITE_BACKEND_URL=http://localhost:3000
```

---

## 📁 Project Directory Structures

### Node Backend Structure
```
AaaS-Labs-Node-Backend/
├── src/
│   ├── controllers/       # Route logic handler controllers
│   ├── routes/            # Express router routes
│   ├── services/          # Business logic (e.g., flowcharts, reports, executions)
│   ├── middlewares/       # Auth/request middleware
│   ├── models/            # MongoDB schema definitions
│   └── lib/               # Utility modules (Mermaid renderer, etc.)
├── reports/               # Output folder for generated PDFs and SVGs
└── server.js              # Server entrypoint
```

### Django Backend Structure
```
AaaS-Labs-Django-Backend/
├── AaaSLabs/              # Project settings & URL configuration
├── Gobuster/              # Django app containing scan views
├── ZeroVuln/              # Django app containing model definitions
└── wordlist/              # Wordlist used for directory brute-forcing
```

### React Frontend Structure
```
Aaas-Labs-React-Frontend/
└── src/
    ├── pages/             # Dashboard, workflow editor, chatbot pages
    ├── components/        # Layout, modals, forms UI components
    ├── hooks/             # React hooks
    └── routes/            # Routing configuration
```

---

## 📊 Key Workflow Actions

1. **Dashboard & Auth**: Authenticate using GitHub OAuth.
2. **Workflows Editor**: Create a no-code visual graph using Reactflow.
   - Set a trigger node (GitHub Repo trigger or Domain URL trigger).
   - Set actions (OWASP checks, Nikto scans, Nmap scans).
   - Connect to a Flowchart node.
   - Connect to Report / Action nodes (Email, Slack, GitHub Issues).
3. **Execution**:
   - When a domain scan is run, Node.js forwards it to the Django Backend (`/api/gobuster/scan/`).
   - When a codebase scan is run, Gemini API generates security audit results.
   - Flowcharts are generated using the Gemini API to produce Mermaid diagram schemas, which are rendered to SVGs with Mermaid-CLI.
   - PDF is generated using `pdfkit` containing both a Summary and a Technical Flowchart and saved in `reports/` with SVGs in `reports/flowchart/[workflow_name]/`.

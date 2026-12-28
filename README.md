# DevForge Workbench (`devforge-workbench`)

**Fast, local-first API, WebSocket, gRPC, MCP, Database & Developer Tools Workbench.**

DevForge Workbench runs 100% locally on your machine (great for air-gapped / VDI environments) with **zero vendor lock-in**. All workspaces, collections, environments, flows, schemas, notes, checklists, and tool history are stored locally in SQLite (`./devforge-data/devforge.db`), with **optional Google Drive Sync** (OAuth 2.0 + PKCE with automatic background backup & restore).

---

## Quick Start (npm Package)

### Option 1: Install in a Project / Workspace Folder (Recommended)
```bash
mkdir my-workspace && cd my-workspace
npm install devforge-workbench
npx devforge-workbench init
node devforge.cjs start
```
- `npx devforge-workbench init` (or `npx dfw init`) copies the self-contained `devforge.cjs` bundle into your folder and initializes `./devforge-data/default`.
- `node devforge.cjs start` (or `npx devforge-workbench start`) starts the local server and opens the UI in your browser.
- Optional flags: `--port 4310`, `--no-open`, `--dir <path>`, `--name <workspaceName>`.

### Option 2: Global Install
```bash
npm install -g devforge-workbench
devforge-workbench init
node devforge.cjs start
```

---

## Development from Source

### Development Mode
```bash
npm install
npm run dev
```
- Starts the Fastify backend (`:4310`) and Vite React frontend (`:5173`) concurrently.

### Production Build & Single-File Bundle
```bash
npm run build
npm start
```
- Or build the standalone single-file executable:
```bash
npm run bundle
node dist/devforge.cjs start
```
- Override the data directory at any time with `DEVFORGE_DATA_DIR=/path/to/data` or `PORT=4315`.

---

## Data Storage & Cloud Sync (`./devforge-data/`)

DevForge stores all configuration, workspace data, and tool history locally in SQLite:
- `devforge-data/devforge.db` — SQLite database storing global settings, workspaces, collections, environments, flows, monitors, history, cookies, diagrams, table schemas, smart notes, checklists, SMTP captures, and Service Bus messages.
- **Optional Google Drive Sync** (`Settings → Google Drive Sync`): Sign in with your own Google account to automatically back up workspace snapshots in the background to your Google Drive (`appDataFolder`) and restore them anytime.

---

## Features & How to Use Them

### 1. HTTP / REST Studio
- **URL Bar & Variables**: Type `{{var}}` or `:pathParam` for instant color-coded highlighting (`emerald` = resolved/dynamic, `rose` = unresolved) and autocomplete (`ArrowUp`/`ArrowDown`/`Enter`). Hover over any variable to see its resolved value in a rich tooltip.
- **Body Type Dropdown**: Switch between `None`, `JSON`, `Raw Text`, `x-www-form-urlencoded`, `Form-Data` (supports **multi-file uploads** per field), `Binary File`, and `GraphQL` (with `__schema` **Fetch Schema** introspection).
- **CodeMirror 6 Editor**: Native cursor in Light & Dark modes, JSON syntax highlighting, templated JSON validation (respects `{{var}}` placeholders) with inline red squiggles and line-level error messages, code folding, `Ctrl+F` / `Ctrl+H` search & replace, and `Ctrl+Enter` to send.
- **Auth & Scripts**: Supports `Bearer`, `Basic`, `API Key`, `AWS SigV4`, and `OAuth 2.0 PKCE`, plus pre-request and post-response JS scripts (`pm.test`, `pm.expect`, `pm.environment.set`, `pm.sendRequest`, `CryptoJS`).
- **Content-Type-Aware Response Viewer**:
  - **Pretty / Raw / Compare** (diff against previous response or send to Deep Diff).
  - **Preview**: Renders JSON (highlighted), raster images & SVG (with Download), PDF (`<iframe>` + Download), Audio/Video players, CSV tables, sandboxed HTML, and binary attachments (`Content-Disposition` filename + Download).
  - **Headers / Sent Headers / Cookies / Tests / Console / Examples**.
- **Code Snippets, Automated Tests & `.http` Export**: Click **Code** to copy as `fetch`, `axios`, `curl`, `python`, `go`, `http` (with **Download `.http`**), or generate ready-to-run **Playwright**, **Vitest**, and **C# xUnit** tests.
- **Application Default Headers & Inheritance**: Configure global default request headers in **Settings → Network & Proxy** and shared headers/auth at Project, Collection, and Folder levels (`Project → Collection → Folder → Request`).
- **Smart Clipboard Import & Baseline Pinning**: Paste any `curl` command or raw HTTP request anywhere in the HTTP workspace (`Ctrl+V`) to open it in a new tab; click **Pin Baseline** in the Response Viewer to diff future responses against a pinned baseline.

### 2. Collections, Import & Non-Destructive **Fetch**
- **Import (`Import` button)**: Supports **OpenAPI / Swagger** (JSON/YAML, URL or file), **Postman** Collections (`v2.0`/`v2.1`) & Environments, **Browser `.har`**, **Workspace Bundles**, and **cURL** commands.
- **Remembered Import Source & Fetch**: When importing from an OpenAPI URL or entering a **Local File Path**, DevForgeWorkbench remembers the source. Click **Fetch** in `CollectionEditor` at any time to pull newly added endpoints **without overwriting or deleting** your existing requests, headers, auth, or test scripts.
- **Export**: Export any collection as **OpenAPI JSON**, **Typed TypeScript SDK** (`.sdk.ts`), **Node.js Stub Server** (`.server.mjs`), or **`.http` file** (`Export .http`).

### 3. API Flows (Visual Sequence Builder)
- Chain multiple HTTP requests, **Delay**, **Condition** (`if/else`), **Loop**, and **Parallel** branches.
- Use **⚡ Auto-Wire from Collection** to automatically detect tokens/IDs produced by earlier responses and wire `{{variables}}` into subsequent steps.
- Inspect every step's full `ResponseViewer` (body, preview, request/response headers, tests, and console logs) in the **Output** tab.

### 4. MCP Studio & Built-in DevForgeWorkbench Agent MCP
- **Connect DevForgeWorkbench MCP**: 1-click button in the MCP sidebar automatically enables the MCP feature if turned off and connects to the built-in server at `/mcp` (**23 tools** for AI agents).
- **External MCP Testing**: Connect to external `stdio`, `Streamable HTTP`, or legacy `SSE` MCP servers (including VM IPs with SSL verification disabled by default and an opt-in **Verify SSL certificates** toggle), auto-generate forms from tool JSON Schemas, inspect results with **`RichJsonViewer`** (Pretty, Tree, Search, and inline JSON Query), browse Resources/Prompts, view live logs, and load-test MCP tools.

### 5. Local Mock Server & Stateful CRUD Engine
- **Static & Scripted Routes**: Define custom HTTP routes with required path/query param validation, simulated latency, and JS validation scripts (`assert(cond, msg)`, `reject(status, msg)`).
- **Stateful In-Memory CRUD Resources**: Define a resource base path (e.g. `/api/users`) and seed JSON array to automatically serve in-memory `GET` (list, query-param filter, `/:id`), `POST` (auto-ID), `PUT`/`PATCH`, and `DELETE`, with a **Reset Seed State** button.

### 6. Collection Runner, Load Tester & Monitors
- **Collection Runner**: Run collections with iterations, delays, CSV/JSON data files, live Chart.js latency/status charts, PDF report export, and full per-execution `ResponseViewer` inspection.
- **Load Tester & Security Fuzz**: Run concurrent load tests with live RPS/P95/P99 charts, inspect **Individual Call Outputs** with `RichJsonViewer`, run **Race Barrier** concurrency probes, and run **Security Fuzz** checks.
- **Scheduled Monitors**: Run periodic health/assertion checks against collections.

### 7. WebSocket / SSE & gRPC Studios
- **WebSocket / SSE**: Connect to `ws://`/`wss://` or Server-Sent Events streams and send/inspect messages live.
- **gRPC Studio**: Load `.proto` files, browse services/methods, send JSON payloads + metadata, and inspect responses.

### 8. Developer Tools Workbench (`#/tools` & `#/tools/<name>`)
Open `#/tools` for the **Tools Dashboard** (search, **Pin/Star** favorites, **Recent** strip, and **Copy Link** for direct `#/tools/<name>` bookmarks) or press `Alt+F` for **Full Screen** mode on any page or tool.
All panels feature draggable left/right `ResizableSplit` dividers (persisted in `localStorage`) and `Ctrl+F` / `Ctrl+H` Find & Replace:
- **Traffic & Replay**:
  - **Browser Tab API Recorder (CDP)** (`#/tools/browser-recorder`): Launch an Inspector Browser or attach to any open Chrome/Edge tab via CDP, record live HTTP/XHR/Fetch calls and **WebSocket frames**, inspect **TTFB/Download performance waterfalls**, `SLOW` (`>=500ms`) and `DUP` indicators, **Sync Auth** headers/cookies to your project, **Save Flow**, or **Save Collection** (automatically deduplicated by unique `method + URL` and named `<Tab Title> Collection`).
  - **Shadow Traffic Replay & Parity Diff**: Replay collection, proxy, or custom requests simultaneously against two environments (e.g. `UAT` vs. `localhost`) with `ignoreFields`, breaking-change detection, Markdown export, and **Open in Deep Diff**.
  - **Live Sequence & Flow Gen**: Capture traffic via the built-in **HTTP Proxy** (with **Chaos & Fault-Injection Rules** for `503`/latency/truncated JSON), History, or Collections → auto-generate a live **Mermaid Sequence Diagram** and convert it into an **Auto-Wired Flow** in 1 click.
  - **Contract Drift Guard**: Compare a baseline JSON contract against target JSON or a live URL to catch breaking field removals, type changes, and status mismatches.
- **Cloud & Messaging**:
  - **Azure Service Bus Local Emulator** (`#/tools/service-bus-emulator`): On-demand local **AMQP 1.0** broker (`$cbs` auth + `UseDevelopmentEmulator=true`) compatible with **.NET `Azure.Messaging.ServiceBus`** and other Azure SDKs. Includes a 1-click connection string & C# snippet, Queues/Topics manager, live JSON payload & `ApplicationProperties` inspector, Dead-Letter/Requeue/Purge actions, and HTTP REST push endpoint.
- **Architecture & Docs**:
  - **Architecture Designer** (`#/tools/architecture-designer`): Draw.io-style visual architecture canvas with **Azure, AWS, GCP, Kubernetes, Docker, Kafka, SaaS & Data** SVG icons, 10 shapes, drag-and-drop palette, direct port-to-port wiring, 8-point resize handles, multi-select & alignment, **1-click Auto-Layout (`LR`/`TB`)**, animated traffic flows, review status badges, multi-page tabs & layers, API collection linking, and **`.drawio` XML / Mermaid / SVG / PNG / JSON** import & export.
  - **Diagrams (Mermaid)**: Sequence, Flowchart, ERD, and State diagrams with SVG/PNG/PDF export and Flow import.
  - **Markdown Preview**: Offline GFM preview with tables, code blocks, file loading, and Print/PDF export.
- **JSON & Code**:
  - **JSON Preview**: Collapsible tree viewer, search, and click-to-copy JSONPath.
  - **JSON Query**: Query JSON using **SQL-over-JSON** (including automatic child tables for nested arrays like `SELECT * FROM installments WHERE isPaid = 1`) or **JSONPath**, with detected field chips, smart query hints, keyboard autocomplete (`Ctrl+Space`), and CSV export.
  - **JSON → Code**: Generate **C#** (with XML `<summary>` doc comments, `JsonPropertyName`/`Newtonsoft`, `record`, `required`, `init`, `DateTime`/`Guid`, `JsonIgnore`), **TypeScript**, **Python (Pydantic)**, **Go**, **Java**, **SQL**, and **YAML**.
  - **Deep Diff**: Compare JSON (with key-order & dynamic-field normalization), `.env`, and plain text.
  - **Folder Compare** (`#/tools/folder-compare`): WinMerge-style side-by-side directory diff (SHA-256 content, text-normalized, or fast metadata) and **Git Branch/Commit Ref** comparison, with Tree/Flat views, inline hunk merge (`Apply L → R` / `R → L`), CodeMirror Edit & Save (`Ctrl+S`), binary/image preview, dry-run **Folder Sync** preview, and `.patch`/HTML/CSV/Markdown export.
  - **CSV / JSON / MD / SQL**: Live table conversions and SQL formatting.
- **Patterns & Security**:
  - **Regex & Cron Lab**: Test regex with capture groups and inspect next 10 Cron runs.
  - **JWT Decoder & Quick Converters**: Inspect JWT claims/expiry and convert Base64, URL, UUID, and Epoch timestamps.
  - **QR Code Studio** (`#/tools/qr-studio`): Generate PNG/SVG QR codes (URL, Wi-Fi, JSON) and decode QR images locally.
  - **Stack Trace Analyzer** (`#/tools/stack-trace-analyzer`): Parse JS/Node, .NET/C#, Java, Python, Go, and Rust stack traces with persistent language selection, files/line numbers breakdown, and root-cause checks.
- **SQL & Database**:
  - **Database Table Designer** (`#/tools/table-designer`): Visual SQL schema/ERD designer for PostgreSQL, MySQL, MSSQL, and SQLite.
  - **JSON → SQL Insert** (`#/tools/json-to-sql`): Map JSON arrays to multi-dialect `INSERT` statements with JSON validation, syntax highlighting, `.json` upload, bulk dummy data generator, and saved presets.
- **Servers, Media & Utilities**:
  - **Webhook & Callback Catcher** (`#/tools/webhook-catcher`): Local RequestBin endpoints (`/hooks/:slug`) with raw-body HMAC-SHA256 verification and request replay.
  - **Image Size Reducer** (`#/tools/image-compressor`): Compress and resize PNG, JPEG, WebP, and pasted screenshots locally in the browser with ZIP download.
- **Additional & Scaffolded Tools**:
  - **Image Color Picker** (`#/tools/image-color-picker`): Image Color Picker developer tool (Architecture & Docs).
  - **Timezone & Timestamp** (`#/tools/timezone-converter`): Timezone & Timestamp developer tool (Patterns & Security).
  <!-- add-tool:readme -->

---

## Headless CLI & MCP Server

### CLI Collection Runner (CI/CD)
```bash
node devforge.cjs run <collection.json> [-e <environment.json>] [-n <iterations>] [--junit report.xml] [--html report.html] [--json report.json] [--bail]
```

### Stdio MCP Server (for AI Agents)
```bash
node devforge.cjs mcp
```
Exposed MCP tools (23 total):
- **Workspace & HTTP**: `get_workspace`, `create_collection`, `delete_collection`, `create_request`, `execute_http_request`, `run_collection`, `set_environment_variable`
- **Flows & Mocks**: `list_flows`, `create_flow`, `run_flow`, `configure_mock_route`, `stop_mock_server`, `run_load_test`
- **Import / Export**: `import_curl`, `import_openapi`, `export_openapi`
- **Replay, Contracts, JSON & Proxy**: `run_shadow_replay`, `check_contract_drift`, `query_json`, `generate_sequence_diagram`, `traffic_to_flow`, `start_proxy_capture`, `stop_proxy_capture`

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + Enter` | Send active HTTP request / Run JSON Query |
| `Ctrl + S` | Save active tab / tool state |
| `Ctrl + K` | Open Global Search (pages, tools, keywords & saved requests) |
| `Ctrl + Shift + F` | Global Find & Replace across collections |
| `Ctrl + F` / `Ctrl + H` | Find / Find & Replace in editors |
| `Ctrl + T` / `Ctrl + W` | New scratch tab / Close active tab |
| `Alt + F` | Toggle Full Screen mode (all pages & tools) |

---

## Verification & Tests

```bash
npm run verify        # Run typecheck, compact test summary, and production bundle
npm run test:summary  # Run tests with compact pass/fail/error-only output (supports feature filter, e.g. ui, mcp)
npm run stats         # Show tool, shared component, test group, and bundle inventory
npx tsc --noEmit
npm test
npm run build
npm run bundle
```

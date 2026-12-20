# LocalPost

**Fast, local-first, zero-signin API, WebSocket, gRPC, MCP & Developer Tools Workbench.**

LocalPost runs 100% locally on your machine (great for air-gapped / VDI environments) with zero cloud sync or accounts required. All workspaces, collections, environments, flows, and diagrams are stored as plain JSON files right alongside the app in `./localpost-data/`.

---

## Quick Start

### Development Mode
```bash
npm install
npm run dev
```
- Starts the Fastify backend and Vite React frontend concurrently.

### Production Build & Start
```bash
npm run build
npm start
```
- By default, set `PORT` if you want a custom port (e.g. `PORT=4315 node dist/server/index.js`).

### Single-File Portable Bundle
```bash
npm run bundle
node dist/localpost.cjs
```
- Builds a self-contained `dist/localpost.cjs` (with embedded UI) that runs anywhere with Node.js 22+.
- Override the data directory at any time with `LOCALPOST_DATA_DIR=/path/to/data`.

---

## Data Storage (`./localpost-data/`)

LocalPost stores its configuration and default workspace in `./localpost-data/` in your working directory:
- `localpost-data/config.json` — Global settings, feature toggles, and remembered project folders.
- `localpost-data/default-workspace/` — Active workspace (`project.json`, `collections/`, `environments/`, `flows.json`, `history.json`, `diagrams/`).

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
- **Code Snippets & `.http` Export**: Click **Code** to copy as `fetch`, `axios`, `curl`, `python`, `go`, or `http` (VS Code REST Client / JetBrains `.http` format with **Download `.http`**).

### 2. Collections, Import & Non-Destructive **Fetch**
- **Import (`Import` button)**: Supports **OpenAPI / Swagger** (JSON/YAML, URL or file), **Postman** Collections (`v2.0`/`v2.1`) & Environments, **Browser `.har`**, **Workspace Bundles**, and **cURL** commands.
- **Remembered Import Source & Fetch**: When importing from an OpenAPI URL or entering a **Local File Path**, LocalPost remembers the source. Click **Fetch** in `CollectionEditor` at any time to pull newly added endpoints **without overwriting or deleting** your existing requests, headers, auth, or test scripts.
- **Export**: Export any collection as **OpenAPI JSON**, **Typed TypeScript SDK** (`.sdk.ts`), **Node.js Stub Server** (`.server.mjs`), or **`.http` file** (`Export .http`).

### 3. API Flows (Visual Sequence Builder)
- Chain multiple HTTP requests, **Delay**, **Condition** (`if/else`), **Loop**, and **Parallel** branches.
- Use **⚡ Auto-Wire from Collection** to automatically detect tokens/IDs produced by earlier responses and wire `{{variables}}` into subsequent steps.
- Inspect every step's full `ResponseViewer` (body, preview, request/response headers, tests, and console logs) in the **Output** tab.

### 4. MCP Studio & Built-in LocalPost Agent MCP
- **Connect LocalPost MCP**: 1-click button in the MCP sidebar automatically enables the MCP feature if turned off and connects to the built-in server at `/mcp` (**23 tools** for AI agents).
- **External MCP Testing**: Connect to external `stdio` or `Streamable HTTP` MCP servers, auto-generate forms from tool JSON Schemas, inspect results with **`RichJsonViewer`** (Pretty, Tree, Search, and inline JSON Query), browse Resources/Prompts, view live logs, and load-test MCP tools.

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

### 8. Developer Tools Workbench (`Tools`)
All panels feature draggable left/right `ResizableSplit` dividers (persisted in `localStorage`) and `Ctrl+F` / `Ctrl+H` Find & Replace:
- **Traffic & Replay**:
  - **Shadow Traffic Replay & Parity Diff**: Replay collection, proxy, or custom requests simultaneously against two environments (e.g. `UAT` vs. `localhost`) with `ignoreFields`, breaking-change detection, Markdown export, and **Open in Deep Diff**.
  - **Live Sequence & Flow Gen**: Capture traffic via the built-in **HTTP Proxy** (with **Chaos & Fault-Injection Rules** for `503`/latency/truncated JSON), History, or Collections → auto-generate a live **Mermaid Sequence Diagram** and convert it into an **Auto-Wired Flow** in 1 click.
  - **Contract Drift Guard**: Compare a baseline JSON contract against target JSON or a live URL to catch breaking field removals, type changes, and status mismatches.
- **Architecture & Docs**:
  - **Diagrams (Mermaid)**: Sequence, Flowchart, ERD, and State diagrams with SVG/PNG/PDF export and Flow import.
  - **Markdown Preview**: Offline GFM preview with tables, code blocks, file loading, and Print/PDF export.
- **JSON & Code**:
  - **JSON Preview**: Collapsible tree viewer, search, and click-to-copy JSONPath.
  - **JSON Query**: Query JSON using **SQL-over-JSON** (including automatic child tables for nested arrays like `SELECT * FROM installments WHERE isPaid = 1`) or **JSONPath**, with detected field chips, smart query hints, keyboard autocomplete (`Ctrl+Space`), and CSV export.
  - **JSON → Code**: Generate **C#** (with XML `<summary>` doc comments, `JsonPropertyName`/`Newtonsoft`, `record`, `required`, `init`, `DateTime`/`Guid`, `JsonIgnore`), **TypeScript**, **Python (Pydantic)**, **Go**, **Java**, **SQL**, and **YAML**.
  - **Deep Diff**: Compare JSON (with key-order & dynamic-field normalization), `.env`, and plain text.
  - **CSV / JSON / MD / SQL**: Live table conversions and SQL formatting.
- **Patterns & Security**:
  - **Regex & Cron Lab**: Test regex with capture groups and inspect next 10 Cron runs.
  - **JWT Decoder & Quick Converters**: Inspect JWT claims/expiry and convert Base64, URL, UUID, and Epoch timestamps.

---

## Headless CLI & MCP Server

### CLI Collection Runner (CI/CD)
```bash
node dist/localpost.cjs run <collection.json> [-e <environment.json>] [-n <iterations>] [--junit report.xml] [--html report.html] [--json report.json] [--bail]
```

### Stdio MCP Server (for AI Agents)
```bash
node dist/localpost.cjs mcp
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
| `Ctrl + S` | Save active tab |
| `Ctrl + K` | Open Quick Switcher (pages & saved requests) |
| `Ctrl + Shift + F` | Global Find & Replace across collections |
| `Ctrl + F` / `Ctrl + H` | Find / Find & Replace in editors |
| `Ctrl + T` / `Ctrl + W` | New scratch tab / Close active tab |

---

## Verification & Tests

```bash
npx tsc --noEmit
npm test
npm run build
npm run bundle
```

import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Cpu,
  Database,
  ExternalLink,
  FolderGit2,
  Github,
  HelpCircle,
  Info,
  Layers,
  Lock,
  Package,
  Scale,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { UNIFIED_CATEGORIES, UNIFIED_TOOLS } from '../toolRegistry';

interface LibraryEntry {
  name: string;
  version: string;
  purpose: string;
  layer: 'Frontend UI' | 'Server & Protocols' | 'Tooling & Bundling';
}

interface ToolTechDetail {
  toolId: string;
  packages: string[];
  howItWorks: string;
}

const TOOL_TECH_MAP: Record<string, ToolTechDetail> = {
  http: {
    toolId: 'http',
    packages: ['undici (7.3.0)', 'codemirror (6.x)', '@faker-js/faker (10.6.0)', 'js-yaml (4.1.0)'],
    howItWorks: 'Executes HTTP/1.1 & HTTP/2 requests from the local Fastify/Node.js process (zero browser CORS), with CodeMirror editors, pm.test scripts, cookie jar, and OpenAPI/Swagger/cURL/Postman import.',
  },
  ws: {
    toolId: 'ws',
    packages: ['ws (8.23.3)', 'undici (7.3.0)'],
    howItWorks: 'Connects to WebSocket endpoints via ws and Server-Sent Events streams with live bidirectional message logs and JSON formatting.',
  },
  grpc: {
    toolId: 'grpc',
    packages: ['@grpc/grpc-js (1.14.7)', '@grpc/proto-loader (0.8.1)'],
    howItWorks: 'Loads .proto files dynamically with proto-loader and invokes unary RPC methods using native @grpc/grpc-js channels.',
  },
  mcp: {
    toolId: 'mcp',
    packages: ['@modelcontextprotocol/sdk (1.32.3)'],
    howItWorks: 'Connects to external stdio or Streamable HTTP MCP servers to inspect/call tools, resources & prompts, and includes a built-in 23-tool DevForge MCP server.',
  },
  environments: {
    toolId: 'environments',
    packages: ['node:fs/promises', '@faker-js/faker (10.6.0)'],
    howItWorks: 'Stores environment variables and secrets in local SQLite (./devforge-data/devforge.db) and resolves {{var}} and dynamic faker placeholders at runtime.',
  },
  flows: {
    toolId: 'flows',
    packages: ['undici (7.3.0)', 'quickjs-emscripten'],
    howItWorks: 'Chains multi-step API requests with JSONPath extraction, conditional branching, delays, loops, and failure-stop rules.',
  },
  runner: {
    toolId: 'runner',
    packages: ['undici (7.3.0)', 'chart.js (4.6.3)'],
    howItWorks: 'Runs entire collections sequentially or in parallel, aggregates pass/fail assertions, latency percentiles, and renders summary charts.',
  },
  'load-test': {
    toolId: 'load-test',
    packages: ['undici (7.3.0)', 'chart.js (4.6.3)', 'react-chartjs-2 (6.0.1)'],
    howItWorks: 'Fires concurrent HTTP workers, supports race-barrier concurrency & OWASP security fuzz probes, and plots throughput and p50/p95/p99 latency charts.',
  },
  monitors: {
    toolId: 'monitors',
    packages: ['undici (7.3.0)', 'ws (8.23.3)'],
    howItWorks: 'Schedules periodic endpoint health checks on the local server and streams live status/alert events to the UI via WebSockets.',
  },
  'shadow-replay': {
    toolId: 'shadow-replay',
    packages: ['undici (7.3.0)'],
    howItWorks: 'Replays requests simultaneously against two target environments (e.g. UAT vs localhost) and computes structural/breaking parity diffs with ignoreFields.',
  },
  'contract-guard': {
    toolId: 'contract-guard',
    packages: ['undici (7.3.0)', 'TypeScript schema inference'],
    howItWorks: 'Compares a baseline JSON contract against live responses or target payloads to flag removed fields, type mismatches, and breaking changes.',
  },
  mock: {
    toolId: 'mock',
    packages: ['fastify (5.2.1)', '@faker-js/faker (10.6.0)', 'js-yaml (4.1.0)'],
    howItWorks: 'Spins up a local Fastify mock server with path/query param matching, stateful CRUD resource stores, JS validation scripts, and OpenAPI generation.',
  },
  'service-bus-emulator': {
    toolId: 'service-bus-emulator',
    packages: ['rhea (3.0.5)', 'node:net', 'node:crypto'],
    howItWorks: 'Runs a local AMQP 1.0 broker implementing Azure MSSBCBS SASL & $cbs token handshakes so .NET Azure.Messaging.ServiceBus SDK connects with UseDevelopmentEmulator=true.',
  },
  'browser-recorder': {
    toolId: 'browser-recorder',
    packages: ['ws (8.23.3)', 'Chrome DevTools Protocol (CDP)'],
    howItWorks: 'Attaches to a Chrome/Edge tab over CDP, captures live HTTP/XHR/Fetch & WebSocket frames with TTFB waterfalls, and saves deduplicated Collections or Flows.',
  },
  'live-sequence': {
    toolId: 'live-sequence',
    packages: ['node:http', 'mermaid (13.0.0)'],
    howItWorks: 'Captures live traffic through the built-in HTTP proxy (with optional Chaos fault injection) and generates Mermaid sequence diagrams & auto-wired Flows.',
  },
  'architecture-designer': {
    toolId: 'architecture-designer',
    packages: ['React 19 SVG Engine', 'XMLSerializer / DOMParser', 'HTML5 Canvas'],
    howItWorks: 'Provides a Draw.io-style SVG canvas with Azure/AWS/GCP/DevOps icons, port-to-port wiring, auto-layout (LR/TB), .drawio XML import/export, Mermaid parsing, and PNG/SVG export.',
  },
  diagrams: {
    toolId: 'diagrams',
    packages: ['mermaid (13.0.0)', 'codemirror (6.x)'],
    howItWorks: 'Renders Sequence, Flowchart, ERD, and State diagrams offline using Mermaid 13 with live editing and SVG/PNG/PDF export.',
  },
  'md-preview': {
    toolId: 'md-preview',
    packages: ['codemirror (6.x)', 'GFM Renderer'],
    howItWorks: 'Previews GitHub Flavored Markdown tables, code blocks, and local .md files offline with Print/PDF export.',
  },
  'folder-compare': {
    toolId: 'folder-compare',
    packages: ['node:fs/promises', 'node:crypto (SHA-256)', 'codemirror (6.x)', 'git CLI'],
    howItWorks: 'Compares two directories or Git refs using SHA-256 content hashes, text normalization, or metadata, with inline hunk merging, binary preview, and sync plans.',
  },
  diff: {
    toolId: 'diff',
    packages: ['codemirror (6.x)', 'LCS Diff Engine'],
    howItWorks: 'Performs semantic JSON diffing (ignoring key order or dynamic timestamps), .env comparison, and plain-text line diffs.',
  },
  'json-preview': {
    toolId: 'json-preview',
    packages: ['React Tree Engine', 'codemirror (6.x)'],
    howItWorks: 'Parses large JSON payloads into a searchable, collapsible tree with 1-click JSONPath copying.',
  },
  'json-query': {
    toolId: 'json-query',
    packages: ['node:sqlite (built-in)', 'JSONPath Evaluator'],
    howItWorks: 'Loads JSON arrays into an in-memory SQLite database (auto-materializing nested arrays as child tables) for SQL-over-JSON and JSONPath queries with CSV export.',
  },
  json: {
    toolId: 'json',
    packages: ['codemirror (6.x)', 'AST Type Inference'],
    howItWorks: 'Infers nested types from JSON and generates C# (with XML doc comments & System.Text.Json/Newtonsoft), TypeScript, Python Pydantic, Go, Java, SQL, and YAML.',
  },
  'data-format': {
    toolId: 'data-format',
    packages: ['codemirror (6.x)', 'RFC 4180 CSV Parser'],
    howItWorks: 'Converts seamlessly between CSV, JSON, Markdown tables, and formatted SQL.',
  },
  'regex-cron': {
    toolId: 'regex-cron',
    packages: ['Native JS RegExp', 'Cron Schedule Evaluator'],
    howItWorks: 'Tests regular expressions with capture-group highlighting and computes the next 10 execution timestamps for cron expressions.',
  },
  'toolbox-jwt': {
    toolId: 'toolbox-jwt',
    packages: ['Base64URL Decoder', 'Web Crypto'],
    howItWorks: 'Decodes JWT headers, payloads, claims, and expiration timestamps completely offline without sending tokens to any website.',
  },
  'toolbox-conv': {
    toolId: 'toolbox-conv',
    packages: ['node:crypto / Web Crypto'],
    howItWorks: 'Converts Base64, URL encoding, UUID v4/v7, hashes, and Unix epoch timestamps locally.',
  },
};

const LIBRARIES: LibraryEntry[] = [
  { name: 'react / react-dom', version: '19.0.0', purpose: 'Component UI runtime & concurrent lazy loading', layer: 'Frontend UI' },
  { name: 'tailwindcss', version: '4.0.9', purpose: 'Utility-first styling with Dark & Light theme support', layer: 'Frontend UI' },
  { name: 'codemirror (@codemirror/*)', version: '6.x', purpose: 'Syntax-highlighted JSON, SQL, JS, XML, HTML & Markdown editors', layer: 'Frontend UI' },
  { name: 'mermaid', version: '13.0.0', purpose: 'Sequence, Flowchart, ERD & State diagram rendering', layer: 'Frontend UI' },
  { name: 'chart.js / react-chartjs-2', version: '4.6.3', purpose: 'Load tester latency percentiles & throughput charts', layer: 'Frontend UI' },
  { name: 'lucide-react', version: '0.475.0', purpose: 'Consistent vector iconography across the workbench', layer: 'Frontend UI' },

  { name: 'fastify & @fastify/static', version: '5.2.1', purpose: 'High-speed local HTTP server, REST APIs & static UI hosting', layer: 'Server & Protocols' },
  { name: 'undici', version: '7.3.0', purpose: 'HTTP/1.1 & HTTP/2 request execution with zero browser CORS', layer: 'Server & Protocols' },
  { name: 'ws', version: '8.23.3', purpose: 'WebSocket client testing, CDP recorder & real-time event bus', layer: 'Server & Protocols' },
  { name: '@grpc/grpc-js & proto-loader', version: '1.14.7', purpose: 'Proto-driven gRPC unary client & reflection calls', layer: 'Server & Protocols' },
  { name: '@modelcontextprotocol/sdk', version: '1.32.3', purpose: 'MCP Studio client & 23-tool headless stdio/HTTP MCP server', layer: 'Server & Protocols' },
  { name: 'rhea', version: '3.0.5', purpose: 'AMQP 1.0 broker for the local Azure Service Bus Emulator ($cbs)', layer: 'Server & Protocols' },
  { name: 'node:sqlite (built-in)', version: 'Node >=20', purpose: 'In-memory SQL-over-JSON query engine with automatic child tables', layer: 'Server & Protocols' },

  { name: '@faker-js/faker', version: '10.6.0', purpose: 'Realistic dynamic mock variables & OpenAPI payload generation', layer: 'Tooling & Bundling' },
  { name: 'js-yaml', version: '4.1.0', purpose: 'YAML / OpenAPI 3.x & Swagger 2.0 parsing and export', layer: 'Tooling & Bundling' },
  { name: 'typescript', version: '5.7.3', purpose: 'End-to-end strict type safety across client, server & shared types', layer: 'Tooling & Bundling' },
  { name: 'vite & vite-plugin-singlefile', version: '6.1.1', purpose: 'Frontend build & single-HTML inlining for zero-asset distribution', layer: 'Tooling & Bundling' },
  { name: 'esbuild', version: '0.28.2', purpose: 'Bundles the entire server & UI into a single dist/devforge.cjs CLI', layer: 'Tooling & Bundling' },
];

export function AboutPage({ onNavigate }: { onNavigate: (route: string) => void }) {
  return (
    <div className="flex-1 overflow-y-auto bg-zinc-950 text-zinc-100">
      <div className="w-full space-y-7 px-6 py-6">
        {/* Header Banner */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0.5 font-semibold text-indigo-300 [html.light_&]:border-indigo-200 [html.light_&]:bg-indigo-100 [html.light_&]:text-indigo-700">
                  <Info className="h-3 w-3" />
                  About DevForge Workbench
                </span>
                <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 font-mono text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-700">
                  v1.1.0
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-300 [html.light_&]:border-emerald-200 [html.light_&]:bg-emerald-100 [html.light_&]:text-emerald-700">
                  <Scale className="h-3 w-3" />
                  MIT Open Source
                </span>
              </div>
              <h1 className="text-2xl font-bold text-white [html.light_&]:text-slate-900">
                What is DevForge Workbench &amp; How It Works
              </h1>
              <p className="max-w-4xl text-xs leading-relaxed text-zinc-300 [html.light_&]:text-slate-600">
                <strong className="text-white [html.light_&]:text-slate-900">DevForge Workbench</strong> (<code className="text-indigo-400 [html.light_&]:text-indigo-600">devforge-workbench</code>) is an
                open-source, single-file Node.js developer workbench that brings API testing (REST, WebSocket, gRPC, MCP), local cloud emulation
                (Mock Server &amp; Azure Service Bus AMQP 1.0), visual architecture design (Draw.io-style &amp; Mermaid), WinMerge-style folder comparison,
                and JSON/code/security utilities into one fast local web app.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Home
              </button>
              <a
                href="https://github.com/anuj051998/devforge-workbench"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Github className="h-3.5 w-3.5" />
                GitHub
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://www.npmjs.com/package/devforge-workbench"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-800"
              >
                <Package className="h-3.5 w-3.5 text-rose-400" />
                npm
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </section>

        {/* Why It Was Built */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              Why DevForge Was Built
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                icon: Lock,
                color: 'text-emerald-400',
                title: 'Zero Sign-In & Air-Gapped Ready',
                desc: 'Modern API clients force cloud accounts and sync sensitive tokens/endpoints to remote servers. DevForge requires zero login and works offline in locked-down corporate/VDI networks.',
              },
              {
                icon: Zap,
                color: 'text-amber-400',
                title: 'One Workbench Instead of 8 Apps',
                desc: 'Stop juggling Postman, draw.io, WinMerge, jwt.io, regex testers, JSON-to-C# websites, and local message brokers. Everything shares one local workspace.',
              },
              {
                icon: FolderGit2,
                color: 'text-indigo-400',
                title: 'Git-Friendly File Storage',
                desc: 'Instead of opaque browser storage, collections, environments, flows, and architecture designs live as readable JSON in ./devforge-data/ so teams can commit and review them.',
              },
              {
                icon: Terminal,
                color: 'text-sky-400',
                title: 'Built for Humans & AI Agents',
                desc: 'Includes a headless CLI runner (dfw run) for CI/CD and a 23-tool stdio/HTTP MCP server (dfw mcp) so AI coding assistants can inspect and run your APIs.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white"
                >
                  <Icon className={`h-4 w-4 ${item.color}`} />
                  <h3 className="mt-2 text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400 [html.light_&]:text-slate-600">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* System Architecture & Storage */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              <Server className="h-4 w-4 text-indigo-400" />
              <span>Single-File Distribution</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400 [html.light_&]:text-slate-600">
              Vite + <code className="text-zinc-200 [html.light_&]:text-slate-800">vite-plugin-singlefile</code> inlines the React UI into one HTML file, and <code className="text-zinc-200 [html.light_&]:text-slate-800">esbuild</code> bundles the Fastify backend + UI into <code className="text-zinc-200 [html.light_&]:text-slate-800">dist/devforge.cjs</code> (~12 MB) with zero runtime <code className="text-zinc-200 [html.light_&]:text-slate-800">node_modules</code> required.
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              <BookOpen className="h-4 w-4 text-emerald-400" />
              <span>Server-Side Proxy Execution</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400 [html.light_&]:text-slate-600">
              Every HTTP, gRPC, WebSocket, and MCP call executes from the local Node.js server rather than the browser, eliminating CORS restrictions and supporting custom headers, TLS settings, and client certificates.
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>Real-Time WebSocket Bus</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400 [html.light_&]:text-slate-600">
              Background services (Mock Server hits, Proxy captures, Monitors, Collection Runs, Service Bus AMQP messages, and Console logs) stream live to the UI over <code className="text-zinc-200 [html.light_&]:text-slate-800">/ws/realtime</code>.
            </p>
          </div>
        </section>

        {/* Detailed Tool-by-Tool Breakdown + Packages Used */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              All {UNIFIED_TOOLS.length} Tools &amp; Packages Powering Each Tool
            </h2>
          </div>
          <div className="space-y-5">
            {UNIFIED_CATEGORIES.map((cat) => {
              const items = UNIFIED_TOOLS.filter((t) => t.category === cat);
              return (
                <div key={cat} className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400 [html.light_&]:text-indigo-600">
                    {cat} ({items.length})
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {items.map((tool) => {
                      const Icon = tool.icon;
                      const tech = TOOL_TECH_MAP[tool.id];
                      return (
                        <div
                          key={tool.id}
                          className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="rounded-lg bg-indigo-500/15 p-1.5 text-indigo-400 [html.light_&]:bg-indigo-100 [html.light_&]:text-indigo-600">
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div>
                                  <h3 className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                                    {tool.label}
                                  </h3>
                                  <div className="font-mono text-[10px] text-zinc-500">
                                    #/{tool.route}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onNavigate(tool.route)}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-indigo-500/50 hover:text-indigo-300 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-700"
                              >
                                Open
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="mt-2 text-[11px] leading-relaxed text-zinc-400 [html.light_&]:text-slate-600">
                              {tech?.howItWorks ?? tool.desc}
                            </p>
                          </div>

                          {tech && (
                            <div className="mt-3 flex flex-wrap gap-1 border-t border-zinc-800/70 pt-2.5 [html.light_&]:border-slate-100">
                              {tech.packages.map((pkg) => (
                                <span
                                  key={pkg}
                                  className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100 [html.light_&]:text-indigo-700"
                                >
                                  {pkg}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Libraries & Tech Stack Summary */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              Core Dependencies &amp; Tech Stack Summary
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {(['Frontend UI', 'Server & Protocols', 'Tooling & Bundling'] as const).map((layer) => (
              <div
                key={layer}
                className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 [html.light_&]:border-slate-200 [html.light_&]:bg-white"
              >
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                  {layer === 'Frontend UI' ? (
                    <ShieldCheck className="h-4 w-4 text-sky-400" />
                  ) : layer === 'Server & Protocols' ? (
                    <Server className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Database className="h-4 w-4 text-amber-400" />
                  )}
                  <span>{layer}</span>
                </div>
                <div className="space-y-2.5">
                  {LIBRARIES.filter((l) => l.layer === layer).map((lib) => (
                    <div
                      key={lib.name}
                      className="border-b border-zinc-800/70 pb-2 last:border-b-0 last:pb-0 [html.light_&]:border-slate-100"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono text-[11px] font-semibold text-indigo-300 [html.light_&]:text-indigo-700">
                          {lib.name}
                        </code>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600">
                          {lib.version}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 [html.light_&]:text-slate-600">
                        {lib.purpose}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

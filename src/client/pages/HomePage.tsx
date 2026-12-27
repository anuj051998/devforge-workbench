import {
  ArrowRight,
  BookOpen,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  FolderSearch,
  Github,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  Package,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { useToast } from '../components/ToastProvider';
import { UNIFIED_TOOLS } from '../toolRegistry';

export function HomePage({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { notify } = useToast();

  const copyCmd = (cmd: string, label: string) => {
    void navigator.clipboard.writeText(cmd);
    notify(`Copied ${label} to clipboard`, 'success');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-zinc-950 text-zinc-100">
      <div className="w-full space-y-6 px-6 py-6">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-gradient-to-br from-indigo-950/60 via-zinc-900 to-zinc-950 p-7 shadow-xl [html.light_&]:border-slate-200 [html.light_&]:from-indigo-50 [html.light_&]:via-white [html.light_&]:to-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0.5 font-semibold text-indigo-300 [html.light_&]:border-indigo-200 [html.light_&]:bg-indigo-100 [html.light_&]:text-indigo-700">
              <Sparkles className="h-3 w-3" />
              v1.1.0 · Open Source (MIT)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-300 [html.light_&]:border-emerald-200 [html.light_&]:bg-emerald-100 [html.light_&]:text-emerald-700">
              <ShieldCheck className="h-3 w-3" />
              100% Local-First · Optional Google Drive Sync
            </span>
            <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700">
              {UNIFIED_TOOLS.length} Built-in Tools
            </span>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <img src="/logo.svg" alt="DevForge Workbench Logo" className="h-11 w-11 shrink-0 rounded-xl shadow-md" />
            <h1 className="text-2xl font-bold tracking-tight text-white [html.light_&]:text-slate-900 sm:text-3xl">
              DevForge Workbench
            </h1>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-300 [html.light_&]:text-slate-600">
            A fast, zero-signin developer workbench for{' '}
            <strong className="text-white [html.light_&]:text-slate-900">REST, WebSocket, gRPC, MCP</strong>, local{' '}
            <strong className="text-white [html.light_&]:text-slate-900">Azure Service Bus AMQP 1.0</strong> emulation,{' '}
            <strong className="text-white [html.light_&]:text-slate-900">Draw.io-style Architecture Design</strong>,{' '}
            <strong className="text-white [html.light_&]:text-slate-900">Folder Compare</strong>, and{' '}
            <strong className="text-white [html.light_&]:text-slate-900">JSON/Code utilities</strong> — running completely on localhost.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('http')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-indigo-500"
            >
              <Send className="h-3.5 w-3.5" />
              Open HTTP Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-50"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-indigo-400 [html.light_&]:text-indigo-600" />
              Explore All {UNIFIED_TOOLS.length} Tools
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tools/architecture-designer')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-indigo-500/50 hover:bg-zinc-900 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-50"
            >
              <Layers className="h-3.5 w-3.5 text-sky-400 [html.light_&]:text-sky-600" />
              Architecture Designer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tools/service-bus-emulator')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-sky-500/50 hover:bg-zinc-900 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-50"
            >
              <Inbox className="h-3.5 w-3.5 text-sky-400 [html.light_&]:text-sky-600" />
              Service Bus Emulator
            </button>
            <button
              type="button"
              onClick={() => onNavigate('about')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-indigo-500/50 hover:bg-zinc-900 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-50"
            >
              <BookOpen className="h-3.5 w-3.5 text-indigo-400 [html.light_&]:text-indigo-600" />
              About &amp; Stack
            </button>
          </div>
        </section>

        {/* Core Pillars */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Zap,
              color: 'text-amber-400',
              title: 'Zero Cloud Lock-In',
              desc: 'No vendor lock-in, no telemetry, no CORS headaches. All workspaces live in local SQLite (./devforge-data/devforge.db) with optional Google Drive sync.',
            },
            {
              icon: Cpu,
              color: 'text-indigo-400',
              title: 'APIs, MCP & Flows',
              desc: 'Test REST, GraphQL, WebSocket, gRPC, and MCP servers. Chain requests in visual Flows or run load tests.',
            },
            {
              icon: Inbox,
              color: 'text-sky-400',
              title: 'Local Cloud Emulation',
              desc: 'Spin up stateful Mock Servers, HTTP Chaos Proxies, or a .NET-compatible Azure Service Bus AMQP 1.0 broker.',
            },
            {
              icon: FolderSearch,
              color: 'text-emerald-400',
              title: 'Architecture & Diffs',
              desc: 'Design cloud architectures with Azure/AWS/GCP icons, compare folders like WinMerge, and query JSON with SQL.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
              >
                <Icon className={`h-5 w-5 ${card.color}`} />
                <h2 className="mt-2.5 text-xs font-semibold text-zinc-100">{card.title}</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{card.desc}</p>
              </div>
            );
          })}
        </section>

        {/* Quick Start (npm & CLI) + Open Source Links */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Terminal className="h-4 w-4 text-emerald-400" />
                <span>Quick Start via npm</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyCmd(
                    'npm install devforge-workbench && npx devforge-workbench init && node devforge.cjs start',
                    'npm quick-start'
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-emerald-300 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100 [html.light_&]:text-emerald-800">
{`npm install devforge-workbench
npx devforge-workbench init
node devforge.cjs start`}
            </pre>
            <p className="text-[11px] text-zinc-400">
              Also includes a headless CLI collection runner (<code className="text-zinc-200">dfw run</code>) and a 23-tool stdio MCP server (<code className="text-zinc-200">dfw mcp</code>) for AI coding agents.
            </p>
          </div>

          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <BookOpen className="h-4 w-4 text-indigo-400" />
                <span>Open Source &amp; Community</span>
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-400">
                MIT-licensed. Contributions, bug reports, and feature ideas are welcome on GitHub.
              </p>
              <div className="mt-3 space-y-2">
                <a
                  href="https://github.com/anuj051998/devforge-workbench"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:border-indigo-500/50 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Github className="h-3.5 w-3.5" />
                    GitHub Repository
                  </span>
                  <ExternalLink className="h-3 w-3 text-zinc-500" />
                </a>
                <a
                  href="https://www.npmjs.com/package/devforge-workbench"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:border-indigo-500/50 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Package className="h-3.5 w-3.5 text-rose-400" />
                    npm: devforge-workbench
                  </span>
                  <ExternalLink className="h-3 w-3 text-zinc-500" />
                </a>
              </div>
            </div>

            <div className="border-t border-zinc-800 pt-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <Keyboard className="h-3 w-3" />
                <span>Shortcuts</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-zinc-400">
                <div><kbd className="rounded bg-zinc-800 px-1 font-mono text-zinc-200">Ctrl+K</kbd> Switcher</div>
                <div><kbd className="rounded bg-zinc-800 px-1 font-mono text-zinc-200">Ctrl+Enter</kbd> Send</div>
                <div><kbd className="rounded bg-zinc-800 px-1 font-mono text-zinc-200">Ctrl+S</kbd> Save</div>
                <div><kbd className="rounded bg-zinc-800 px-1 font-mono text-zinc-200">Alt+F</kbd> Fullscreen</div>
              </div>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-4 text-[11px] text-zinc-500">
          <div className="flex items-center gap-1.5">
            <Code2 className="h-3.5 w-3.5 text-indigo-400" />
            <span>DevForge Workbench · Built with React, Fastify, CodeMirror &amp; AMQP 1.0</span>
          </div>
          <span>MIT License · Local-First</span>
        </footer>
      </div>
    </div>
  );
}

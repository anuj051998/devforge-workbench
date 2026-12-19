import {
  ArrowLeft,
  Braces,
  GitCompare,
  Regex,
  Search,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import type { WorkbenchTabId } from '../../../shared/workbenchTypes';
import { CertInspector } from './components/CertInspector';
import { DeepDiffStudio } from './components/DeepDiffStudio';
import { DiagramStudio } from './components/DiagramStudio';
import { JsonExplorer } from './components/JsonExplorer';
import { RegexCronLab } from './components/RegexCronLab';

const TABS: Array<{
  id: WorkbenchTabId;
  shortLabel: string;
  label: string;
  icon: typeof Workflow;
}> = [
  { id: 'diagrams', shortLabel: 'Diagrams', label: 'Diagram Studio (Mermaid)', icon: Workflow },
  { id: 'diff', shortLabel: 'Diff', label: 'Deep Diff Studio', icon: GitCompare },
  { id: 'json', shortLabel: 'JSON', label: 'JSON / YAML Explorer', icon: Braces },
  { id: 'regex-cron', shortLabel: 'Regex', label: 'Regex & Cron Lab', icon: Regex },
  { id: 'cert', shortLabel: 'Certs', label: 'X.509 Cert Inspector', icon: ShieldCheck },
];

export function WorkbenchPage({
  project,
  initialTab = 'diagrams',
  onBackToDashboard,
  onOpenCommandPalette,
}: {
  project: ProjectData;
  initialTab?: WorkbenchTabId;
  onBackToDashboard: () => void;
  onOpenCommandPalette: () => void;
}) {
  const [activeTab, setActiveTab] = useState<WorkbenchTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Isolated Dev Workbench Left Rail */}
      <nav className="flex w-16 shrink-0 flex-col items-center justify-between border-r border-zinc-800 bg-zinc-950 py-3">
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onBackToDashboard}
            title="Back to All Tools (Alt+1)"
            className="mb-2 flex h-10 w-12 flex-col items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-[10px] text-zinc-300 hover:border-indigo-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="mt-0.5 font-medium">Tools</span>
          </button>

          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                title={t.label}
                className={`flex h-11 w-12 flex-col items-center justify-center rounded-lg text-[10px] transition ${
                  active
                    ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/40'
                    : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="mt-0.5 font-medium">{t.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Quick Switcher (Ctrl+K)"
          className="flex h-10 w-12 flex-col items-center justify-center rounded-lg text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
        >
          <Search className="h-4 w-4" />
          <span className="mt-0.5 font-medium">Ctrl+K</span>
        </button>
      </nav>

      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 py-2">
          <div className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-fuchsia-400" />
            <span className="text-xs font-semibold text-zinc-100">
              Dev Workbench
            </span>
            <span className="text-zinc-600">/</span>
            <span className="text-xs text-zinc-300">
              {TABS.find((t) => t.id === activeTab)?.label}
            </span>
          </div>
          <span className="text-[11px] text-zinc-500">
            100% Air-Gapped · Workspace: {project.name}
          </span>
        </div>

        {activeTab === 'diagrams' && <DiagramStudio project={project} />}
        {activeTab === 'diff' && <DeepDiffStudio />}
        {activeTab === 'json' && <JsonExplorer />}
        {activeTab === 'regex-cron' && <RegexCronLab />}
        {activeTab === 'cert' && <CertInspector />}
      </div>
    </div>
  );
}

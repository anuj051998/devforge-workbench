import { Braces, GitCompare, Regex, ShieldCheck, Workflow } from 'lucide-react';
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
  label: string;
  icon: typeof Workflow;
}> = [
  { id: 'diagrams', label: 'Diagram Studio (Mermaid)', icon: Workflow },
  { id: 'diff', label: 'Deep Diff Studio', icon: GitCompare },
  { id: 'json', label: 'JSON / YAML Explorer', icon: Braces },
  { id: 'regex-cron', label: 'Regex & Cron Lab', icon: Regex },
  { id: 'cert', label: 'X.509 Cert Inspector', icon: ShieldCheck },
];

export function WorkbenchPage({
  project,
  initialTab = 'diagrams',
}: {
  project: ProjectData;
  initialTab?: WorkbenchTabId;
}) {
  const [activeTab, setActiveTab] = useState<WorkbenchTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 pt-2">
        <div className="flex items-center gap-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'border-indigo-500 text-indigo-300'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
        <span className="pb-2 text-[10px] font-medium text-zinc-500">
          Air-Gapped Dev Workbench
        </span>
      </div>

      {activeTab === 'diagrams' && <DiagramStudio project={project} />}
      {activeTab === 'diff' && <DeepDiffStudio />}
      {activeTab === 'json' && <JsonExplorer />}
      {activeTab === 'regex-cron' && <RegexCronLab />}
      {activeTab === 'cert' && <CertInspector />}
    </div>
  );
}

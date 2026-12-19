import { Braces, Code2, GitCompare, Workflow, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { HttpRequestItem, ProjectData } from '../../shared/types';
import type { ToolsSeed, WorkbenchTabId } from '../../shared/workbenchTypes';
import { DevToolboxModal } from '../components/DevToolboxModal';
import { DeepDiffStudio } from '../tools/workbench/components/DeepDiffStudio';
import { DiagramStudio } from '../tools/workbench/components/DiagramStudio';
import { JsonExplorer } from '../tools/workbench/components/JsonExplorer';
import { JsonQueryPanel } from '../tools/workbench/components/JsonQueryPanel';

const TABS: Array<{
  id: WorkbenchTabId;
  label: string;
  icon: typeof Workflow;
}> = [
  { id: 'diagrams', label: 'Diagrams (Mermaid)', icon: Workflow },
  { id: 'json-query', label: 'JSON Query', icon: Braces },
  { id: 'diff', label: 'Deep Diff', icon: GitCompare },
  { id: 'json', label: 'JSON → C# / TS / Py / Go / SQL', icon: Code2 },
  { id: 'toolbox', label: 'JWT & Converters', icon: Wrench },
];

export function ToolsPage({
  project,
  seed,
  activeRequest,
}: {
  project: ProjectData;
  seed?: ToolsSeed | null;
  activeRequest?: HttpRequestItem | null;
}) {
  const [activeTab, setActiveTab] = useState<WorkbenchTabId>(seed?.tab ?? 'diagrams');

  useEffect(() => {
    if (seed?.tab) setActiveTab(seed.tab);
  }, [seed?.key, seed?.tab]);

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
          LocalPost Developer Tools
        </span>
      </div>

      {activeTab === 'diagrams' && (
        <DiagramStudio project={project} initialFlowId={seed?.flowId} seedKey={seed?.key} />
      )}
      {activeTab === 'json-query' && (
        <JsonQueryPanel initialJson={seed?.jsonText} seedKey={seed?.key} />
      )}
      {activeTab === 'diff' && (
        <DeepDiffStudio
          initialLeft={seed?.diffLeft}
          initialRight={seed?.diffRight}
          seedKey={seed?.key}
        />
      )}
      {activeTab === 'json' && (
        <JsonExplorer initialJson={seed?.jsonText} seedKey={seed?.key} />
      )}
      {activeTab === 'toolbox' && (
        <DevToolboxModal inline activeRequest={activeRequest} />
      )}
    </div>
  );
}

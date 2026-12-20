import {
  Activity,
  Braces,
  Code2,
  Eye,
  FileText,
  GitCompare,
  GitCompareArrows,
  KeyRound,
  RefreshCw,
  Regex,
  ShieldAlert,
  Table2,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { HttpRequestItem, ProjectData } from '../../shared/types';
import type { ToolsSeed, WorkbenchTabId } from '../../shared/workbenchTypes';
import { DevToolboxModal } from '../components/DevToolboxModal';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';
import { ContractGuardPanel } from '../tools/workbench/components/ContractGuardPanel';
import { DataFormatLab } from '../tools/workbench/components/DataFormatLab';
import { DeepDiffStudio } from '../tools/workbench/components/DeepDiffStudio';
import { DiagramStudio } from '../tools/workbench/components/DiagramStudio';
import { JsonExplorer } from '../tools/workbench/components/JsonExplorer';
import { JsonPreviewPanel } from '../tools/workbench/components/JsonPreviewPanel';
import { JsonQueryPanel } from '../tools/workbench/components/JsonQueryPanel';
import { LiveSequencePanel } from '../tools/workbench/components/LiveSequencePanel';
import { MarkdownPreviewPanel } from '../tools/workbench/components/MarkdownPreviewPanel';
import { RegexCronLab } from '../tools/workbench/components/RegexCronLab';
import { ShadowReplayPanel } from '../tools/workbench/components/ShadowReplayPanel';

type ToolSidebarItemId =
  | WorkbenchTabId
  | 'shadow-replay'
  | 'live-sequence'
  | 'contract-guard'
  | 'json-preview'
  | 'md-preview'
  | 'regex-cron'
  | 'data-format'
  | 'toolbox-jwt'
  | 'toolbox-conv';

interface ToolCategory {
  title: string;
  items: Array<{
    id: ToolSidebarItemId;
    label: string;
    desc: string;
    icon: typeof Workflow;
  }>;
}

const CATEGORIES: ToolCategory[] = [
  {
    title: 'Traffic & Replay',
    items: [
      {
        id: 'shadow-replay',
        label: 'Shadow Traffic Replay',
        desc: 'Dual-target parity & drift diff',
        icon: GitCompareArrows,
      },
      {
        id: 'live-sequence',
        label: 'Live Sequence & Flow Gen',
        desc: 'Capture traffic -> Diagram & Flow',
        icon: Activity,
      },
      {
        id: 'contract-guard',
        label: 'Contract Drift Guard',
        desc: 'Breaking schema change gate',
        icon: ShieldAlert,
      },
    ],
  },
  {
    title: 'Architecture & Docs',
    items: [
      {
        id: 'diagrams',
        label: 'Diagrams (Mermaid)',
        desc: 'Sequence, Flowchart, ERD & State',
        icon: Workflow,
      },
      {
        id: 'md-preview',
        label: 'Markdown Preview',
        desc: 'GFM tables, code & PDF export',
        icon: FileText,
      },
    ],
  },
  {
    title: 'JSON & Code',
    items: [
      {
        id: 'json-preview',
        label: 'JSON Preview',
        desc: 'Tree viewer, search & copy path',
        icon: Eye,
      },
      {
        id: 'json-query',
        label: 'JSON Query',
        desc: 'SQL & JSONPath over JSON',
        icon: Braces,
      },
      {
        id: 'json',
        label: 'JSON → Code (C# / TS / Py / Go / Java / SQL / YAML)',
        desc: 'Code & schema generator',
        icon: Code2,
      },
      {
        id: 'diff',
        label: 'Deep Diff',
        desc: 'JSON, .env & text compare',
        icon: GitCompare,
      },
      {
        id: 'data-format',
        label: 'CSV / JSON / MD / SQL',
        desc: 'Table converters & SQL format',
        icon: Table2,
      },
    ],
  },
  {
    title: 'Patterns & Security',
    items: [
      {
        id: 'regex-cron',
        label: 'Regex & Cron Lab',
        desc: 'Pattern tester & cron next runs',
        icon: Regex,
      },
      {
        id: 'toolbox-jwt',
        label: 'JWT Decoder',
        desc: 'Claims & expiry inspector',
        icon: KeyRound,
      },
      {
        id: 'toolbox-conv',
        label: 'Quick Converters',
        desc: 'Base64, URL, UUID & Epoch',
        icon: RefreshCw,
      },
    ],
  },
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
  const [selected, setSelected] = useState<ToolSidebarItemId>(
    seed?.tab === 'toolbox' ? 'toolbox-jwt' : seed?.tab ?? 'diagrams'
  );

  const [diffSeed, setDiffSeed] = useState<{
    left?: string;
    right?: string;
    key?: number;
  }>({});

  useEffect(() => {
    if (seed?.tab) {
      setSelected(seed.tab === 'toolbox' ? 'toolbox-jwt' : seed.tab);
    }
  }, [seed?.key, seed?.tab]);

  return (
    <div className="flex flex-1 overflow-hidden bg-zinc-950">
      <CollapsibleSidePanel title="Developer Tools" widthClass="w-60">
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          {CATEGORIES.map((cat) => (
            <div key={cat.title}>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {cat.title}
              </div>
              <div className="space-y-1">
                {cat.items.map((item) => {
                  const Icon = item.icon;
                  const active = selected === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelected(item.id)}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                        active
                          ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                          : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {item.label}
                        </div>
                        <div className="truncate text-[10px] text-zinc-500">
                          {item.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSidePanel>

      <div className="flex flex-1 flex-col overflow-hidden">
        {selected === 'shadow-replay' && (
          <ShadowReplayPanel
            project={project}
            onOpenDeepDiff={(leftText, rightText) => {
              setDiffSeed({ left: leftText, right: rightText, key: Date.now() });
              setSelected('diff');
            }}
          />
        )}
        {selected === 'live-sequence' && <LiveSequencePanel project={project} />}
        {selected === 'contract-guard' && <ContractGuardPanel />}
        {selected === 'diagrams' && (
          <DiagramStudio
            project={project}
            initialFlowId={seed?.flowId}
            seedKey={seed?.key}
          />
        )}
        {selected === 'md-preview' && <MarkdownPreviewPanel />}
        {selected === 'json-preview' && <JsonPreviewPanel />}
        {selected === 'json-query' && (
          <JsonQueryPanel initialJson={seed?.jsonText} seedKey={seed?.key} />
        )}
        {selected === 'diff' && (
          <DeepDiffStudio
            initialLeft={diffSeed.left ?? seed?.diffLeft}
            initialRight={diffSeed.right ?? seed?.diffRight}
            seedKey={diffSeed.key ?? seed?.key}
          />
        )}
        {selected === 'json' && (
          <JsonExplorer initialJson={seed?.jsonText} seedKey={seed?.key} />
        )}
        {selected === 'data-format' && <DataFormatLab />}
        {selected === 'regex-cron' && <RegexCronLab />}
        {(selected === 'toolbox' ||
          selected === 'toolbox-jwt' ||
          selected === 'toolbox-conv') && (
          <DevToolboxModal
            inline
            activeRequest={activeRequest}
            initialTab={selected === 'toolbox-conv' ? 'converters' : 'jwt'}
          />
        )}
      </div>
    </div>
  );
}

import {
  Braces,
  Clipboard,
  Code2,
  Copy,
  Cpu,
  GitBranch,
  Plus,
  RefreshCw,
  Replace,
  Scissors,
  Search,
  Send,
  Sparkles,
  Wand2,
  Workflow,
  Wrench,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from './ToastProvider';

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  icon?: typeof Copy;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface ContextMenuSection {
  title?: string;
  items: ContextMenuItem[];
}

interface ContextMenuApi {
  openCustomMenu: (e: MouseEvent | React.MouseEvent, sections: ContextMenuSection[]) => void;
}

const ContextMenuContext = createContext<ContextMenuApi>({
  openCustomMenu: () => {},
});

export function useAppContextMenu() {
  return useContext(ContextMenuContext);
}

/**
 * Hook for pages and components to attach declarative right-click context menu options.
 * Returns `openMenu` and `getContextMenuProps(sections?)` to spread onto any element.
 */
export function useContextProvider(
  defaultSections?: ContextMenuSection[] | (() => ContextMenuSection[])
) {
  const { openCustomMenu } = useContext(ContextMenuContext);

  const openMenu = useCallback(
    (e: MouseEvent | React.MouseEvent, overrideSections?: ContextMenuSection[]) => {
      const resolved =
        overrideSections ??
        (typeof defaultSections === 'function' ? defaultSections() : defaultSections ?? []);
      openCustomMenu(e, resolved);
    },
    [openCustomMenu, defaultSections]
  );

  const getContextMenuProps = useCallback(
    (overrideSections?: ContextMenuSection[]) => ({
      onContextMenu: (e: React.MouseEvent) => openMenu(e, overrideSections),
    }),
    [openMenu]
  );

  return { openMenu, openCustomMenu: openMenu, getContextMenuProps };
}

interface AppGlobalHandlers {
  onNewRequest: () => void;
  onOpenCommandPalette: () => void;
  onOpenFindReplace: () => void;
  onOpenDevToolbox: () => void;
  onNavigate: (page: 'http' | 'flows' | 'mcp' | 'tools' | 'settings') => void;
  onSendJsonToTools: (tab: 'json-query' | 'json', jsonText: string) => void;
}

function tryParseJson(txt: string): string | null {
  const trimmed = txt.trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) return null;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return null;
  }
}

export function ContextMenuProvider({
  children,
  handlers,
}: {
  children: ReactNode;
  handlers?: AppGlobalHandlers;
}) {
  const { notify } = useToast();
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [sections, setSections] = useState<ContextMenuSection[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback(() => {
    setMenuPos(null);
  }, []);

  const positionAndOpen = useCallback(
    (clientX: number, clientY: number, nextSections: ContextMenuSection[]) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const estimatedW = 240;
      const estimatedH = Math.min(420, nextSections.reduce((acc, s) => acc + s.items.length * 30 + 24, 16));
      const x = clientX + estimatedW > vw ? Math.max(8, vw - estimatedW - 8) : clientX;
      const y = clientY + estimatedH > vh ? Math.max(8, vh - estimatedH - 8) : clientY;
      setSections(nextSections.filter((s) => s.items.length > 0));
      setMenuPos({ x, y });
    },
    []
  );

  const buildGlobalSection = useCallback((): ContextMenuSection => {
    if (!handlers) return { items: [] };
    return {
      title: 'DevForge',
      items: [
        {
          id: 'g-new-req',
          label: 'New HTTP Request',
          shortcut: 'Ctrl+T',
          icon: Plus,
          onClick: handlers.onNewRequest,
        },
        {
          id: 'g-palette',
          label: 'Quick Switcher',
          shortcut: 'Ctrl+K',
          icon: Search,
          onClick: handlers.onOpenCommandPalette,
        },
        {
          id: 'g-find',
          label: 'Global Find & Replace',
          shortcut: 'Ctrl+Shift+F',
          icon: Replace,
          onClick: handlers.onOpenFindReplace,
        },
        {
          id: 'g-toolbox',
          label: 'JWT & Converters',
          icon: Wrench,
          onClick: handlers.onOpenDevToolbox,
        },
        {
          id: 'g-http',
          label: 'Go to HTTP Studio',
          icon: Send,
          onClick: () => handlers.onNavigate('http'),
        },
        {
          id: 'g-flows',
          label: 'Go to API Flows',
          icon: GitBranch,
          onClick: () => handlers.onNavigate('flows'),
        },
        {
          id: 'g-mcp',
          label: 'Go to MCP Studio',
          icon: Cpu,
          onClick: () => handlers.onNavigate('mcp'),
        },
        {
          id: 'g-tools',
          label: 'Go to Tools (Diagrams / JSON / Diff)',
          icon: Workflow,
          onClick: () => handlers.onNavigate('tools'),
        },
        {
          id: 'g-reload',
          label: 'Reload Workspace',
          icon: RefreshCw,
          onClick: () => window.location.reload(),
        },
      ],
    };
  }, [handlers]);

  const openCustomMenu = useCallback(
    (e: MouseEvent | React.MouseEvent, customSections: ContextMenuSection[]) => {
      if (e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      positionAndOpen(e.clientX, e.clientY, [...customSections, buildGlobalSection()]);
    },
    [positionAndOpen, buildGlobalSection]
  );

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      // Shift + Right-Click opens native browser DevTools menu
      if (e.shiftKey) return;
      e.preventDefault();

      const target = e.target as HTMLElement | null;
      const built: ContextMenuSection[] = [];

      // 1. Editable or read-only input / textarea / CodeMirror editor context
      const cmContent = target?.closest('.cm-content') as HTMLElement | null;
      if (
        target &&
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
        !target.disabled
      ) {
        const el = target;
        const isReadOnly = el.readOnly;
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? 0;
        const selected = el.value.slice(start, end);
        const prettyJson = tryParseJson(selected || el.value);

        const replaceSelection = (text: string) => {
          if (isReadOnly) return;
          const nativeSetter = Object.getOwnPropertyDescriptor(
            el instanceof HTMLTextAreaElement
              ? HTMLTextAreaElement.prototype
              : HTMLInputElement.prototype,
            'value'
          )?.set;
          const next = el.value.slice(0, start) + text + el.value.slice(end);
          nativeSetter?.call(el, next);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.focus();
          el.setSelectionRange(start + text.length, start + text.length);
        };

        const editItems: ContextMenuItem[] = [
          ...(!isReadOnly
            ? [
                {
                  id: 'ed-cut',
                  label: 'Cut',
                  shortcut: 'Ctrl+X',
                  icon: Scissors,
                  disabled: !selected,
                  onClick: () => {
                    navigator.clipboard.writeText(selected);
                    replaceSelection('');
                  },
                },
              ]
            : []),
          {
            id: 'ed-copy',
            label: 'Copy',
            shortcut: 'Ctrl+C',
            icon: Copy,
            disabled: !selected && !el.value,
            onClick: () => navigator.clipboard.writeText(selected || el.value),
          },
          ...(!isReadOnly
            ? [
                {
                  id: 'ed-paste',
                  label: 'Paste',
                  shortcut: 'Ctrl+V',
                  icon: Clipboard,
                  onClick: async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      replaceSelection(clip);
                    } catch {
                      notify('Clipboard permission denied', 'error');
                    }
                  },
                },
              ]
            : []),
          {
            id: 'ed-selall',
            label: 'Select All',
            shortcut: 'Ctrl+A',
            onClick: () => {
              el.focus();
              el.select();
            },
          },
        ];

        if (!isReadOnly && prettyJson) {
          editItems.push({
            id: 'ed-fmt',
            label: 'Format JSON',
            icon: Wand2,
            onClick: () => {
              if (selected) {
                replaceSelection(prettyJson);
              } else {
                const nativeSetter = Object.getOwnPropertyDescriptor(
                  el instanceof HTMLTextAreaElement
                    ? HTMLTextAreaElement.prototype
                    : HTMLInputElement.prototype,
                  'value'
                )?.set;
                nativeSetter?.call(el, prettyJson);
                el.dispatchEvent(new Event('input', { bubbles: true }));
              }
            },
          });
        }

        if (!isReadOnly) {
          editItems.push(
            {
              id: 'ed-guid',
              label: 'Insert {{$guid}}',
              icon: Sparkles,
              onClick: () => replaceSelection('{{$guid}}'),
            },
            {
              id: 'ed-ts',
              label: 'Insert {{$timestamp}}',
              icon: Sparkles,
              onClick: () => replaceSelection('{{$timestamp}}'),
            }
          );
        } else if (prettyJson) {
          editItems.push(
            {
              id: 'ed-jq',
              label: 'Query in JSON Query',
              icon: Braces,
              onClick: () => handlers?.onSendJsonToTools('json-query', prettyJson),
            },
            {
              id: 'ed-cs',
              label: 'Convert to C# / TS Class',
              icon: Code2,
              onClick: () => handlers?.onSendJsonToTools('json', prettyJson),
            }
          );
        }

        built.push({ title: isReadOnly ? 'Viewer' : 'Editor', items: editItems });
      } else if (cmContent) {
        const selectionText = window.getSelection()?.toString() ?? '';
        const cmText = cmContent.innerText ?? '';
        const parsedJson = tryParseJson(selectionText || cmText);
        const isEditableCm = cmContent.getAttribute('contenteditable') === 'true';
        const insertIntoCm = (text: string) => {
          cmContent.focus();
          document.execCommand?.('insertText', false, text);
        };
        const cmItems: ContextMenuItem[] = [
          {
            id: 'cm-copy',
            label: 'Copy Selection',
            shortcut: 'Ctrl+C',
            icon: Copy,
            disabled: !selectionText,
            onClick: () => {
              void navigator.clipboard.writeText(selectionText);
              notify('Copied to clipboard', 'success');
            },
          },
          {
            id: 'cm-copy-all',
            label: 'Copy All Editor Text',
            icon: Copy,
            disabled: !cmText.trim(),
            onClick: () => {
              void navigator.clipboard.writeText(cmText);
              notify('Copied editor text', 'success');
            },
          },
          ...(isEditableCm
            ? [
                {
                  id: 'cm-paste',
                  label: 'Paste',
                  shortcut: 'Ctrl+V',
                  icon: Clipboard,
                  onClick: async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      insertIntoCm(clip);
                    } catch {
                      notify('Clipboard permission denied', 'error');
                    }
                  },
                },
                {
                  id: 'cm-guid',
                  label: 'Insert {{$guid}}',
                  icon: Sparkles,
                  onClick: () => insertIntoCm('{{$guid}}'),
                },
                {
                  id: 'cm-ts',
                  label: 'Insert {{$timestamp}}',
                  icon: Sparkles,
                  onClick: () => insertIntoCm('{{$timestamp}}'),
                },
              ]
            : []),
        ];
        if (parsedJson) {
          cmItems.push(
            {
              id: 'cm-jq',
              label: 'Query in JSON Query',
              icon: Braces,
              onClick: () => handlers?.onSendJsonToTools('json-query', parsedJson),
            },
            {
              id: 'cm-cs',
              label: 'Convert to C# / TS Class',
              icon: Code2,
              onClick: () => handlers?.onSendJsonToTools('json', parsedJson),
            }
          );
        }
        built.push({ title: 'Code Editor', items: cmItems });
      } else {
        const btnOrLink = target?.closest('button, a[href]') as HTMLElement | null;
        if (btnOrLink) {
          const label = btnOrLink.textContent?.trim() || btnOrLink.getAttribute('title') || '';
          const href = btnOrLink.getAttribute('href');
          const actionItems: ContextMenuItem[] = [
            {
              id: 'act-trigger',
              label: label ? `Trigger "${label.slice(0, 28)}"` : 'Activate',
              onClick: () => btnOrLink.click(),
            },
          ];
          if (label) {
            actionItems.push({
              id: 'act-copy-label',
              label: 'Copy Label',
              icon: Copy,
              onClick: () => void navigator.clipboard.writeText(label),
            });
          }
          if (href) {
            actionItems.push({
              id: 'act-copy-href',
              label: 'Copy Link',
              icon: Copy,
              onClick: () => void navigator.clipboard.writeText(href),
            });
          }
          built.push({ title: 'Action', items: actionItems });
        }

        // 2. Selected text on page
        const selectionText = window.getSelection()?.toString() ?? '';
        if (selectionText.trim()) {
          const selItems: ContextMenuItem[] = [
            {
              id: 'sel-copy',
              label: 'Copy Selection',
              shortcut: 'Ctrl+C',
              icon: Copy,
              onClick: () => {
                navigator.clipboard.writeText(selectionText);
                notify('Copied to clipboard', 'success');
              },
            },
          ];
          const parsedJson = tryParseJson(selectionText);
          if (parsedJson) {
            selItems.push(
              {
                id: 'sel-jq',
                label: 'Query in JSON Query',
                icon: Braces,
                onClick: () => handlers?.onSendJsonToTools('json-query', parsedJson),
              },
              {
                id: 'sel-cs',
                label: 'Convert to C# / TS Class',
                icon: Code2,
                onClick: () => handlers?.onSendJsonToTools('json', parsedJson),
              }
            );
          }
          built.push({ title: 'Selection', items: selItems });
        }
      }

      built.push(buildGlobalSection());
      positionAndOpen(e.clientX, e.clientY, built);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };

    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [buildGlobalSection, closeMenu, handlers, notify, positionAndOpen]);

  return (
    <ContextMenuContext.Provider value={{ openCustomMenu }}>
      {children}
      {menuPos && sections.length > 0 && (
        <div
          ref={menuRef}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: menuPos.x, top: menuPos.y }}
          className="pointer-events-auto fixed z-[9999] max-h-[80vh] min-w-56 max-w-72 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950/95 py-1.5 shadow-2xl backdrop-blur-md"
        >
          {sections.map((sec, sIdx) => (
            <div key={sIdx}>
              {sIdx > 0 && <div className="my-1 border-t border-zinc-800/80" />}
              {sec.title && (
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {sec.title}
                </div>
              )}
              {sec.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => {
                      closeMenu();
                      item.onClick();
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs transition ${
                      item.disabled
                        ? 'cursor-not-allowed text-zinc-600'
                        : item.danger
                          ? 'text-rose-400 hover:bg-rose-500/10'
                          : 'text-zinc-200 hover:bg-indigo-500/15 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {Icon ? (
                        <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      ) : (
                        <span className="w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.shortcut && (
                      <kbd className="shrink-0 font-mono text-[10px] text-zinc-500">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="mt-1 border-t border-zinc-800/70 px-3 pt-1 text-[9px] text-zinc-600">
            Tip: Shift + Right-Click for browser menu
          </div>
        </div>
      )}
    </ContextMenuContext.Provider>
  );
}

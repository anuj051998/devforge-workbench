# DevForge Workbench — Agent Instructions & Repository Rules

DevForge Workbench (`devforge-workbench` / `dfw`) is a local-first, zero-signin API, WebSocket, gRPC, MCP, Azure Service Bus, Architecture Designer, and Developer Tools workbench built with React 19, Vite, Tailwind CSS v4, CodeMirror 6, and Fastify 5.

## Repository Structure

- `src/client/tools/<tool-name>/` — Self-contained folder per tool with an `index.ts` barrel export.
- `src/client/components/shared/` — Reusable UI primitives (`LoadingSpinner`, `ScopedEnvManager`, `VariableInput`, `EditableTable`, `JsonViewer`, `StatusBadge`, `ToggleSwitch`, `RichTooltip`, `Charts`, `CollapsibleSidePanel`, `ScriptEditorPanel`, `HttpMethod`, `InfoHint`, `GlobalRichTooltip`) plus the Radix-backed design system in `src/client/components/shared/ui/` (`Accordion`, `AlertDialog`, `Badge`, `Button`, `Callout`, `Card`, `Checkbox`, `CheckboxCards`, `Collapsible`, `ContextMenu`, `Dialog`, `DropdownMenu`, `HoverCard`, `Input`/`TextField`, `Popover`, `Progress`, `ScrollArea`, `Select`/`AppSelect`, `Skeleton`, `Slider`, `Spinner`, `Switch`, `Table`, `Tabs`, `Textarea`/`TextArea`, `Tooltip`).
- `src/client/hooks/` — Reusable React hooks (`useClipboard`, `useAsyncAction`, `useElapsedTimer`, `useDebouncedValue`, `useEscapeKey`, `useContextProvider`).
- `src/client/components/` — App-wide providers and modals (`ToastProvider`, `ContextMenuProvider`, `Modals`, `Layout`, etc.).
- `src/client/pages/` — Top-level route pages (`HomePage`, `ToolsPage`, `AboutPage`, `SettingsPage`, `HttpStudioPage`, etc.).
- `src/client/toolRegistry.ts` — Central metadata registry for all 29 unified tools and categories.
- `src/shared/workbenchTypes.ts` — Shared TypeScript types across client and server.
- `src/server/` — Fastify backend (`index.ts`, controllers, runners, MCP server, Service Bus emulator, storage).
- `tests/` — Feature-grouped Node.js + JSDOM unit/UI tests (`tests/core/`, `tests/e2e/`, `tests/folder-compare/`, `tests/mcp/`, `tests/mock-server/`, `tests/proxy-schema/`, `tests/shadow-sequence/`, `tests/ui/`, `tests/workbench/`).

## Core Architecture & Engineering Rules

1. **Local-First Persistence (No Browser Storage for Workspace Data)**
   - Persist collections, environments, MCP profiles, flows, and workbench state on disk via the server (`devforge-data/*.json`), never in browser `localStorage` or `IndexedDB`.
2. **Code-Splitting & Lazy Loading**
   - Client tools under `src/client/tools/<tool-name>/` must be lazy-loaded via `React.lazy` / dynamic `import()`.
   - Heavy server modules and optional emulators (like the built-in MCP server) must be loaded on demand, not eagerly at startup.
3. **Polling-First Realtime Updates**
   - `realtimeClient` defaults to HTTP polling and upgrades to WebSocket only when live streaming features require it.
4. **Creating & Reusing Common Components**
   - Always reuse `src/client/components/shared/*` (`LoadingSpinner`, `ScopedEnvManager`, `VariableInput`, `EditableTable`, `JsonViewer`, `StatusBadge`, `ToggleSwitch`, `RichTooltip`, `Charts`, `CollapsibleSidePanel`, `ScriptEditorPanel`, `HttpMethod`, `InfoHint`, `GlobalRichTooltip`) instead of duplicating UI primitives.
   - When a UI pattern repeats across two or more tools or pages, extract it into a common reusable component under `src/client/components/shared/`.
5. **Theme Options (Light & Dark Support)**
   - Every new or edited UI component must work cleanly in both Dark and Light (`html.light`) themes.
   - Use theme-aware classes or `html.light` overrides in `src/client/index.css`; never hardcode dark-only backgrounds, borders, or text colors without light-mode counterparts, and verify focus/hover states in both themes.
6. **Context Menu Integration (`ContextMenuProvider`)**
   - Ensure interactive inputs, textareas, CodeMirror editors (`.cm-content`), buttons, links, collections, folders, and list items integrate cleanly with `ContextMenuProvider`.
   - Use `useContextProvider` (`getContextMenuProps` / `openMenu`) from `ContextMenuProvider` for domain-specific right-click actions (rename, duplicate, delete, add subfolder, copy, insert variables, etc.).
7. **Test Cases for Every Change**
   - Every new feature, fix, or tool must include unit/API and JSDOM UI tests under the appropriate `tests/<feature>/` and `tests/ui/<feature>.test.tsx` files, covering buttons, loading spinners, context menus, theme/hover tooltips, and error states.
8. **Git & Release Hygiene**
   - Never push directly to `main`; work on feature branches unless explicitly asked to merge/push.
   - Keep `dist/` and `devforge-data/*` untracked.

## Verification Commands

Always run these after code changes before reporting completion:
- Typecheck: `npx tsc --noEmit`
- Unit & JSDOM UI suite: `npm test`
- Production bundle (Vite + code-split server + `dist/devforge.cjs`): `npm run bundle`

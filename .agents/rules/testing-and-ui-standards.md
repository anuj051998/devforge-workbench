---
description: Rules for creating unit, API, and UI test cases and verifying builds in DevForge Workbench.
---

# Testing & Verification Rules

## 1. Feature-Grouped Test Organization
- **Server / Core / Feature tests**: Place tests in the matching folder under `tests/` (`tests/core/`, `tests/e2e/`, `tests/folder-compare/`, `tests/mcp/`, `tests/mock-server/`, `tests/proxy-schema/`, `tests/shadow-sequence/`, `tests/workbench/`).
- **UI component & interaction tests (`tests/ui/`)**: Place React + JSDOM tests in the matching feature file using `uiTestHelper.ts`:
  - `tests/ui/contextMenu.test.tsx` — right-click menus on inputs, editors, buttons, collections, and folders.
  - `tests/ui/homeAndAbout.test.tsx` — landing page, about page, tool counts, `LoadingSpinner`, `realtimeClient`.
  - `tests/ui/importAndStudios.test.tsx` — `ImportModal` loader/import flow, HTTP/WS/gRPC/Service Bus studios.
  - `tests/ui/mcpFoldersAndEnv.test.tsx` — MCP folder/subfolder creation, isolation, and folder-scoped envs.
  - `tests/ui/toolsHub.test.tsx` — Tools Hub search, category filters, pinning, and rendering all tools.
  - `tests/ui/variableHoverAndEnv.test.tsx` — `VariableInput` / `KeyValueEditor` hover tooltips and `ScopedEnvManager`.
  - `tests/ui/workbenchTools.test.tsx` — SVG Studio, Text Transformer, Log Viewer, JSON tools, etc.

## 2. What Every New Test Must Cover
- **Interactive controls**: Verify every new button, dropdown, modal, tab, and form action actually updates state or triggers the expected API call.
- **Loading & error states**: Assert that async actions display `LoadingSpinner` / loading indicators and surface errors cleanly via `ToastProvider` or inline banners.
- **Context menus & hover tooltips**: Test right-click menu items and variable resolution tooltips when touching inputs, editors, or list items.
- **Tool count sync**: Whenever tools are added or removed, update tool count assertions in `tests/ui/homeAndAbout.test.tsx` and `tests/ui/toolsHub.test.tsx`.

## 3. Mandatory Verification Before Completion
Run `npm run verify` (which executes `tsc --noEmit`, `scripts/test-summary.mjs`, and `npm run bundle` with compact stats and error-only output) or run the individual commands:
1. `npx tsc --noEmit`
2. `npm run test:summary` (or `npm test` for full TAP output)
3. `npm run bundle`
4. `npm run stats` (optional inventory check)

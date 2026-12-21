---
name: devforge-developer
description: >-
  Repo-specific workflow for developing, debugging, and verifying features in
  DevForge Workbench. Use when modifying client tools, server endpoints, shared
  components, themes, context menus, or tests in this repository.
---

# DevForge Workbench Developer Workflow

Follow this procedure when implementing or fixing features in DevForge Workbench:

## 1. Locate Existing Patterns First
- Client tools: `src/client/tools/<tool-name>/`
- Shared UI components: `src/client/components/shared/`
- Global providers & CSS themes: `src/client/components/ContextMenuProvider.tsx`, `src/client/components/ToastProvider.tsx`, `src/client/index.css`
- Server handlers & runners: `src/server/` and `src/server/controllers/`
- Shared types: `src/shared/workbenchTypes.ts`
- Tool count & metadata: `src/client/toolRegistry.ts`, `src/client/pages/ToolsPage.tsx`, `src/client/pages/HomePage.tsx`, `src/client/pages/AboutPage.tsx`

## 2. Implementation Standards
- **Common components**: Reuse `LoadingSpinner`, `ScopedEnvManager`, `VariableInput`, `JsonViewer`, and `EditableTable` — extract new shared primitives into `src/client/components/shared/` if a pattern is used in 2+ places.
- **Theme options**: Support both Dark and Light (`html.light`) themes in `src/client/index.css` and component classes.
- **Context menus**: Wire `ContextMenuProvider` (`openContextMenu`) on new collections, folders, list items, inputs, and CodeMirror editors.
- **Local-first**: Persist workspace/tool state in `devforge-data/*.json` via server APIs, never in browser `localStorage`.

## 3. Add or Update Tests
- Add unit/API tests in the matching `tests/<feature>/` folder.
- Add JSDOM UI tests in the matching `tests/ui/<feature>.test.tsx` file covering buttons, loading spinners, context menus, and hover tooltips.
- If updating total tool count, update `tests/ui/homeAndAbout.test.tsx` and `tests/ui/toolsHub.test.tsx`.

## 4. Verify
Run the compact verification script (prints concise stats and only errors on failure):
```powershell
npm run verify
```
Or run `npm run test:summary` (optionally with a folder filter like `node scripts/test-summary.mjs ui`) and `npm run stats`.
All checks must exit with code `0`.

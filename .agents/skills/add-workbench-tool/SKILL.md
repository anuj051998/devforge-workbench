---
name: add-workbench-tool
description: >-
  Step-by-step guide for adding a new developer tool to DevForge Workbench.
  Use when asked to create or register a new tool in the Tools Hub.
---

# Add a New DevForge Workbench Tool

1. **Create the tool folder**:
   - Add `src/client/tools/<tool-id>/` with the tool component(s) and an `index.ts` exporting the component.
   - Reuse shared components from `src/client/components/shared/` (`LoadingSpinner`, `JsonViewer`, `VariableInput`, etc.).
   - Ensure full Light (`html.light`) and Dark theme support and `ContextMenuProvider` compatibility.
2. **Register types & metadata**:
   - Add `'<tool-id>'` to `WorkbenchToolId` in `src/shared/workbenchTypes.ts`.
   - Add the tool entry to `src/client/toolRegistry.ts` under the appropriate `UnifiedToolCategory`.
3. **Wire lazy loading**:
   - Add a `React.lazy(() => import('../tools/<tool-id>'))` entry in `src/client/pages/ToolsPage.tsx`.
   - Update any tool count text/documentation in `HomePage.tsx` and `AboutPage.tsx`.
4. **Add tests**:
   - Add UI tests in `tests/ui/workbenchTools.test.tsx` covering interactive controls, loading states, and outputs.
   - Update tool count assertions in `tests/ui/homeAndAbout.test.tsx` and `tests/ui/toolsHub.test.tsx`.
5. **Verify**:
   - Run `npx tsc --noEmit`, `npm test`, and `npm run bundle`.

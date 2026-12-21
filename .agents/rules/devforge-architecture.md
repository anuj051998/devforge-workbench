---
description: Architecture, common components, theme options, context menus, and performance rules for DevForge Workbench.
---

# DevForge Architecture, Common Components, Themes & Context Menu Rules

## 1. Common & Reusable Components (`src/client/components/shared/` & `shared/ui/`)
- **Always use `src/client/components/shared/ui/`** instead of raw HTML `<select>`, `<details>`, `fixed inset-0` modals, `<input type="checkbox">`, or ad-hoc buttons/tabs/cards:
  `Accordion`, `AlertDialog`, `Badge`, `Button`, `Callout`, `Card`, `Checkbox`, `CheckboxCards`, `Collapsible` (`AppCollapsible`), `ContextMenu`, `Dialog`, `DropdownMenu`, `HoverCard`, `Input`/`TextField`, `Popover`, `Progress`, `ScrollArea`, `Select`/`AppSelect`, `Skeleton`, `Slider`, `Spinner`, `Switch`, `Table`, `Tabs`, `Textarea`/`TextArea`, `Tooltip` (`SimpleTooltip`).
- **Domain shared components (`src/client/components/shared/`)**:
  - `LoadingSpinner`, `ScopedEnvManager`, `VariableInput`, `JsonViewer`, `EditableTable`, `CollapsibleSidePanel`, `ScriptEditorPanel`, `StatusBadge`, `ToggleSwitch`, `RichTooltip`, `GlobalRichTooltip`, `Charts`, `HttpMethod`, `InfoHint`.
- **Extract repeated patterns**: If two or more tools/pages share a UI pattern (modals, tables, env pickers, formatters, toolbars), extract it into a common component in `src/client/components/shared/` rather than copying JSX or logic.

## 2. Theme Options (Light & Dark Mode)
- **Dual-theme parity is mandatory**: Every component, modal, tooltip, editor, diagram, and input must look clean and legible in both Dark Mode and Light Mode (`html.light` in `src/client/index.css`).
- **Avoid hardcoded dark-only colors**: Never use raw dark-only classes (`bg-zinc-900`, `text-zinc-100`, `border-zinc-800`, etc.) without corresponding `light:`/`html.light` styling or theme tokens.
- **Check interactive states**: Explicitly verify `:focus`, `:hover`, disabled states, dropdown menus, CodeMirror `.cm-lp-tooltip` popups, and SVG/diagram nodes in both themes.

## 3. Context Menu Integration (`ContextMenuProvider`)
- **Domain right-click menus**: Collections, folders, subfolders, requests, and MCP servers must attach `onContextMenu` using `openContextMenu(e, items)` from `ContextMenuProvider`.
- **Standard element support**: Ensure inputs, textareas, `.cm-content` CodeMirror editors, buttons, and links work seamlessly with the global `ContextMenuProvider` (cut/copy/paste, variable insertion like `{{$guid}}`, action triggers).
- **Keep menus bounded**: Long context menus must remain scrollable (`max-h-[80vh] overflow-y-auto`) and dismiss cleanly on `Escape` or outside click.

## 4. Folder-Per-Tool & Startup Performance
- Every tool lives in `src/client/tools/<tool-id>/` with an `index.ts` barrel export, registered in `src/client/toolRegistry.ts` and `src/shared/workbenchTypes.ts`, and lazy-loaded in `src/client/pages/ToolsPage.tsx`.
- Do not auto-start the built-in MCP server or eager-load heavy emulators on server boot.

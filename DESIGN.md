---
name: Open Agency Workspace
description: A capability-first workspace with a persistent conversation and a dedicated voice view.
colors:
  primary: hsl(138 52.08% 18.82%)
  primary-foreground: hsl(0 0% 100%)
  agency-primary-hover: '#0c361c'
  agency-masthead-bg: '#182c21'
  agency-masthead-text: '#ffffff'
  agency-masthead-selected: '#375440'
  background: hsl(35 66.67% 96.47%)
  foreground: hsl(120 8.7% 9.02%)
  card: hsl(30 100% 98.04%)
  card-foreground: hsl(120 8.7% 9.02%)
  muted: hsl(34.29 38.89% 92.94%)
  muted-foreground: hsl(36 8.02% 36.67%)
  accent: hsl(75.43 45.45% 84.9%)
  accent-foreground: hsl(120 8.7% 9.02%)
  border: hsl(33.33 34.18% 84.51%)
  input: hsl(35 15.79% 70.2%)
  ring: hsl(143.68 41.3% 36.08%)
  agency-shell-bg: '#fcf7f0'
  agency-shell-text: '#151915'
  agency-shell-muted: '#655f56'
  agency-shell-border: '#e5d9ca'
  agency-surface-subtle: '#f4eee6'
  agency-active-bg: '#e1eac7'
  agency-success-bg: '#e2f4e9'
  agency-success-text: '#166346'
  agency-warning-bg: '#fff0ce'
  agency-warning-text: '#875000'
  agency-danger-bg: '#ffe8e6'
  agency-danger-text: '#9f3439'
  destructive: hsl(357.2 50.71% 41.37%)
  destructive-foreground: hsl(0 0% 100%)
  dark-primary: hsl(121.36 44% 80.39%)
  dark-primary-foreground: hsl(140 46.88% 12.55%)
  dark-agency-primary-hover: '#ceefc6'
  dark-agency-masthead-bg: '#182c21'
  dark-agency-masthead-text: '#ffffff'
  dark-agency-masthead-selected: '#375440'
  dark-background: hsl(165 7.69% 10.2%)
  dark-foreground: hsl(42 55.56% 96.47%)
  dark-card: hsl(144 7.04% 13.92%)
  dark-card-foreground: hsl(42 55.56% 96.47%)
  dark-muted: hsl(140 6.82% 17.25%)
  dark-muted-foreground: hsl(126.67 6.57% 73.14%)
  dark-accent: hsl(138.62 20.86% 27.25%)
  dark-accent-foreground: hsl(42 55.56% 96.47%)
  dark-border: hsl(150 7.94% 24.71%)
  dark-input: hsl(144.71 7.98% 41.76%)
  dark-ring: hsl(126.55 40.15% 73.14%)
  dark-agency-shell-bg: '#181c1b'
  dark-agency-shell-text: '#fbf8f1'
  dark-agency-shell-muted: '#b6bfb7'
  dark-agency-shell-border: '#3a443f'
  dark-agency-surface-subtle: '#292f2b'
  dark-agency-active-bg: '#375440'
  dark-agency-success-bg: '#253d34'
  dark-agency-success-text: '#a4e6bc'
  dark-agency-warning-bg: '#473b28'
  dark-agency-warning-text: '#ffd28c'
  dark-agency-danger-bg: '#492e3b'
  dark-agency-danger-text: '#ffb9bc'
  dark-destructive: hsl(357.43 100% 86.27%)
  dark-destructive-foreground: hsl(355 50% 14.12%)
typography:
  headline:
    fontFamily: var(--agency-display), Georgia, 'Times New Roman', serif
    fontSize: 2rem
    fontWeight: 700
    lineHeight: 1.14
    letterSpacing: '-0.028em'
  headline-compact:
    fontFamily: var(--agency-display), Georgia, 'Times New Roman', serif
    fontSize: 1.85rem
    fontWeight: 700
    lineHeight: 1.14
    letterSpacing: '-0.028em'
  headline-wide:
    fontFamily: var(--agency-display), Georgia, 'Times New Roman', serif
    fontSize: 2.85rem
    fontWeight: 700
    lineHeight: 1.14
    letterSpacing: '-0.028em'
  title:
    fontFamily: var(--agency-display), Georgia, 'Times New Roman', serif
    fontSize: 1.35rem
    fontWeight: 700
    lineHeight: 1.14
    letterSpacing: '-0.028em'
  body:
    fontFamily: var(--font-agency), 'Public Sans', ui-sans-serif, system-ui, sans-serif
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.25rem
  body-reading:
    fontFamily: var(--font-agency), 'Public Sans', ui-sans-serif, system-ui, sans-serif
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.5rem
  label:
    fontFamily: var(--font-agency), 'Public Sans', ui-sans-serif, system-ui, sans-serif
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 1.25rem
  label-small:
    fontFamily: var(--font-agency), 'Public Sans', ui-sans-serif, system-ui, sans-serif
    fontSize: 0.75rem
    fontWeight: 600
    lineHeight: 1rem
  caption:
    fontFamily: var(--font-agency), 'Public Sans', ui-sans-serif, system-ui, sans-serif
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.25rem
rounded:
  sm: calc(0.8rem - 4px)
  md: calc(0.8rem - 2px)
  lg: 0.8rem
  xl: 0.75rem
  2xl: 1rem
  agency-radius-control: 0.68rem
  agency-radius-panel: 1.1rem
spacing:
  '1': 0.25rem
  '2': 0.5rem
  '3': 0.75rem
  '4': 1rem
  '5': 1.25rem
  '6': 1.5rem
  '7': 1.75rem
  '8': 2rem
  '9': 2.25rem
  '12': 3rem
  '14': 3.5rem
  '28': 7rem
  '1.5': 0.375rem
  '2.5': 0.625rem
  '3.5': 0.875rem
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  button-primary-hover:
    backgroundColor: '{colors.agency-primary-hover}'
  button-outline:
    backgroundColor: '{colors.card}'
    textColor: '{colors.agency-shell-text}'
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  button-outline-hover:
    backgroundColor: '{colors.agency-surface-subtle}'
  button-secondary:
    backgroundColor: '{colors.agency-surface-subtle}'
    textColor: '{colors.foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  button-secondary-hover:
    backgroundColor: '{colors.accent}'
  button-ghost:
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  button-ghost-hover:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.accent-foreground}'
  button-destructive:
    backgroundColor: '{colors.destructive}'
    textColor: '{colors.destructive-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  button-link:
    textColor: '{colors.primary}'
    typography: '{typography.label}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 1rem
    height: 2.5rem
  input:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    typography: '{typography.body}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 0.75rem
    height: 2.5rem
    width: 100%
  workspace-search:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    typography: '{typography.body}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 0.75rem 0.5rem 2.25rem
    height: 2.5rem
    width: 100%
  native-select:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    typography: '{typography.body}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.5rem 0.75rem
    height: 2.5rem
    width: 100%
  card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.card-foreground}'
    rounded: '{rounded.agency-radius-panel}'
  card-header:
    padding: 1.25rem
  tab-trigger:
    textColor: '{colors.muted-foreground}'
    typography: '{typography.label}'
    padding: 0.625rem 0.75rem
  tab-trigger-active:
    textColor: '{colors.primary}'
  nav-group:
    textColor: '{colors.agency-shell-muted}'
    typography: '{typography.label-small}'
  nav-destination:
    textColor: '{colors.foreground}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.4375rem 0.75rem
    height: 2.5rem
  nav-destination-current:
    backgroundColor: '{colors.agency-active-bg}'
    textColor: '{colors.primary}'
  directory:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.agency-radius-panel}'
  directory-current:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.primary}'
    rounded: '{rounded.agency-radius-control}'
    padding: 0.75rem
  workspace-toolbar:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.agency-radius-panel}'
    padding: 0.75rem
  form-section:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.agency-radius-panel}'
  badge-default:
    backgroundColor: '{colors.agency-active-bg}'
    textColor: '{colors.primary}'
    typography: '{typography.label-small}'
    rounded: '{rounded.md}'
    padding: 0.125rem 0.625rem
  badge-secondary:
    backgroundColor: '{colors.muted}'
    textColor: '{colors.agency-shell-text}'
    typography: '{typography.label-small}'
    rounded: '{rounded.md}'
    padding: 0.125rem 0.625rem
  badge-outline:
    backgroundColor: '{colors.card}'
    textColor: '{colors.agency-shell-text}'
    typography: '{typography.label-small}'
    rounded: '{rounded.md}'
    padding: 0.125rem 0.625rem
  badge-successful:
    backgroundColor: '{colors.agency-success-bg}'
    textColor: '{colors.agency-success-text}'
    typography: '{typography.label-small}'
    rounded: '{rounded.md}'
    padding: 0.125rem 0.625rem
  badge-failed:
    backgroundColor: '{colors.agency-danger-bg}'
    textColor: '{colors.agency-danger-text}'
    typography: '{typography.label-small}'
    rounded: '{rounded.md}'
    padding: 0.125rem 0.625rem
---

# Design System: Open Agency Workspace

## Overview

The Workspace puts capabilities, active work, and review decisions first. A persistent sidebar groups destinations, and a compact voice companion keeps a conversation within reach. Assistant opens a dedicated voice view with a quieter Basic layout and more context at higher levels.

Use app/globals.css for runtime values. The frontmatter records both themes, and .impeccable/design.json includes component examples. The landscape belongs to Workspace home and sign-in. Feature pages keep the focus on their data.

## Colors

Use warm ivory and forest green in light mode, charcoal and sage in dark mode. The primary token identifies actions, focus, and selection. Pair it with primary-foreground for filled controls. Use the agency-shell variables for navigation and the card and muted tokens for surfaces. Keep the cyan voice visualization distinct in Assistant and the floating conversation.

Success, warning, and danger pair a state background with legible text. Always include a state label, icon, or evidence. Existing graph, chat, and AppState feature colors remain specialized exceptions. Shared form feedback uses semantic danger and success text.

Theme selection follows saved agency-theme preference, then system preference. Preserve both the root dark class and data-agency-theme attribute.

## Typography

Georgia gives page, section, and dialog titles their hierarchy. Use the agency-display class for these roles. Use Public Sans for navigation, controls, and body copy. Public Sans is self-hosted with next/font/local from app/fonts/PublicSans.ttf (100–900, swap). Retain its OFL license. Use the established headline, title, body, label, and caption roles. PageHeader handles responsive headline sizing, CardTitle supplies heading semantics, and evidence/code views keep their platform monospace stack. Prefer readable wrapping over truncating consequential text.

## Layout

AppShell owns the Workspace and Assistant switch, global search, and the Build, Operate, Knowledge, and Workspace groups. The desktop sidebar remembers its expanded or compact state. Basic surfaces everyday workflows, runs, approvals, and account controls. Intermediate adds agent configuration, goals, and integrations. Advanced exposes the full set of available destinations. Search and recent links follow the same filters. Capability availability and permissions stay with the feature services.

Keep the same conversation mounted when changing pages. A direct Workspace visit requires an explicit voice request before microphone capture. Keep a live conversation accessible even when the idle launcher is hidden.

Active nested routes select their parent destination. Mobile uses the existing focus-trapped Sheet. It returns focus on dismissal and closes when the desktop navigation becomes available at 1024px.

Compose pages from PageHeader, WorkspaceDirectory, WorkspaceSearch, WorkspaceToolbar, AppState, FormSection, FormFieldGroup, and FormField. Keep feature-specific widgets data-driven through labels, options, disabled states, slots, and callbacks. Directories keep selected records available when filtering. Forms wrap and collapse columns on smaller screens. Integrations places catalog and access review side by side on laptops. Agents edits inline. Monitor pairs the queue with selected evidence.

## Elevation & Depth

Use a quiet border and agency-elevation-1 for resting panels. Reserve stronger shadows for floating surfaces. Dialogs, Sheets, and popovers retain their library shadows and scrims. Shared primitive state transitions consume agency-motion-fast (140ms). Overlays retain their existing animation durations. Reduced-motion styles shorten animations and remove moving graph packets. Details live in the sidecar.

## Shapes

Shared controls use agency-radius-control (0.68rem). Card, FormSection, and WorkspaceDirectory use agency-radius-panel (1.1rem). Highlight the current sidebar destination with a rounded background, stronger type, and aria-current. Badges use the medium library radius.

## Components

Use the existing Button variants and sizes for actions, including asChild for links. Default and brand share the primary appearance. Maintain visible focus, accessible names on icon actions, disabled/busy states, and native control semantics.

PageHeader accepts title, description, breadcrumbs, metadata, actions, tone, compact, and children. Do not pass obsolete eyebrow or icon props. Card and FormSection compose surfaces. FormFieldGroup handles repeated columns. FormField associates its label with the control ID and links direct controls to description/error/success feedback. Repeated instances need unique IDs. Compound controls explicitly connect their trigger and feedback. Required/optional copy does not add validation rules. Use Input, Textarea, and NativeSelect for ordinary controls, and keep canvas interactions in their feature module.

CapabilityCatalog and CapabilityStudio separate discovery, operation selection, draft specialist access, and saved access. Unavailable selected IDs remain visible. The main agent reads “All enabled capabilities / Harness managed”. Ownership remains harness-managed. Switching specialists with unsaved changes uses the existing discard guard.

ApprovalCard displays selected evidence in an explicit Review request disclosure before Approve/Reject controls. Changing requests resets disclosure state. Permission checks, API calls, save handlers, execution authority, and approval decisions remain in feature workspaces/services. Shared controls report intent through callbacks.

Reuse AppDialog, AppDrawer, ConfirmActionDialog, and existing overlay primitives for modal work. Preserve title/description semantics, focus restoration, scrolling, busy state, draft guards, and confirmation. AppState/AppInlineState supply reusable loading, empty, offline, partial, error, permission, and success feedback.

## Do's and Don'ts

- Do reuse shared composition and semantic tokens before adding components or files.
- Do preserve labels, unique IDs, feedback, selected values, keyboard access, and focus visibility.
- Do keep drafts, saved state, main-agent ownership, and explicit approvals legible.
- Don't turn navigation, selection, or shared UI into a capability grant.
- Don't hide consequential evidence while exposing its decision actions elsewhere.
- Don't treat concept boards or source tests as rendered visual verification.

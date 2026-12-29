---
name: Open Agency Workspace
description: A capability-first workspace with a persistent conversation and a dedicated voice view.
colors:
  primary: hsl(207 52% 28%)
  primary-foreground: hsl(0 0% 100%)
  agency-primary-hover: '#1d3b54'
  agency-masthead-bg: '#172b40'
  agency-masthead-text: '#ffffff'
  agency-masthead-selected: '#294d70'
  background: hsl(210 38% 96%)
  foreground: hsl(207 24% 13%)
  card: hsl(210 40% 99%)
  card-foreground: hsl(207 24% 13%)
  muted: hsl(210 24% 92%)
  muted-foreground: hsl(207 12% 36%)
  accent: hsl(207 45% 90%)
  accent-foreground: hsl(207 24% 13%)
  border: hsl(210 22% 84%)
  input: hsl(210 15% 66%)
  ring: hsl(207 44% 46%)
  agency-shell-bg: '#f1f5f9'
  agency-shell-text: '#192229'
  agency-shell-muted: '#515d67'
  agency-shell-border: '#cdd6df'
  agency-surface-subtle: '#e6ebef'
  agency-active-bg: '#dae7f1'
  agency-success-bg: '#e2f4e9'
  agency-success-text: '#166346'
  agency-warning-bg: '#fff0ce'
  agency-warning-text: '#875000'
  agency-danger-bg: '#ffe8e6'
  agency-danger-text: '#9f3439'
  destructive: hsl(357.2 50.71% 41.37%)
  destructive-foreground: hsl(0 0% 100%)
  dark-primary: hsl(207 78% 79%)
  dark-primary-foreground: hsl(213 54% 12%)
  dark-agency-primary-hover: '#bfdff8'
  dark-agency-masthead-bg: '#172b40'
  dark-agency-masthead-text: '#ffffff'
  dark-agency-masthead-selected: '#294d70'
  dark-background: hsl(215 39% 10%)
  dark-foreground: hsl(210 40% 96%)
  dark-card: hsl(214 32% 14%)
  dark-card-foreground: hsl(210 40% 96%)
  dark-muted: hsl(214 26% 19%)
  dark-muted-foreground: hsl(211 22% 76%)
  dark-accent: hsl(210 39% 26%)
  dark-accent-foreground: hsl(210 40% 96%)
  dark-border: hsl(213 23% 27%)
  dark-input: hsl(211 20% 47%)
  dark-ring: hsl(207 78% 79%)
  dark-agency-shell-bg: '#101823'
  dark-agency-shell-text: '#f1f5f9'
  dark-agency-shell-muted: '#b4c1cf'
  dark-agency-shell-border: '#354355'
  dark-agency-surface-subtle: '#242f3d'
  dark-agency-active-bg: '#28425c'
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
    fontFamily: var(--agency-display), 'Manrope', sans-serif
    fontSize: 2rem
    fontWeight: 630
    lineHeight: 1.14
    letterSpacing: '-0.035em'
  headline-compact:
    fontFamily: var(--agency-display), 'Manrope', sans-serif
    fontSize: 1.85rem
    fontWeight: 630
    lineHeight: 1.14
    letterSpacing: '-0.035em'
  headline-wide:
    fontFamily: var(--agency-display), 'Manrope', sans-serif
    fontSize: 2.125rem
    fontWeight: 630
    lineHeight: 1.14
    letterSpacing: '-0.035em'
  title:
    fontFamily: var(--agency-display), 'Manrope', sans-serif
    fontSize: 1.35rem
    fontWeight: 630
    lineHeight: 1.14
    letterSpacing: '-0.035em'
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

Light mode pairs mist surfaces with Ocean blue. Dark mode pairs deep navy with pale blue. Voice and Workspace share the same primary, accent and surface roles. The waveform uses the primary scale and a lighter blue. Appearance has two choices in mobile navigation and Profile.

Success, warning, and danger pair a state background with legible text. Always include a state label, icon, or evidence. Existing graph and AppState feature colors remain specialized exceptions. Shared form feedback uses semantic danger and success text.

Theme selection follows saved agency-theme preference, then system preference. Preserve both the root dark class and data-agency-theme attribute.

## Typography

Manrope at weight 630 sets the wordmark, agent name, page, section and dialog headings. Use agency-display for this role. Public Sans sets navigation, controls and conversation text. Both variable fonts are served locally from app/fonts with their OFL licenses. Code and evidence retain the platform monospace stack.

## Layout

AppShell owns the Workspace and Voice switch, global search, and the Build, Operate, Knowledge, System and Help groups. Chat opens over the current page. The avatar menu holds personal settings and the Observatory builder. The desktop sidebar remembers its expanded or compact state. Basic surfaces everyday workflows, runs and approvals. Intermediate adds agent configuration, goals and integrations. Advanced exposes all available destinations. Capability availability and permissions stay with the feature services.

Keep the same conversation mounted when changing pages. Workspace resumes wake-name standby for the current account after hands-free opt-in. Keep continuous listening manual on a fresh Workspace visit and pause capture while hidden. Keep a live conversation accessible even when the idle launcher is hidden.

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

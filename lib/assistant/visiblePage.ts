import type { JsonObject, JsonValue } from '@/types/api';

const excluded = [
  '[hidden]',
  '[inert]',
  '[aria-hidden=true]',
  '[data-assistant-private]',
  '[data-assistant-ui]',
  '[data-voice-companion]',
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  '[role=textbox]',
  'script',
  'style',
  'pre',
  'code',
  '.sr-only',
].join(',');
const sensitive =
  /(?:password|secret|api[-_ ]?key|bearer|access[-_ ]?token|private key)\s*[:= ]|https?:\/\/\S*[?#]|[\w-]{40,}/i;

function clean(text: string) {
  const label = text.replace(/\s+/g, ' ').trim();
  return sensitive.test(label) ? '' : label.slice(0, 100);
}

/** Sample semantics at send time. Never serialize the DOM, editable values or link destinations. */
export function visiblePage(doc: Document) {
  const win = doc.defaultView;
  if (!win) return;
  const cache = new Map<Element, boolean>();
  function visible(node: Element): boolean {
    const known = cache.get(node);
    if (known !== undefined) return known;
    const style = win!.getComputedStyle(node);
    const shown =
      !node.matches(excluded) &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0' &&
      (!node.parentElement || visible(node.parentElement));
    cache.set(node, shown);
    return shown;
  }
  const modal = Array.from(
    doc.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog]')
  )
    .reverse()
    .find(visible);
  const root = modal ?? doc.querySelector('#main-content');
  if (!root) return;
  function label(node: Element) {
    const aria = node.getAttribute('aria-label');
    if (aria) return clean(aria);
    // A heading or live region may itself contain a hidden label or a nested form.
    const walker = doc.createTreeWalker(node, 4);
    let result = '';
    for (
      let text = walker.nextNode();
      text && result.length < 140;
      text = walker.nextNode()
    ) {
      if (text.parentElement && visible(text.parentElement))
        result += ' ' + text.textContent;
    }
    return clean(result);
  }
  function collect(selector: string, limit: number) {
    const labels = new Set<string>();
    const nodes = root!.querySelectorAll(selector);
    for (
      let i = 0;
      i < Math.min(nodes.length, 80) && labels.size < limit;
      i++
    ) {
      const node = nodes[i];
      if (!visible(node)) continue;
      const box = node.getBoundingClientRect();
      if (
        box.width &&
        box.height &&
        (box.bottom <= 0 ||
          box.top >= win!.innerHeight ||
          box.right <= 0 ||
          box.left >= win!.innerWidth)
      )
        continue;
      const value = label(node);
      if (value) labels.add(value);
    }
    return [...labels];
  }
  // Tab panels can follow a long navigation tree. Reserve space for the visible panel
  // before spending the heading budget on surrounding sections.
  const heading = 'h1,h2,h3,h4,[role=heading]';
  const panel = collect(`[role=tabpanel] :is(${heading})`, 3);
  const activeTabs = collect('[role=tab][aria-selected=true]', 4);
  const view = {
    dialog: modal
      ? clean(modal.getAttribute('aria-label') ?? '') || true
      : undefined,
    headings: [...new Set([...panel, ...collect(heading, 6)])].slice(0, 6),
    activeTabs: activeTabs.length ? activeTabs : undefined,
    selected: collect(
      '[aria-selected=true],[aria-pressed=true],[aria-current=page]',
      4
    ),
    // Empty-state descriptions may echo a private filter. Sample only the marked title.
    status: collect(
      '[role=status],[role=alert],[role=progressbar],[data-assistant-status]',
      4
    ),
    controls: collect(
      'button:not([role=tab]),[role=button],[role=tab]:not([aria-selected=true])',
      10
    ),
  };
  if (
    modal ||
    view.headings.length ||
    view.selected.length ||
    view.status.length ||
    view.controls.length
  )
    return view;
}

// The embedded workspace and its voice window have separate React roots. Only expose the
// active same-origin page's bounded observations, never its available actions or history.
const pageKey = Symbol.for('agency.assistant.embeddedPage');
type PageDocument = Document & { [pageKey]?: JsonObject };

export function registerEmbeddedPage(doc: PageDocument, page: JsonObject) {
  doc[pageKey] = page;
  return () => {
    if (doc[pageKey] === page) delete doc[pageKey];
  };
}

function observation(
  value: JsonValue | undefined,
  depth = 0
): JsonValue | undefined {
  if (typeof value === 'string') return clean(value);
  if (value == null || typeof value !== 'object') return value;
  if (depth >= 3) return undefined;
  if (Array.isArray(value))
    return value.slice(0, 8).map((v) => observation(v, depth + 1) ?? null);
  const fields: JsonObject = {};
  for (const [key, entry] of Object.entries(value).slice(0, 32)) {
    if (
      /secret|token|password|credential|api.?key|query|search|draft|url|prompt|arguments|payload/i.test(
        key
      )
    )
      continue;
    fields[key] = observation(entry, depth + 1);
  }
  return fields;
}

function boundedSummary(value: JsonValue | undefined) {
  return value && JSON.stringify(value).length <= 6000 ? value : undefined;
}

export function capturePage(
  page: JsonObject,
  focusedWindow = false
): JsonObject {
  const frame = focusedWindow
    ? document.querySelector<HTMLIFrameElement>(
        'iframe[data-assistant-focused=true]'
      )
    : undefined;
  const doc: PageDocument | null = focusedWindow
    ? (frame?.contentDocument ?? null)
    : document;
  const active = doc?.[pageKey];
  const source = active ?? page;
  let summary = boundedSummary(observation(source.summary));
  if (focusedWindow && active) {
    // Both windows publish untrusted labels. Keep the focused page when
    // their combined summary exceeds the budget for a single observation.
    const parent = observation(page.summary);
    const focused = summary ? { page: summary } : undefined;
    const windows = parent && typeof parent === 'object' && !Array.isArray(parent) ? parent : {};
    summary = boundedSummary({ ...windows, ...focused }) ?? boundedSummary(focused);
  }
  return {
    pathname: source.pathname,
    surface: source.surface,
    title: source.title,
    description: source.description,
    selection: source.selection,
    entities: source.entities,
    summary,
    view: doc ? visiblePage(doc) : undefined,
  };
}

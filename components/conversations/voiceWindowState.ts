import { timelineHref } from '@/lib/executionLinks';
import type { VoiceRoute } from './VoiceConsole';

const common: VoiceRoute[] = [
  {
    name: 'Observatory',
    path: '/observatory/embed',
    description: 'Live runtime visualization',
  },
];

const aliases: Record<string, string[]> = {
  '/docs': ['docs', 'handbook'],
  '/module-manager': ['modules', 'module management'],
  '/operations/memory': ['memory ops'],
  '/runs': ['activity'],
  '/operations/main-agent-monitor': ['approvals', 'main agent monitor'],
  '/observatory/builder': ['observatory builder', 'observatory editor'],
  '/observatory/embed': ['live observatory', 'the observatory'],
  '/profile': ['my profile'],
  '/docs/faq': ['help', 'frequently asked questions'],
};

export function pageRoutes(routes: VoiceRoute[]) {
  // AppShell has already filtered these destinations by availability and permissions.
  return [
    ...common,
    ...(routes.some((route) => route.path === '/docs')
      ? [
          {
            name: 'FAQ',
            path: '/docs/faq',
            description: 'Frequently asked questions',
          },
        ]
      : []),
    ...routes.filter(
      (r) =>
        r.path !== '/assistant' &&
        /^\/[a-z0-9/-]+$/.test(r.path) &&
        !r.path.startsWith('//')
    ),
  ];
}

// Only run and workflow list permissions extend to a record in a Voice window.
export function voiceDestination(routes: VoiceRoute[], path: string) {
  return routes.find(
    (route) =>
      route.path === path ||
      (['/runs', '/workflows'].includes(route.path) &&
        path.startsWith(route.path + '/'))
  );
}

export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type PageWindow = {
  route: VoiceRoute;
  box: Box;
  layer: number;
  hidden: boolean;
  full: boolean;
};
export type WindowAction =
  | { type: 'open'; routes: VoiceRoute[] }
  | { type: 'closeAll' | 'hideAll' | 'tile' }
  | {
      type:
        | 'close'
        | 'hide'
        | 'focus'
        | 'maximize'
        | 'restore'
        | 'left'
        | 'right'
        | 'center'
        | 'larger'
        | 'smaller';
      path?: string;
    }
  | { type: 'place'; path: string; box: Box };

// Dispatch does not prove the page loaded. Omit external URLs and query data.
export function windowReceipt(command: WindowAction, windows: PageWindow[]) {
  let paths: (string | undefined)[];
  if (command.type === 'open')
    paths = command.routes.map((route) => route.path);
  else if (
    command.type === 'closeAll' ||
    command.type === 'hideAll' ||
    command.type === 'tile'
  )
    paths = windows.map((item) => item.route.path);
  else
    paths = [
      ('path' in command && command.path) || topWindow(windows)?.route.path,
    ];
  const targets = paths.filter(
    (path): path is string =>
      !!path && /^\/[a-zA-Z0-9_-][a-zA-Z0-9_/-]{0,158}$/.test(path)
  );
  return { action: command.type, targets: targets.slice(0, 16) };
}

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[,.!?]+$/, '');
const targetName = (value: string) =>
  value
    .replace(/^(?:the |my )/, '')
    .replace(/ (?:page|window|modal|pop[- ]?up|screen|tab)$/, '');
function findRoute(value: string, routes: VoiceRoute[]) {
  const matches = routes.filter(
    (route) =>
      normalize(route.name) === value || aliases[route.path]?.includes(value)
  );
  if (matches.length === 1) return matches[0];
}

function spokenWords(text: string, agent: string) {
  let words = normalize(text);
  const name = normalize(agent);
  if (name) {
    for (const prefix of ['hey ' + name, name]) {
      if (words.startsWith(prefix + ' ') || words.startsWith(prefix + ',')) {
        words = words.slice(prefix.length).replace(/^[, ]+/, '');
        break;
      }
    }
  }
  words = words
    .replace(/^(?:(?:can|could|would|will) you |(?:i'd like|i want) to )?/, '')
    .replace(/^please /, '')
    .replace(/,? please$/, '');
  return words;
}

export type InsightRequest =
  | { kind: 'progress' | 'handoff' | 'result' }
  | { kind: 'agent'; name: string };

export function dismissInsight(text: string, agent: string) {
  return /^(?:close|dismiss|hide) (?:(?:this |the |that )?(?:window|panel|modal|details|handoff|progress|result|lesson)|it|that)$/.test(
    spokenWords(text, agent)
  );
}

function insightRequest(words: string): InsightRequest | undefined {
  const show =
    /^(?:show|open|bring up)(?: me)? (?:the |my )?(?:latest |last )?(.+)$/.exec(
      words
    )?.[1];
  if (!show) return;
  if (/^(?:workflow |run )?progress$/.test(show)) return { kind: 'progress' };
  if (/^hand[ -]?off$/.test(show)) return { kind: 'handoff' };
  if (/^(?:result|lesson|output)$/.test(show)) return { kind: 'result' };
  const name =
    /^([\p{L}\p{N}][\p{L}\p{N} .’'-]{0,79})['’]s (?:work|status|activity)$/u.exec(
      show
    )?.[1];
  if (name) return { kind: 'agent', name };
}

export function voiceControlCommand(text: string, agent: string) {
  const words = spokenWords(text, agent);
  if (
    /^(?:turn (?:voice|the microphone) off|turn off (?:voice|the microphone)|stop listening)$/.test(
      words
    )
  )
    return 'off';
  if (/^(?:go (?:back )?to standby|return to standby|stand by)$/.test(words))
    return 'standby';
  if (/^show(?: me)? (?:the |my )?(?:workflow )?teams?$/.test(words))
    return 'activity';
  if (/^(?:show|open)(?: me)? (?:the |my )?transcript$/.test(words))
    return 'transcript';
  if (/^(?:hide|close) (?:the |my )?transcript$/.test(words))
    return 'hideTranscript';
  return insightRequest(words);
}

const ordinals = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];
export function spokenSequence(text: string, agent = '') {
  const words = spokenWords(text, agent);
  const match =
    /^(?:go (?:back )?to|show(?: me)?|jump to|replay) (?:the )?(?:(?:step|event) (\d+)|([a-z]+) (?:step|event))$/.exec(
      words
    );
  if (!match) return;
  const sequence = match[1] ? Number(match[1]) : ordinals.indexOf(match[2]) + 1;
  return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : undefined;
}

// Only a submitted user utterance can produce an action. Never interpret a
// model reply, a partial transcript, or user-supplied text as an iframe URL.
export function windowCommand(
  text: string,
  routes: VoiceRoute[],
  windows: PageWindow[],
  workflows: { name?: string | null; id: string }[] = [],
  agent = '',
  runs: {
    id: string;
    events?: { id: string; execution_id: string; sequence: number }[];
  }[] = []
): WindowAction | undefined {
  const words = spokenWords(text, agent);
  const sequence = spokenSequence(words);
  if (sequence) {
    const path = topWindow(windows)?.route.path.split('?')[0];
    const run = runs.find(
      (candidate) => path === '/runs/' + encodeURIComponent(candidate.id)
    );
    if (!run) return;
    return windowCommand(
      'open run ' + run.id + ' event ' + sequence,
      routes,
      windows,
      workflows,
      '',
      runs
    );
  }
  const open =
    /^(?:open(?: up)?|show(?: me)?|pull up|bring up|display|let me see|see|go to|take me to|can i see|could i see) (.+)$/.exec(
      words
    );
  if (open) {
    const request = open[1].replace(
      / (?:in|as) (?:a |an )?(?:new |floating )?(?:window|modal|pop[- ]?up)$/,
      ''
    );
    // A number is a recorded sequence, never an index into the events currently loaded.
    const target = /^run ([a-z0-9_-]+)(?: event ([a-z0-9_-]+))?$/.exec(request);
    if (target && routes.some((r) => r.path === '/runs')) {
      const matches = runs.filter((run) => run.id.toLowerCase() === target[1]);
      if (matches.length !== 1) return;
      const [run] = matches;
      const events = run.events?.filter(
        (event) =>
          event.execution_id === run.id &&
          (event.id.toLowerCase() === target[2] ||
            String(event.sequence) === target[2])
      );
      if (target[2] && events?.length !== 1) return;
      const event = target[2] ? events?.[0] : undefined;
      const path = event
        ? timelineHref(run.id, event.id)
        : '/runs/' + encodeURIComponent(run.id);
      return {
        type: 'open',
        routes: [
          {
            name: 'Run ' + run.id + (event ? ' · Event ' + event.sequence : ''),
            path,
            description: 'Recorded activity',
          },
        ],
      };
    }
    const direct = findRoute(targetName(request), routes);
    if (direct) return { type: 'open', routes: [direct] };
    const pages = request
      .split(/(?:, | and (?:open )?)/)
      .map((part) => findRoute(targetName(part), routes));
    if (
      pages.length > 1 &&
      pages.every((route): route is VoiceRoute => !!route)
    )
      return { type: 'open', routes: pages };
    if (
      routes.some((route) => route.path === '/workflows') &&
      words.startsWith('open ')
    ) {
      const matches = workflows.filter(
        (w) => w.name && normalize(w.name) === request
      );
      if (matches.length === 1 && !['.', '..', ''].includes(matches[0].id))
        return {
          type: 'open',
          routes: [
            {
              name: matches[0].name!,
              path: '/workflows/' + encodeURIComponent(matches[0].id),
              description: 'Workflow',
            },
          ],
        };
    }
  }
  if (!windows.length) return;
  if (words === 'close everything') return { type: 'closeAll' };
  if (
    /^(?:close|dismiss) all (?:the )?(?:windows|pages|modals|pop[- ]?ups)$/.test(
      words
    )
  )
    return { type: 'closeAll' };
  if (
    /^(?:minimi[sz]e|hide) all(?: windows| pages)?$|^(?:show (?:me )?|go back to |return to )(?:the )?voice(?: page)?$/.test(
      words
    )
  )
    return { type: 'hideAll' };
  if (
    /^(?:tile|arrange) (?:all )?(?:the )?(?:windows|pages)$|^show (?:them|windows) side by side$/.test(
      words
    )
  )
    return { type: 'tile' };
  const move =
    /^(?:move|shift|snap|put) (.+?) (?:to (?:the )?)?(left|right|cent(?:er|re))$/.exec(
      words
    );
  const resize = /^(?:make|resize) (.+?) (bigger|larger|smaller)$/.exec(words);
  const change =
    /^(close|dismiss|hide|minimi[sz]e|maximi[sz]e|expand|restore|focus|switch to|bring to front) (.+)$/.exec(
      words
    );
  if (!move && !change && !resize) return;
  const target = targetName(move?.[1] ?? resize?.[1] ?? change![2]);
  const current =
    /^(?:it|this|that|window|page|modal|pop[- ]?up|active|current|top|this one|that one)$/.test(
      target
    );
  const route = findRoute(
    target,
    windows.map((w) => w.route)
  );
  if (!current && !route) return;
  const path = current ? undefined : route?.path;
  if (move)
    return {
      type:
        move[2] === 'left' ? 'left' : move[2] === 'right' ? 'right' : 'center',
      path,
    };
  if (resize)
    return { type: resize[2] === 'smaller' ? 'smaller' : 'larger', path };
  const verb = change![1];
  if (verb === 'close' || verb === 'dismiss') return { type: 'close', path };
  if (verb === 'hide' || verb.startsWith('mini')) return { type: 'hide', path };
  if (verb === 'expand' || verb.startsWith('maxi'))
    return { type: 'maximize', path };
  return { type: verb === 'restore' ? 'restore' : 'focus', path };
}

export function topWindow(windows: PageWindow[]) {
  return windows
    .filter((w) => !w.hidden)
    .reduce<
      PageWindow | undefined
    >((top, w) => (!top || w.layer > top.layer ? w : top), undefined);
}

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));
export function fit(box: Box, area: Size): Box {
  const width = Math.min(area.width, Math.max(320, box.width));
  const height = Math.min(area.height, Math.max(225, box.height));
  return {
    width,
    height,
    x: clamp(box.x, area.width - width),
    y: clamp(box.y, area.height - height),
  };
}
function centered(size: Size, area: Size, offset = 0) {
  return fit(
    {
      ...size,
      x: (area.width - size.width) / 2 + offset,
      y: (area.height - size.height) / 2 + offset,
    },
    area
  );
}

export function updateWindows(
  windows: PageWindow[],
  action: WindowAction,
  area: Size
): PageWindow[] {
  const layer = 1 + Math.max(0, ...windows.map((w) => w.layer));
  if (action.type === 'open') {
    return action.routes.reduce((all, route) => {
      if (all.some((w) => w.route.path === route.path))
        return updateWindows(all, { type: 'focus', path: route.path }, area);
      const size = {
        width: Math.min(1120, area.width * 0.82),
        height: Math.min(810, area.height * 0.88),
      };
      const index = all.filter((w) => !w.hidden).length;
      const offset = [0, 32, -32, 64, -64][index % 5];
      return [
        ...all,
        {
          route,
          box: centered(size, area, offset),
          hidden: false,
          full: false,
          layer: layer + all.length,
        },
      ];
    }, windows);
  }
  if (action.type === 'closeAll') return [];
  if (action.type === 'hideAll')
    return windows.map((w) => ({ ...w, hidden: true }));
  if (action.type === 'tile') {
    const cols = Math.max(
      1,
      Math.min(
        Math.floor(area.width / 328),
        Math.ceil(Math.sqrt(windows.length))
      )
    );
    const rows = Math.max(1, Math.ceil(windows.length / cols));
    const width = (area.width + 8) / cols - 8,
      height = (area.height + 8) / rows - 8;
    return windows.map((w, i) => ({
      ...w,
      hidden: false,
      full: false,
      box: fit(
        {
          width,
          height,
          x: (i % cols) * (width + 8),
          y: Math.floor(i / cols) * (height + 8),
        },
        area
      ),
    }));
  }
  const path =
    ('path' in action && action.path) || topWindow(windows)?.route.path;
  if (action.type === 'close')
    return windows.filter((w) => w.route.path !== path);
  // Changing the DOM order of mounted iframes would reload them and lose edits.
  return windows.map((w) => {
    if (w.route.path !== path) return w;
    if (action.type === 'hide') return { ...w, hidden: true };
    const next = { ...w, layer, hidden: false };
    const box = fit(w.box, area);
    switch (action.type) {
      case 'focus':
        return next;
      case 'maximize':
        return { ...next, full: true };
      case 'restore':
        return { ...next, full: false };
      case 'place':
        return { ...next, full: false, box: fit(action.box, area) };
      case 'left':
      case 'right': {
        const width = (area.width - 8) / 2;
        return {
          ...next,
          full: false,
          box: fit(
            {
              width,
              height: area.height,
              x: action.type === 'left' ? 0 : width + 8,
              y: 0,
            },
            area
          ),
        };
      }
      case 'larger':
      case 'smaller':
      case 'center': {
        const factor =
          action.type === 'larger' ? 1.2 : action.type === 'smaller' ? 0.8 : 1;
        return {
          ...next,
          full: false,
          box: centered(
            { width: box.width * factor, height: box.height * factor },
            area
          ),
        };
      }
      default:
        return w;
    }
  });
}

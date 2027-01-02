'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AppWindow,
  Check,
  Columns2,
  GripHorizontal,
  Maximize2,
  Minus,
  Minimize2,
  Volume2,
  VolumeX,
  PanelsTopLeft,
  Plus,
  X,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/library/shadcn/popover';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { AgentRun, ExecutionTimelineResponse } from '@/types/runtime';
import { confirmPageExit } from '@/lib/assistant/confirmPageExit';
import type { VoicePanel, VoiceRoute } from './VoiceConsole';
import type { VoiceControlPhase } from './VoiceHome';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import {
  fit,
  dismissInsight,
  pageRoutes,
  voiceDestination,
  topWindow,
  updateWindows,
  windowCommand,
  windowReceipt,
  type PageWindow,
  type InsightRequest,
  type WindowAction,
  type Size,
} from './voiceWindowState';
import styles from './windows.module.css';

export function useVoiceWindows(enabled: boolean, destinations: VoiceRoute[], agent: string) {
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<VoicePanel>();
  const [clarification, setClarification] = useState('');
  useEffect(() => {
    if (!clarification) return;
    const timer = window.setTimeout(() => setClarification(''), 6000);
    return () => window.clearTimeout(timer);
  }, [clarification]);
  const routes = useMemo(() => pageRoutes(destinations), [destinations]);
  const [items, setItems] = useState<PageWindow[]>([]);
  const [area, setArea] = useState<Size>({ width: 1000, height: 600 });
  const windows = enabled
    ? items.filter((w) => voiceDestination(routes, w.route.path))
    : [];
  if (windows.length !== items.length) setItems(windows);
  const current = topWindow(windows);
  const dispatch = useCallback(
    (action: WindowAction, detail?: InsightRequest) => {
      if (action.type === 'close' || action.type === 'closeAll') {
        const closing = Array.from(
          document.querySelectorAll<HTMLIFrameElement>('iframe[data-voice-page]')
        ).filter(
          (frame) =>
            action.type === 'closeAll' ||
            frame.dataset.voicePage === (('path' in action && action.path) || current?.route.path)
        );
        if (!confirmPageExit(closing)) return false;
      }
      // A finalized utterance can arrive after the user chose a team. Read
      // the latest preview here, not the one captured at recording start.
      setPanel(previous => {
        if (!detail) return;
        const returnTo = typeof previous === 'object' ? previous.returnTo : previous;
        return { ...detail, returnTo: returnTo === 'activity' ? returnTo : undefined };
      });
      setClarification('');
      setItems((previous) => updateWindows(previous, action, area));
      return true;
    },
    [area, current?.route.path]
  );
  const accept = (text: string, workflows?: { id: string; name?: string | null }[]) => {
    if (!enabled) return false;
    // A detail sheet sits above any workspace pages. Dismissing it must
    // never close an underlying editor, even if the editor has focus.
    if (typeof panel === 'object' && dismissInsight(text, agent)) {
      setPanel(panel.returnTo);
      return true;
    }
    // Use only previously delivered records. A spoken identifier never triggers a lookup.
    const runs = new Map<string, AgentRun>();
    for (const key of [
      queryKeys.backendAgentRuns(),
      [...queryKeys.backendAgentRuns(), 'voice-active'],
    ]) {
      const records = queryClient.getQueryData<AgentRun[]>(key);
      if (Array.isArray(records)) for (const run of records) runs.set(run.id, run);
    }
    const known = Array.from(runs.values(), ({ id }) => {
      const data = queryClient.getQueryData<ExecutionTimelineResponse>(
        queryKeys.backendRunTimeline(id)
      );
      return { id, events: data?.execution?.id === id ? data.events : [] };
    });
    const command = windowCommand(text, routes, windows, workflows, agent, known);
    if (!command) {
      if (/^(?:please )?(open|show) /i.test(text.trim())) {
        setClarification('Which page or run do you mean? Choose a page or say a visible run ID.');
      }
      return false;
    }
    // A canceled close is consumed locally. Do not dispatch it again as assistant work.
    if (!dispatch(command)) return true;
    return windowReceipt(command, windows);
  };
  // A receipt may arrive after a different page was focused or the voice view was left.
  const latest = useRef(accept);
  useLayoutEffect(() => {
    latest.current = accept;
  });
  return { routes, windows, current, panel, setPanel, clarification, dispatch, area, setArea, accept, latest };
}
type Desktop = ReturnType<typeof useVoiceWindows>;

export function PagePicker({ desktop, compact = false }: { desktop: Desktop; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          size={compact ? 'icon' : 'default'}
          variant="ghost"
          aria-label="Open a page"
          title="Open a page"
        >
          {compact ? (
            <Plus />
          ) : (
            <>
              <PanelsTopLeft />
              Open a page
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side={compact ? 'top' : 'bottom'}
        aria-label="Open a page"
        className="w-72 rounded-2xl p-2"
      >
        <p className="px-3 py-2 text-sm text-muted-foreground">Try “Open Observatory”</p>
        <div className="max-h-[min(55dvh,440px)] overflow-y-auto">
          {desktop.routes.map((route) => (
            <Button
              type="button"
              key={route.path}
              className="w-full justify-start"
              variant="ghost"
              onClick={() => {
                desktop.dispatch({ type: 'open', routes: [route] });
                const options = trigger.current?.closest('details');
                if (options) options.open = false;
                setOpen(false);
              }}
            >
              <AppWindow />
              {route.name}
              {desktop.windows.some((w) => w.route.path === route.path) && (
                <Check className="ml-auto" />
              )}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PageFrame({
  item,
  active,
  area,
  dispatch,
}: {
  item: PageWindow;
  active: boolean;
  area: Size;
  dispatch: Desktop['dispatch'];
}) {
  const { route, full } = item;
  const path = route.path;
  // Keep pointer-move renders inside this frame. Commit geometry to the
  // conversation only once, after the drag ends.
  const [draft, setDraft] = useState<PageWindow['box']>();
  const box = fit(draft ?? item.box, area);
  const compact = area.width < 640;
  const [loading, setLoading] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    box: typeof box;
    resize: boolean;
    pointer: number;
  } | null>(null);
  const request = (type: 'close' | 'hide' | 'focus' | 'restore' | 'maximize') =>
    dispatch({ type, path });
  function start(e: ReactPointerEvent, resize: boolean) {
    if (e.button !== 0 || full || compact) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, box, resize, pointer: e.pointerId };
  }
  function move(e: ReactPointerEvent) {
    const from = drag.current;
    if (!from || from.pointer !== e.pointerId) return;
    const dx = e.clientX - from.x,
      dy = e.clientY - from.y;
    const b = from.box;
    setDraft(
      from.resize
        ? {
            ...b,
            width: Math.min(area.width - b.x, b.width + dx),
            height: Math.min(area.height - b.y, b.height + dy),
          }
        : { ...b, x: b.x + dx, y: b.y + dy }
    );
  }
  const gestures = {
    onPointerMove: move,
    onLostPointerCapture: (event: ReactPointerEvent) => {
      if (drag.current?.pointer !== event.pointerId) return;
      drag.current = null;
      if (draft) dispatch({ type: 'place', path, box });
      setDraft(undefined);
    },
  };
  const [documentVersion, loaded] = useState(0);
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    // Pointer events in a browsing context never bubble to its parent window.
    const raise = () => {
      if (!active) dispatch({ type: 'focus', path });
    };
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        doc.querySelector('[aria-modal=true], dialog[open], [role=menu]') ||
        (event.target as Element)?.closest?.('input,textarea,select,[contenteditable=true]')
      )
        return;
      dispatch({ type: 'close', path });
    };
    const edited = (event: Event) => {
      const target = event.target as Element | null;
      if (
        frame.current &&
        target?.matches('textarea,[contenteditable=true],form input:not([type=search]),form select')
      ) {
        frame.current.dataset.edited = 'true';
      }
    };
    doc.addEventListener('input', edited);
    doc.addEventListener('pointerdown', raise, true);
    doc.addEventListener('focusin', raise);
    doc.addEventListener('keydown', escape);
    return () => {
      doc.removeEventListener('input', edited);
      doc.removeEventListener('pointerdown', raise, true);
      doc.removeEventListener('focusin', raise);
      doc.removeEventListener('keydown', escape);
    };
  }, [documentVersion, dispatch, path, active]);
  useEffect(() => {
    if (active && document.activeElement !== frame.current)
      title.current?.focus({ preventScroll: true });
  }, [active]);
  const toggle = () => request(full ? 'restore' : 'maximize');
  return (
    <section
      role="dialog"
      aria-label={route.name}
      data-active={active}
      className={styles.window}
      hidden={item.hidden || (compact && !active)}
      style={{
        ...(full || compact
          ? { inset: 0 }
          : { left: box.x, top: box.y, width: box.width, height: box.height }),
        zIndex: item.layer,
      }}
      onPointerDownCapture={() => {
        if (!active) request('focus');
      }}
      onFocusCapture={() => {
        if (!active) request('focus');
      }}
    >
      <div className={styles.bar}>
        <button
          ref={title}
          type="button"
          className={styles.title}
          title="Drag or use arrow keys to move. Shift + arrows to resize."
          aria-label={'Move ' + route.name}
          onDoubleClick={() => {
            if (!compact) toggle();
          }}
          onPointerDown={(e) => start(e, false)}
          {...gestures}
          onKeyDown={(e) => {
            if (
              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) ||
              compact ||
              full
            )
              return;
            e.preventDefault();
            const dx = e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0;
            const dy = e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0;
            dispatch({
              type: 'place',
              path,
              box: e.shiftKey
                ? { ...box, width: box.width + dx, height: box.height + dy }
                : { ...box, x: box.x + dx, y: box.y + dy },
            });
          }}
        >
          <AppWindow size={18} />
          <span>{route.name}</span>
          <GripHorizontal size={16} />
        </button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={'Minimize ' + route.name}
          onClick={() => request('hide')}
        >
          <Minus />
        </Button>
        {!compact && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={(full ? 'Restore ' : 'Maximize ') + route.name}
            onClick={toggle}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={'Close ' + route.name}
          onClick={() => request('close')}
        >
          <X />
        </Button>
      </div>
      {loading && (
        <div className={styles.loading} role="status">
          Opening {route.name}…
        </div>
      )}
      <iframe
        ref={frame}
        data-voice-page={path}
        data-assistant-focused={active}
        src={path}
        title={route.name}
        allow="microphone 'none'; camera 'none'"
        onLoad={() => {
          if (frame.current) delete frame.current.dataset.edited;
          setLoading(false);
          loaded((v) => v + 1);
        }}
      />
      {!full && !compact && (
        <div
          className={styles.handle}
          aria-hidden="true"
          onPointerDown={(e) => start(e, true)}
          {...gestures}
        />
      )}
    </section>
  );
}

export function VoiceWindows({
  desktop,
  agent,
  phase,
  meters,
  disabled,
  toggle,
  listen,
  replies,
}: {
  desktop: Desktop;
  agent: string;
  phase: VoiceControlPhase;
  meters: VoiceMeters;
  disabled: boolean;
  toggle: () => void;
  listen: () => void;
  replies?: { muted: boolean; toggle: () => void };
}) {
  const { current, windows, dispatch, area, setArea } = desktop;
  const bounds = useRef<HTMLDivElement>(null);
  const active = !!current;
  const open = windows.length > 0;
  useLayoutEffect(() => {
    const node = bounds.current;
    if (!node) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = node;
      if (width && height)
        setArea((previous) =>
          previous.width === width && previous.height === height ? previous : { width, height }
        );
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [setArea]);
  useEffect(() => {
    if (!active) return;
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('[role=dialog][data-state=open],[aria-modal=true]')
      )
        dispatch({ type: 'close' });
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [active, dispatch]);
  const status = {
    idle: 'Enable voice',
    listening: 'Listening',
    hearing: 'Hearing you',
    working: 'Working',
    speaking: 'Speaking',
    standby: 'Standby',
    opening: 'Starting',
  }[phase];
  return (
    <>
      <div
        className={styles.desktop}
        data-open={active}
        onKeyDown={(event) => {
          if (!active || event.key !== 'Tab' || event.defaultPrevented) return;
          // Include the parent audio dock in the window's keyboard loop.
          const first = event.currentTarget.querySelector<HTMLButtonElement>(
            '[data-active=true] button'
          );
          const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>(
            '[role=group] button:not(:disabled)'
          );
          const last = controls[controls.length - 1];
          if (!first || !last) return;
          if (
            (event.shiftKey && event.target === first) ||
            (!event.shiftKey && event.target === last)
          ) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }}
      >
        {desktop.clarification && (
          <p role="status" className={styles.notice}>
            {desktop.clarification}
          </p>
        )}
        {active && <div className={styles.scrim} onClick={() => dispatch({ type: 'hideAll' })} />}
        <div className={styles.bounds} ref={bounds}>
          {windows.map((item) => (
            <PageFrame
              key={item.route.path}
              {...{ item, area, dispatch }}
              active={item === current}
            />
          ))}
        </div>
        {open && (
          <div className={styles.dock} role="group" aria-label="Page windows">
            {active && (
              <button
                type="button"
                className={styles.voice}
                disabled={disabled}
                aria-label={
                  phase === 'standby'
                    ? 'Listen now'
                    : phase === 'idle'
                      ? 'Start live voice'
                      : 'End live voice'
                }
                onClick={phase === 'standby' ? listen : toggle}
              >
                <VoiceRing meters={meters} phase={phase} advanced={false} />
                <span>
                  {agent}
                  <small>{status}</small>
                </span>
              </button>
            )}
            {active && phase === 'standby' && (
              <Button variant="ghost" disabled={disabled} onClick={toggle}>
                Turn voice off
              </Button>
            )}
            {active && replies && (
              <Button
                variant="ghost"
                size="icon"
                onClick={replies.toggle}
                aria-label={replies.muted ? 'Unmute voice replies' : 'Mute voice replies'}
              >
                {replies.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              </Button>
            )}
            <div className={styles.tabs}>
              {windows.map((w) => (
                <Button
                  key={w.route.path}
                  variant="ghost"
                  aria-pressed={current === w}
                  onClick={() =>
                    dispatch({ type: current === w ? 'hide' : 'focus', path: w.route.path })
                  }
                >
                  {w.route.name}
                </Button>
              ))}
            </div>
            {windows.length > 1 && area.width >= 660 && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Tile windows"
                title="Tile windows"
                onClick={() => dispatch({ type: 'tile' })}
              >
                <Columns2 />
              </Button>
            )}
            {active && <PagePicker desktop={desktop} compact />}
            {active && (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Show voice"
                title="Show voice"
                onClick={() => dispatch({ type: 'hideAll' })}
              >
                <PanelsTopLeft />
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

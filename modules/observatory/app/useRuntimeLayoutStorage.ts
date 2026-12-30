import { useState, useEffect } from 'react';
import type {
  ObservatoryLayoutDocument,
  ObservatoryLayoutIssue,
} from '@/modules/observatory/engine/world/layoutTypes';
import {
  OBSERVATORY_DRAFT_LAYOUT_STORAGE_KEY,
  writeObservatoryLayoutToStorage,
  readObservatoryDraftLayoutFromStorage,
  readObservatoryViewerLayoutFromStorage,
} from '@/modules/observatory/engine/world/layoutPersistence';
import { validateObservatoryLayout } from '@/modules/observatory/engine/world/layoutValidation';
import { cloneObservatoryLayout } from '@/modules/observatory/engine/world/layoutEditing';
import repoPublishedLayout from '@/modules/observatory/layouts/publishedLayout.json';
import type { BuilderSession } from './useBuilderSession';
import type { ObservatoryRuntimeSurfaceProps } from './ObservatoryRuntimeSurface';
import { observatoryLayoutContentKey } from '../engine/world/layoutContentKey';

export function useRuntimeLayoutStorage(
  history: BuilderSession['history'],
  isBuilderMode: boolean,
  layoutSource: ObservatoryRuntimeSurfaceProps['layoutSource']
) {
  const { layout, replaceLayout } = history;
  const [layoutHydrated, setLayoutHydrated] = useState(false);
  const [draftSaveStatus, setDraftSaveStatus] = useState('Loading draft…');
  const [newerDeployment, setNewerDeployment] = useState<ObservatoryLayoutDocument | null>(null);
  const [viewerLayoutStatus, setViewerLayoutStatus] = useState<
    'invalid' | 'loading' | 'missing' | 'ready'
  >(isBuilderMode ? 'ready' : 'loading');
  const [viewerLayoutIssues, setViewerLayoutIssues] = useState<ObservatoryLayoutIssue[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const draft = isBuilderMode
        ? readObservatoryDraftLayoutFromStorage(window.localStorage)
        : null;
      let deployed = createRepoPublishedLayout();
      let issues: ObservatoryLayoutIssue[] = draft?.issues ?? [];
      try {
        const response = await fetch('/api/observatory/published-layout', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message ?? 'Unable to load deployment.');
        const validation = validateObservatoryLayout(payload.layout);
        if (!validation.layout) throw new Error('Deployed layout failed validation.');
        deployed = validation.layout;
      } catch (error) {
        if (controller.signal.aborted) return;
        issues = [
          ...issues,
          {
            path: 'deployment',
            reason: `Using bundled office: ${error instanceof Error ? error.message : 'server unavailable'}`,
          },
        ];
        if (!isBuilderMode && layoutSource !== 'repo') {
          const stored = readObservatoryViewerLayoutFromStorage(window.localStorage);
          if (stored.layout) deployed = stored.layout;
        }
      }
      if (controller.signal.aborted) return;
      // The auto-saved copy can outlive several deployments. A version alone
      // cannot prove the copy is untouched, so keep it available through Undo.
      if (
        draft?.layout &&
        draft.layout.world.id === deployed.world.id &&
        (draft.layout.metadata?.version ?? 0) < (deployed.metadata?.version ?? 0) &&
        observatoryLayoutContentKey(draft.layout) !== observatoryLayoutContentKey(deployed)
      ) {
        setNewerDeployment(deployed);
      }
      replaceLayout(cloneObservatoryLayout(draft?.layout ?? deployed));
      setViewerLayoutIssues(issues);
      setViewerLayoutStatus('ready');
      setLayoutHydrated(true);
    };
    void load();
    return () => controller.abort();
  }, [isBuilderMode, layoutSource, replaceLayout]);

  useEffect(() => {
    if (!isBuilderMode || !layout || !layoutHydrated) return;
    const timer = window.setTimeout(() => {
      const result = writeObservatoryLayoutToStorage(
        window.localStorage,
        layout,
        OBSERVATORY_DRAFT_LAYOUT_STORAGE_KEY
      );
      setDraftSaveStatus(
        result.layout
          ? 'Draft saved in this browser'
          : 'Browser draft could not be saved; export a copy'
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isBuilderMode, layout, layoutHydrated]);

  return {
    layoutHydrated,
    draftSaveStatus,
    newerDeployment,
    setNewerDeployment,
    viewerLayoutStatus,
    viewerLayoutIssues,
  };
}

export function createRepoPublishedLayout(): ObservatoryLayoutDocument {
  const validation = validateObservatoryLayout(repoPublishedLayout);

  if (!validation.layout) {
    throw new Error('Observatory repo published layout is invalid.');
  }

  return cloneObservatoryLayout(validation.layout);
}

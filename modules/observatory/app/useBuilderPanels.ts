import { useState, useRef, useEffect } from 'react';
import {
  type ObservatoryAgentVisibilityMode,
  readObservatoryAgentVisibilityMode,
} from '@/modules/observatory/runtime/agentVisibility';
import type { BuilderSession } from './useBuilderSession';

export function useBuilderPanels(
  isBuilderMode: boolean,
  canvasSelection: BuilderSession['selection']['canvasSelection']
) {
  const [builderAgentActivityEnabled, setBuilderAgentActivityEnabled] = useState(true);
  const [debugPanelOpen, setDebugPanelOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null);
  const [testTarget, setTestTarget] = useState<HTMLDivElement | null>(null);
  const [assetPackOpen, setAssetPackOpen] = useState(false);
  const [builderCameraLocked, setBuilderCameraLocked] = useState(false);
  const [builderAgentVisibilityDefault, setBuilderAgentVisibilityDefault] =
    useState<ObservatoryAgentVisibilityMode>('workflow');
  const canvasColumn = useRef<HTMLDivElement>(null);
  const [inspectorTarget, setInspectorTarget] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    // A deep palette scroll must not hide the inspector when the selection changes.
    // Only scroll the tools pane so selecting a tile never moves the canvas.
    if (canvasSelection?.kind === 'object' || canvasSelection?.kind === 'room') {
      inspectorTarget?.parentElement?.scrollTo?.({ top: 0 });
    }
  }, [canvasSelection?.kind, canvasSelection?.id, inspectorTarget]);
  useEffect(() => {
    if (!isBuilderMode) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setBuilderAgentVisibilityDefault(readObservatoryAgentVisibilityMode('workflow'));
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [isBuilderMode]);

  return {
    builderAgentActivityEnabled,
    setBuilderAgentActivityEnabled,
    debugPanelOpen,
    setDebugPanelOpen,
    historyTarget,
    setHistoryTarget,
    testTarget,
    setTestTarget,
    assetPackOpen,
    setAssetPackOpen,
    builderCameraLocked,
    setBuilderCameraLocked,
    builderAgentVisibilityDefault,
    setBuilderAgentVisibilityDefault,
    canvasColumn,
    scrollCanvasIntoView: () => canvasColumn.current?.scrollIntoView?.({ block: 'nearest' }),
    inspectorTarget,
    setInspectorTarget,
  };
}

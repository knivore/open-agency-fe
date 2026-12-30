import { useState, useRef, useEffect } from 'react';
import {
  mapRuntimeStateToAgentVisualStates,
  mapRuntimeStateToRoomVisualStates,
} from '@/modules/observatory/runtime/visualBehaviorMapping';
import { dispatchObservatoryAgentVisualState } from '@/modules/observatory/engine/rendering/agentVisualState';
import type { useRuntimePreview } from './useRuntimePreview';
import type { useRuntimeEvents } from './useRuntimeEvents';
import {
  type AmbientSocialState,
  createAmbientSocialState,
  enrichRuntimeAgentVisualStateWithChatter,
  createAmbientAgentVisualStates,
} from './ambientActivity';

export function useAgentVisuals(
  preview: ReturnType<typeof useRuntimePreview>,
  state: ReturnType<typeof useRuntimeEvents>['state'],
  enabled: boolean
) {
  const { registryAssetsById, renderedLayout } = preview;
  const [ambientTick, setAmbientTick] = useState(0);
  const ambientSocialStateRef = useRef<AmbientSocialState>(createAmbientSocialState());
  const renderedAgentCount = renderedLayout?.world.maps[0]?.agents.length ?? 0;
  const ambientActivityEnabled = enabled && renderedAgentCount > 0;

  useEffect(() => {
    if (!ambientActivityEnabled) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setAmbientTick((tick) => tick + 1);
    }, 2_600);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [ambientActivityEnabled]);

  useEffect(() => {
    const currentMap = renderedLayout?.world.maps[0];
    const runtimeAgentVisualStates = mapRuntimeStateToAgentVisualStates(state).map(
      (agentState, index) =>
        enrichRuntimeAgentVisualStateWithChatter(currentMap, agentState, ambientTick + index)
    );
    const runtimeAgentIds = new Set(runtimeAgentVisualStates.map((agent) => agent.agentId));
    const ambientAgentVisualStates = createAmbientAgentVisualStates(
      renderedLayout,
      registryAssetsById,
      ambientTick,
      ambientActivityEnabled,
      ambientSocialStateRef.current
    ).filter((agent) => !runtimeAgentIds.has(agent.agentId));
    const agentVisualStates = [...runtimeAgentVisualStates, ...ambientAgentVisualStates];
    const roomVisualStates = mapRuntimeStateToRoomVisualStates(state);
    dispatchObservatoryAgentVisualState(agentVisualStates, roomVisualStates);
    const timeoutId = window.setTimeout(() => {
      dispatchObservatoryAgentVisualState(agentVisualStates, roomVisualStates);
    }, 750);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [ambientActivityEnabled, ambientTick, registryAssetsById, renderedLayout, state]);
}

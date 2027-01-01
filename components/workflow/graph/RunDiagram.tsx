'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalAgencyTheme } from '@/app/providers';
import { Focus, LockKeyhole, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { ConstellationSky, SpiralGalaxy } from '@/modules/sigma-graph/ConstellationSky';
import {
  workflowGraphNodeTypes as types,
  workflowGraphEdgeTypes,
} from '@/lib/workflows/workflowGraphAdapter';
import type { GraphNode } from '@/modules/react-flow-graph/types';
import { workflowEdgeLabel } from './edgeLabels';
import type { RunProjection } from './runProjection';
import styles from './runExplorer.module.css';

type Position = { x: number; y: number; depth: number };
export const initialCamera = { angle: -0.14, pitch: 0.33, zoom: 1 };
type Camera = typeof initialCamera;
export type Arrival = { token: string; edge: string; speed: number };
export type DiagramProps = {
  data: RunProjection;
  selected?: GraphNode;
  inspect: (node: GraphNode) => void;
  receipts: Set<string>;
  current?: string;
  arrival?: Arrival;
};
export function stepColor(node: GraphNode, index: number) {
  if (node.type === types.approval) return 'var(--warning)';
  return ['var(--run-blue)', 'var(--run-violet)', 'var(--run-mint)'][index % 3];
}

// The existing WebGL overview stays mounted and paused behind this projection.
// Rotate world coordinates around the vertical axis, never the labels or hit targets.
function layout(layers: GraphNode[][], camera: Camera, width: number, height: number) {
  const columns = layers.length;
  const positions = new Map<string, Position>();
  const planes = layers.map((layer, i) => {
    const center =
      columns === 1 ? height * 0.46 : height - 68 - (i * (height - 119)) / (columns - 1);
    const radius = Math.min(
      width * 0.37,
      Math.max(width * 0.22, (layer.length - 1) * width * 0.155)
    );
    const origin =
      width * (0.5 + (layer.length === 1 ? (i % 2 ? -0.095 : 0.095) * Math.cos(camera.angle) : 0));
    layer.forEach((node, j) => {
      // Each tier shares one tilted star field. Project the actual nodes into its plane.
      const u = layer.length === 1 ? 0 : (j / (layer.length - 1)) * 2 - 1;
      const x = radius * u;
      const z = radius * (0.35 - u * u) * 0.51;
      const depth = x * Math.sin(camera.angle) + z * Math.cos(camera.angle);
      const perspective = 1 / (1 - depth / (width * 2));
      positions.set(node.id, {
        x: origin + (x * Math.cos(camera.angle) - z * Math.sin(camera.angle)) * perspective,
        y: center + Math.max(-28, Math.min(20, depth * camera.pitch * perspective)),
        depth: perspective,
      });
    });
    return { center, radius, origin, color: stepColor(layer[0], i) };
  });
  return { positions, planes, width, height };
}

function connector(a: Position, b: Position) {
  const mid = (a.x + b.x) / 2;
  if (a === b) return `M${a.x} ${a.y} c100 -100 100 100 0 0`;
  const bend = Math.abs(a.y - b.y) < 40 ? -42 : 0;
  return `M${a.x} ${a.y} Q${mid + 14} ${(a.y + b.y) / 2 + bend} ${b.x} ${b.y}`;
}

export function RunDiagram({
  data,
  selected,
  inspect,
  receipts,
  arrival,
  current,
  camera,
  setCamera,
}: DiagramProps & {
  camera: Camera;
  setCamera: React.Dispatch<React.SetStateAction<Camera>>;
}) {
  const theme = useOptionalAgencyTheme()?.theme ?? 'dark';
  const viewport = useRef<HTMLDivElement>(null);
  const [dimensions, measure] = useState({ width: 760, height: 380 });
  useEffect(() => {
    if (!viewport.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) measure({ width, height });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  const largest = Math.max(...data.layers.map((layer) => layer.length));
  const minWidth = largest > 3 ? largest * 158 : 300;
  const minHeight = Math.max(320, data.layers.length * 92);
  const drag = useRef<{ x: number; y: number; camera: Camera } | null>(null);
  const zoom = camera.zoom;
  const width = Math.max(minWidth, dimensions.width) * zoom;
  const height = Math.max(minHeight, dimensions.height) * zoom;
  const { positions, planes } = useMemo(
    () => layout(data.layers, camera, width, height),
    [data.layers, camera, width, height]
  );
  function adjust(amount: number) {
    setCamera((c) => ({ ...c, zoom: Math.min(2, Math.max(0.75, c.zoom + amount)) }));
  }
  return (
    <div className={styles.diagram} role="group" aria-label="Run dependencies">
      <div className={styles.viewport} ref={viewport}>
        <div className={styles.world} style={{ width, height }}>
          <ConstellationSky theme={theme} map />
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className={styles.space}
            aria-hidden="true"
            style={{ touchAction: 'pan-y' }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, camera };
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerMove={(e) => {
              const p = drag.current;
              if (!p) return;
              setCamera({
                ...p.camera,
                angle: p.camera.angle + (e.clientX - p.x) * 0.006,
                pitch: Math.min(0.55, Math.max(0.12, p.camera.pitch + (e.clientY - p.y) * 0.003)),
              });
            }}
          >
            {planes.map(({ center, origin, radius, color }, i) => {
              const span = radius * 1.26;
              const tilt = Math.min(56, span * camera.pitch * 0.63);
              return (
                <g
                  key={i}
                  transform={`translate(${origin} ${center})`}
                  style={{ color }}
                  pointerEvents="none"
                >
                  {planes.length <= 16 && (
                    <g
                      transform={`scale(${span / 100} ${tilt / 100}) rotate(${camera.angle * 57})`}
                      opacity=".78"
                    >
                      <SpiralGalaxy variant={i + 1} />
                    </g>
                  )}
                  <ellipse
                    rx={span}
                    ry={tilt}
                    fill="none"
                    stroke="currentColor"
                    opacity=".27"
                    strokeDasharray="2 6"
                  />
                  <path
                    d={`M${-span} 0 A${span} ${tilt} 0 0 0 ${span} 0`}
                    fill="none"
                    stroke="currentColor"
                    opacity=".23"
                  />
                </g>
              );
            })}
            {data.paths.map(({ edge, source, target }) => {
              const a = positions.get(source)!,
                b = positions.get(target)!;
              const active = edge.id === current,
                seen = receipts.has(edge.id),
                near = edge.source === selected?.id || edge.target === selected?.id;
              const gate = edge.type === workflowGraphEdgeTypes.approval;
              const d = connector(a, b);
              return (
                <g
                  key={edge.id}
                  style={{
                    color: gate
                      ? 'var(--warning)'
                      : active
                        ? 'var(--run-mint)'
                        : seen
                          ? 'var(--run-blue)'
                          : 'var(--run-line)',
                  }}
                  opacity={near || active ? 1 : 0.58}
                >
                  <title>{workflowEdgeLabel(edge)}</title>
                  <path
                    d={d}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2.6 : near ? 1.8 : 1.3}
                    strokeLinejoin="round"
                    strokeDasharray={seen ? undefined : '5 5'}
                  />
                  {a.x !== b.x && (
                    <path
                      d="M-6 -4 0 0 -6 4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      transform={`translate(${(a.x + b.x) / 2 + 7} ${(a.y + b.y) / 2 + (Math.abs(a.y - b.y) < 40 ? -21 : 0)}) rotate(${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI})`}
                    />
                  )}
                  {arrival?.edge === edge.id && (
                    <circle
                      key={arrival.token}
                      r="4.5"
                      fill="currentColor"
                      className={styles.packet}
                      data-transfer-arrival=""
                    >
                      <animateMotion path={d} dur={0.9 / arrival.speed + 's'} fill="freeze" />
                    </circle>
                  )}
                </g>
              );
            })}
            {data.nodes.map((n, i) => {
              const p = positions.get(n.id)!,
                chosen = n.id === selected?.id;
              const color = stepColor(n, i);
              return (
                <g
                  key={n.id}
                  transform={`translate(${p.x} ${p.y}) scale(${p.depth})`}
                  style={{ color }}
                  pointerEvents="none"
                >
                  <circle
                    r={chosen ? 18 : 11}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  {chosen && <circle r="26" stroke="currentColor" opacity=".5" fill="none" />}
                  <circle r="7" fill="currentColor" className={styles.light} />
                  <circle r="3.6" fill="white" />
                </g>
              );
            })}
          </svg>
          {data.nodes.map((node, i) => {
            const { x, y } = positions.get(node.id)!;
            const gate = node.type === types.approval;
            return (
              <button
                key={node.id}
                type="button"
                aria-label={'Inspect ' + node.label}
                aria-pressed={node.id === selected?.id}
                onClick={() => inspect(node)}
                style={
                  {
                    left: (x / width) * 100 + '%',
                    top: (y / height) * 100 + '%',
                    '--tone': stepColor(node, i),
                  } as React.CSSProperties
                }
                title={node.label}
                className={styles.star}
              >
                <span>
                  {gate ? <LockKeyhole size={14} /> : <i />}
                  <b>{node.label}</b>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.legend}>
        <span>━ Recorded</span>
        <span>┄ Configured</span>

        <span className="ml-auto hidden sm:inline">Drag to orbit</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Zoom out of run"
          onClick={() => adjust(-0.15)}
        >
          <Minus size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Zoom into run"
          onClick={() => adjust(0.15)}
        >
          <Plus size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Reset run camera"
          onClick={() => {
            setCamera(initialCamera);
            viewport.current?.scrollTo?.(0, 0);
          }}
        >
          <Focus size={14} />
        </Button>
      </div>
    </div>
  );
}

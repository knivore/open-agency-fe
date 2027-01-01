'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalAgencyTheme } from '@/app/providers';
import { Focus, LockKeyhole, Minus, Plus, Split, SquareCheck } from 'lucide-react';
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
function layout(
  layers: GraphNode[][],
  flat: boolean,
  camera: Camera,
  width: number,
  height: number
) {
  const columns = layers.length;
  const positions = new Map<string, Position>();
  const planes = layers.map((layer, i) => {
    const t = (i + 0.5) / columns;
    const center = flat
      ? width * t
      : columns === 1
        ? height * 0.46
        : height - 68 - (i * (height - 115)) / (columns - 1);
    const radius = Math.min(
      width * 0.37,
      Math.max(width * 0.18, (layer.length - 1) * width * 0.155)
    );
    layer.forEach((node, j) => {
      if (flat) {
        positions.set(node.id, {
          x: center,
          y: 34 + ((j + 0.5) * (height - 34)) / layer.length,
          depth: 1,
        });
        return;
      }
      // Spread nodes over the forward half of an ellipse. A small offset keeps
      // single-step layers readable without inventing extra workflow nodes.
      const u = layer.length === 1 ? 0 : (j / (layer.length - 1)) * 2 - 1;
      const x = layer.length === 1 ? (i % 2 ? -0.09 : 0.065) * width : radius * u;
      const z = radius * (0.35 - u * u) * 0.51;
      const depth = x * Math.sin(camera.angle) + z * Math.cos(camera.angle);
      const perspective = 1 / (1 - depth / (width * 2));
      positions.set(node.id, {
        x: width * 0.53 + (x * Math.cos(camera.angle) - z * Math.sin(camera.angle)) * perspective,
        y: center + Math.max(-28, Math.min(20, depth * camera.pitch * perspective)),
        depth: perspective,
      });
    });
    return { center, radius };
  });
  return { positions, planes, width, height };
}

function connector(a: Position, b: Position, flat: boolean) {
  const mid = (a.x + b.x) / 2;
  if (a === b) return `M${a.x} ${a.y} c100 -100 100 100 0 0`;
  if (flat && a.x !== b.x) return `M${a.x} ${a.y} H${mid} V${b.y} H${b.x}`;
  const bend = Math.abs(a.y - b.y) < 40 ? -42 : 0;
  return `M${a.x} ${a.y} Q${mid + (flat ? 225 : 14)} ${(a.y + b.y) / 2 + bend} ${b.x} ${b.y}`;
}

export function RunDiagram({
  data,
  selected,
  inspect,
  receipts,
  arrival,
  current,
  flat,
  camera,
  setCamera,
}: DiagramProps & {
  flat: boolean;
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
  const minWidth = flat
    ? Math.max(540, data.layers.length * 210)
    : largest > 3
      ? largest * 158
      : 300;
  const minHeight = flat
    ? Math.max(308, largest * 96 + 40)
    : Math.max(320, data.layers.length * 88);
  const drag = useRef<{ x: number; y: number; camera: Camera } | null>(null);
  const zoom = flat ? 1 : camera.zoom;
  const width = Math.max(minWidth, dimensions.width) * zoom;
  const height = Math.max(minHeight, dimensions.height) * zoom;
  const { positions, planes } = useMemo(
    () => layout(data.layers, flat, camera, width, height),
    [data.layers, flat, camera, width, height]
  );
  function adjust(amount: number) {
    setCamera((c) => ({ ...c, zoom: Math.min(2, Math.max(0.75, c.zoom + amount)) }));
  }
  return (
    <div
      className={styles.diagram}
      role="group"
      aria-label={flat ? 'Recorded workflow' : 'Run dependencies'}
    >
      <div className={styles.viewport} ref={viewport}>
        <div className={styles.world} data-flat={flat} style={{ width, height }}>
          {!flat && <ConstellationSky theme={theme} map />}
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className={styles.space}
            aria-hidden="true"
            style={{ touchAction: flat ? 'auto' : 'pan-y' }}
            onPointerDown={(e) => {
              if (flat || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, camera };
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerMove={(e) => {
              const p = drag.current;
              if (!p || flat) return;
              setCamera({
                ...p.camera,
                angle: p.camera.angle + (e.clientX - p.x) * 0.006,
                pitch: Math.min(0.55, Math.max(0.12, p.camera.pitch + (e.clientY - p.y) * 0.003)),
              });
            }}
          >
            {planes.map(({ center, radius }, i) =>
              flat ? (
                <g key={i}>
                  <path
                    d={`M${center - width / planes.length / 2} 0v${height}`}
                    stroke="var(--agency-shell-border)"
                  />
                  <text x={center} y={24} textAnchor="middle">
                    Stage {i + 1}
                  </text>
                </g>
              ) : (
                <g key={i}>
                  <text x={8} y={center - 15}>
                    L{i + 1}
                  </text>
                  <g
                    transform={`translate(${width * 0.53} ${center})`}
                    stroke="var(--run-blue)"
                    fill="none"
                  >
                    <ellipse rx={radius * 1.08} ry={radius * camera.pitch * 0.56} opacity=".32" />
                    <ellipse
                      rx={radius}
                      ry={radius * camera.pitch * 0.52}
                      opacity=".25"
                      strokeDasharray="2 6"
                    />
                  </g>
                </g>
              )
            )}
            {data.paths.map(({ edge, source, target }) => {
              const a = positions.get(source)!,
                b = positions.get(target)!;
              const active = edge.id === current,
                seen = receipts.has(edge.id),
                near = edge.source === selected?.id || edge.target === selected?.id;
              const gate = edge.type === workflowGraphEdgeTypes.approval;
              const d = connector(a, b, flat);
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
                      transform={`translate(${(a.x + b.x) / 2 + (flat ? 0 : 7)} ${(a.y + b.y) / 2 + (!flat && Math.abs(a.y - b.y) < 40 ? -21 : 0)}) rotate(${(Math.atan2(b.y - a.y, flat && a.y !== b.y ? 0 : b.x - a.x) * 180) / Math.PI})`}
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
              return flat ? null : (
                <g
                  key={n.id}
                  transform={`translate(${p.x} ${p.y}) scale(${p.depth})`}
                  style={{ color }}
                  pointerEvents="none"
                >
                  {data.nodes.length <= 20 && (
                    <g
                      transform={width < 540 ? 'scale(.55 .26)' : 'scale(1.05 .42)'}
                      opacity={chosen ? 1 : 0.88}
                    >
                      <SpiralGalaxy variant={i} />
                    </g>
                  )}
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
            const Icon = gate ? LockKeyhole : node.type === types.router ? Split : SquareCheck;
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
                className={flat ? styles.card : styles.star}
              >
                <span>
                  {flat || gate ? <Icon size={14} /> : <i />}
                  <b>{node.label}</b>
                </span>
                {flat && (
                  <small>
                    {gate
                      ? String(node.data?.taskName ?? 'Approval gate')
                      : node.type === types.router
                        ? 'Condition'
                        : node.data?.humanApprovalRequired
                          ? 'Approval required'
                          : data.paths.some(
                                (p) => p.target === node.id && p.source !== p.edge.source
                              )
                            ? 'If approved'
                            : 'Task'}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.legend}>
        <span>━ Recorded</span>
        <span>┄ Configured</span>
        {!flat && (
          <>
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
          </>
        )}
      </div>
    </div>
  );
}

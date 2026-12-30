'use client';

import React, { useMemo } from 'react';
import type {
  WorkflowEdgeView,
  WorkflowNodeView,
  WorkflowSimulationView,
} from '@/lib/api';

interface WorkflowDagCanvasProps {
  nodes: WorkflowNodeView[];
  edges: WorkflowEdgeView[];
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  simulation?: WorkflowSimulationView | null;
}

const NODE_W = 200;
const NODE_H = 74;
const COL_GAP = 40;
const ROW_GAP = 64;
const PAD_X = 32;
const PAD_Y = 28;

function computeLayout(nodes: WorkflowNodeView[], edges: WorkflowEdgeView[]) {
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  const nodeMap = new Map<string, WorkflowNodeView>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    children.get(e.source)?.push(e.target);
  }

  const level = new Map<string, number>();
  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      level.set(n.id, 0);
      queue.push(n.id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    const nextLvl = (level.get(id) ?? 0) + 1;
    for (const child of children.get(id) ?? []) {
      if ((level.get(child) ?? -1) < nextLvl) {
        level.set(child, nextLvl);
      }
      inDegree.set(child, (inDegree.get(child) ?? 1) - 1);
      if (inDegree.get(child) === 0) {
        queue.push(child);
      }
    }
  }

  const layers = new Map<number, WorkflowNodeView[]>();
  let maxLayer = 0;
  for (const n of nodes) {
    const l = level.get(n.id) ?? 0;
    if (l > maxLayer) maxLayer = l;
    const list = layers.get(l) ?? [];
    list.push(n);
    layers.set(l, list);
  }

  let maxCols = 1;
  for (const list of layers.values()) {
    if (list.length > maxCols) maxCols = list.length;
  }

  const width = Math.max(420, PAD_X * 2 + maxCols * NODE_W + (maxCols - 1) * COL_GAP);
  const height = Math.max(260, PAD_Y * 2 + (maxLayer + 1) * NODE_H + maxLayer * ROW_GAP);

  const positions = new Map<string, { x: number; y: number }>();
  for (let l = 0; l <= maxLayer; l += 1) {
    const list = layers.get(l) ?? [];
    const rowWidth = list.length * NODE_W + Math.max(0, list.length - 1) * COL_GAP;
    const startX = (width - rowWidth) / 2;
    const y = PAD_Y + l * (NODE_H + ROW_GAP);
    list.forEach((n, idx) => {
      positions.set(n.id, { x: startX + idx * (NODE_W + COL_GAP), y });
    });
  }

  return { width, height, positions };
}

export function WorkflowDagCanvas({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
  simulation,
}: WorkflowDagCanvasProps) {
  const { width, height, positions } = useMemo(
    () => computeLayout(nodes, edges),
    [nodes, edges],
  );

  const simStatus = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of simulation?.steps ?? []) {
      map.set(s.nodeId, s.status);
    }
    return map;
  }, [simulation]);

  return (
    <section
      className="ck-studio-canvas"
      aria-label="Workflow DAG canvas"
      style={{ overflowX: 'auto', padding: 12, display: 'block' }}
    >
      <div style={{ position: 'relative', width, height, margin: '0 auto' }}>
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          <defs>
            <marker
              id="ck-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="#171918" />
            </marker>
            <marker
              id="ck-arrow-green"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="#168344" />
            </marker>
          </defs>
          {edges.map((e) => {
            const from = positions.get(e.source);
            const to = positions.get(e.target);
            if (!from || !to) return null;

            const x1 = from.x + NODE_W / 2;
            const y1 = from.y + NODE_H;
            const x2 = to.x + NODE_W / 2;
            const y2 = to.y;
            const midY = (y1 + y2) / 2;
            const highlighted = selectedNodeId === e.source || selectedNodeId === e.target;
            const isTrue = e.conditionBranch === 'true';
            const stroke = isTrue ? '#168344' : '#171918';

            return (
              <g key={e.id}>
                <path
                  d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2 - 2}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={highlighted ? 2.5 : 1.5}
                  strokeOpacity={selectedNodeId && !highlighted ? 0.3 : 1}
                  markerEnd={isTrue ? 'url(#ck-arrow-green)' : 'url(#ck-arrow)'}
                />
                {e.conditionBranch && (
                  <g>
                    <rect
                      x={(x1 + x2) / 2 - 22}
                      y={midY - 9}
                      width={44}
                      height={18}
                      rx={9}
                      fill={isTrue ? '#D0EBDD' : '#E5E2D9'}
                      stroke="#171918"
                      strokeWidth={1}
                    />
                    <text
                      x={(x1 + x2) / 2}
                      y={midY + 3}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="600"
                      fill="#171918"
                    >
                      {e.conditionBranch}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const isSelected = selectedNodeId === node.id;
          const status = simStatus.get(node.id);
          const bg =
            status === 'SKIPPED'
              ? 'var(--grey)'
              : node.type === 'condition' || node.type === 'approval' || node.type === 'delay'
                ? 'var(--yellow)'
                : node.type === 'action'
                  ? 'var(--mint)'
                  : 'var(--white)';

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: NODE_W,
                height: NODE_H,
                padding: '10px 14px',
                borderRadius: 16,
                border: isSelected ? '2px solid var(--ink)' : '1px solid var(--ink)',
                background: bg,
                color: 'var(--ink)',
                textAlign: 'left',
                cursor: 'pointer',
                opacity: status === 'SKIPPED' ? 0.6 : 1,
                boxShadow: isSelected ? '0 8px 20px rgb(23 25 24 / 0.14)' : 'none',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 3,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="ck-label" style={{ fontSize: '0.625rem' }}>{node.type}</span>
                {status && (
                  <span className="ck-mono-id" style={{ fontSize: '0.6rem', fontWeight: 600 }}>
                    {status === 'WAITING_FOR_APPROVAL' ? 'PAUSED' : status}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: '0.84rem',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                }}
              >
                {node.label}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type {
  WorkflowEdgeView,
  WorkflowNodeView,
  WorkflowSimulationView,
} from '@/lib/api';

export type NodePositionMap = Record<string, { x: number; y: number }>;

interface CkmosNodeData extends Record<string, unknown> {
  nodeType: WorkflowNodeView['type'];
  label: string;
  sublabel?: string;
  simStatus?: string;
}

type CkmosFlowNode = Node<CkmosNodeData, 'ckmosNode'>;

function nodeBg(nodeType: WorkflowNodeView['type'], simStatus?: string): string {
  if (simStatus === 'SKIPPED') return '#E5E2D9';
  if (nodeType === 'condition' || nodeType === 'approval' || nodeType === 'delay') {
    return '#F1DE56';
  }
  if (nodeType === 'action') return '#D0EBDD';
  return '#FFFFFF';
}

function summarizeConfig(node: WorkflowNodeView): string | undefined {
  const c = node.config || {};
  if (typeof c.eventType === 'string') {
    return c.cron ? `${c.eventType} (${String(c.cron)})` : c.eventType;
  }
  if (typeof c.actionType === 'string') return c.actionType;
  if (typeof c.approverRole === 'string') return `approver: ${c.approverRole}`;
  if (typeof c.field === 'string') {
    return `${c.field} ${String(c.operator ?? '')} ${String(c.value ?? '')}`.trim();
  }
  if (c.delayHours !== undefined) return `wait ${String(c.delayHours)}h`;
  return undefined;
}

function CkmosNodeCard({ data, selected }: NodeProps<CkmosFlowNode>) {
  const bg = nodeBg(data.nodeType, data.simStatus);
  const canHaveSource = data.nodeType !== 'end';
  const canHaveTarget = data.nodeType !== 'trigger';

  return (
    <div
      style={{
        width: 216,
        padding: '10px 14px',
        borderRadius: 16,
        border: selected ? '2px solid #171918' : '1px solid #171918',
        background: bg,
        color: '#171918',
        opacity: data.simStatus === 'SKIPPED' ? 0.65 : 1,
        boxShadow: selected ? '0 10px 24px rgb(23 25 24 / 0.16)' : '0 4px 12px rgb(23 25 24 / 0.06)',
        fontFamily: 'var(--font-head)',
      }}
    >
      {canHaveTarget && (
        <Handle
          type="target"
          position={Position.Top}
          style={{ width: 10, height: 10, background: '#171918', border: '2px solid #F7F7F3' }}
        />
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span className="ck-label" style={{ fontSize: '0.625rem' }}>
          {data.nodeType}
        </span>
        {data.simStatus && (
          <span className="ck-mono-id" style={{ fontSize: '0.58rem', fontWeight: 700 }}>
            {data.simStatus === 'WAITING_FOR_APPROVAL' ? 'PAUSED' : data.simStatus}
          </span>
        )}
      </div>
      <div style={{ fontWeight: 600, fontSize: '0.86rem', marginTop: 3, lineHeight: 1.25 }}>
        {data.label}
      </div>
      {data.sublabel && (
        <div
          className="ck-mono-id"
          style={{
            fontSize: '0.68rem',
            opacity: 0.72,
            marginTop: 4,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {data.sublabel}
        </div>
      )}
      {canHaveSource && (
        <Handle
          type="source"
          position={Position.Bottom}
          style={{ width: 10, height: 10, background: '#168344', border: '2px solid #F7F7F3' }}
        />
      )}
    </div>
  );
}

const nodeTypes = { ckmosNode: CkmosNodeCard };

function computeInitialPositions(
  nodes: WorkflowNodeView[],
  edges: WorkflowEdgeView[],
): NodePositionMap {
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  const nodeIds = new Set(nodes.map((n) => n.id));

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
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
      if ((level.get(child) ?? -1) < nextLvl) level.set(child, nextLvl);
      inDegree.set(child, (inDegree.get(child) ?? 1) - 1);
      if (inDegree.get(child) === 0) queue.push(child);
    }
  }

  const layers = new Map<number, WorkflowNodeView[]>();
  for (const n of nodes) {
    const l = level.get(n.id) ?? 0;
    const list = layers.get(l) ?? [];
    list.push(n);
    layers.set(l, list);
  }

  const out: NodePositionMap = {};
  for (const [lvl, list] of layers.entries()) {
    const rowWidth = list.length * 256;
    const startX = Math.max(40, (640 - rowWidth) / 2);
    list.forEach((n, idx) => {
      out[n.id] = { x: startX + idx * 256, y: 36 + lvl * 138 };
    });
  }
  return out;
}

export interface WorkflowDagCanvasProps {
  graphKey: string;
  nodes: WorkflowNodeView[];
  edges: WorkflowEdgeView[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  simulation?: WorkflowSimulationView | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onConnectEdge: (source: string, target: string) => void;
  onDropNewNode: (type: WorkflowNodeView['type'], pos: { x: number; y: number }) => void;
}

function FlowCanvasInner({
  graphKey,
  nodes: modelNodes,
  edges: modelEdges,
  selectedNodeId,
  selectedEdgeId,
  simulation,
  onSelectNode,
  onSelectEdge,
  onConnectEdge,
  onDropNewNode,
}: WorkflowDagCanvasProps) {
  const { screenToFlowPosition, fitView } = useReactFlow();
  const positionsRef = useRef<NodePositionMap>({});
  const lastGraphKeyRef = useRef<string>('');

  const simStatus = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of simulation?.steps ?? []) {
      map.set(s.nodeId, s.status);
    }
    return map;
  }, [simulation]);

  const toFlowNodes = useCallback(
    (sourceNodes: WorkflowNodeView[], posMap: NodePositionMap): CkmosFlowNode[] =>
      sourceNodes.map((n) => ({
        id: n.id,
        type: 'ckmosNode',
        position: posMap[n.id] ?? { x: 180, y: 120 },
        selected: selectedNodeId === n.id,
        data: {
          nodeType: n.type,
          label: n.label,
          sublabel: summarizeConfig(n),
          simStatus: simStatus.get(n.id),
        },
      })),
    [selectedNodeId, simStatus],
  );

  const toFlowEdges = useCallback(
    (sourceEdges: WorkflowEdgeView[]): Edge[] =>
      sourceEdges.map((e) => {
        const isTrue = e.conditionBranch === 'true';
        const isSelected = selectedEdgeId === e.id;
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.conditionBranch,
          selected: isSelected,
          type: 'smoothstep',
          animated: isTrue,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isTrue ? '#168344' : '#171918',
          },
          style: {
            stroke: isTrue ? '#168344' : '#171918',
            strokeWidth: isSelected ? 3 : 1.75,
          },
          labelStyle: {
            fontFamily: 'IBM Plex Mono, monospace',
            fontSize: 10,
            fontWeight: 600,
            fill: '#171918',
          },
          labelBgStyle: {
            fill: isTrue ? '#D0EBDD' : '#E5E2D9',
            stroke: '#171918',
          },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 9,
        };
      }),
    [selectedEdgeId],
  );

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<CkmosFlowNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Re-layout only when switching template/graphKey; otherwise preserve dragged positions.
  useEffect(() => {
    if (lastGraphKeyRef.current !== graphKey) {
      positionsRef.current = computeInitialPositions(modelNodes, modelEdges);
      lastGraphKeyRef.current = graphKey;
      setRfNodes(toFlowNodes(modelNodes, positionsRef.current));
      setRfEdges(toFlowEdges(modelEdges));
      const t = setTimeout(() => void fitView({ padding: 0.2 }), 40);
      return () => clearTimeout(t);
    }

    // Add default position for any newly dropped node missing from positionsRef
    for (const n of modelNodes) {
      if (!positionsRef.current[n.id]) {
        positionsRef.current[n.id] = { x: 180, y: 120 + Object.keys(positionsRef.current).length * 40 };
      }
    }
    setRfNodes(toFlowNodes(modelNodes, positionsRef.current));
    setRfEdges(toFlowEdges(modelEdges));
  }, [graphKey, modelNodes, modelEdges, toFlowNodes, toFlowEdges, setRfNodes, setRfEdges, fitView]);

  const handleNodeDragStop = useCallback(
    (_event: unknown, node: CkmosFlowNode) => {
      positionsRef.current[node.id] = { x: node.position.x, y: node.position.y };
    },
    [],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      onConnectEdge(connection.source, connection.target);
    },
    [onConnectEdge],
  );

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/ckmos-node-type') as WorkflowNodeView['type'];
      if (!type) return;
      const pos = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      onDropNewNode(type, pos);
      positionsRef.current['__pending__'] = pos;
    },
    [screenToFlowPosition, onDropNewNode],
  );

  // Sync any pending drop position to the newest node id
  useEffect(() => {
    const pending = positionsRef.current['__pending__'];
    if (!pending || modelNodes.length === 0) return;
    const newest = modelNodes[modelNodes.length - 1];
    positionsRef.current[newest.id] = pending;
    delete positionsRef.current['__pending__'];
    setRfNodes(toFlowNodes(modelNodes, positionsRef.current));
  }, [modelNodes, setRfNodes, toFlowNodes]);

  return (
    <section
      className="ck-studio-canvas"
      aria-label="Interactive React Flow workflow editor"
      style={{ padding: 0, height: 540, width: '100%', overflow: 'hidden', display: 'block' }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={handleNodeDragStop}
        onConnect={handleConnect}
        onNodeClick={(_e, node) => {
          onSelectEdge(null);
          onSelectNode(node.id);
        }}
        onEdgeClick={(_e, edge) => {
          onSelectNode(null);
          onSelectEdge(edge.id);
        }}
        onPaneClick={() => {
          onSelectNode(null);
          onSelectEdge(null);
        }}
        fitView
        deleteKeyCode={null}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="rgba(23, 25, 24, 0.16)" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => nodeBg((n.data as CkmosNodeData).nodeType, (n.data as CkmosNodeData).simStatus)}
          maskColor="rgba(247, 247, 243, 0.72)"
        />
      </ReactFlow>
    </section>
  );
}

export function WorkflowDagCanvas(props: WorkflowDagCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}

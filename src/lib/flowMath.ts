import type {
  AccentColor,
  ClockMode,
  ClockTask,
  FlowEdge,
  FlowEdgeStyle,
  FlowNode,
  FlowNodeType,
  FlowPort,
} from '../types/planner';
import { formatDuration, formatTimeRange } from './clockMath';

export interface FlowViewport {
  panX: number;
  panY: number;
  zoom: number;
}

export const MIN_FLOW_ZOOM = 0.32;
export const MAX_FLOW_ZOOM = 1.6;

/**
 * Zooms a flowchart viewport so the exact world coordinate under `(anchorX, anchorY)`
 * remains pinned at the same viewport pixel after zooming.
 */
export function zoomViewportAtPoint(
  current: FlowViewport,
  anchorX: number,
  anchorY: number,
  nextZoomRaw: number,
  minZoom = MIN_FLOW_ZOOM,
  maxZoom = MAX_FLOW_ZOOM,
): FlowViewport {
  const nextZoom = Number(Math.max(minZoom, Math.min(maxZoom, nextZoomRaw)).toFixed(3));
  if (nextZoom === current.zoom) return current;
  const worldX = (anchorX - current.panX) / current.zoom;
  const worldY = (anchorY - current.panY) / current.zoom;
  return {
    zoom: nextZoom,
    panX: anchorX - worldX * nextZoom,
    panY: anchorY - worldY * nextZoom,
  };
}

/**
 * Computes a smooth zoom factor from a wheel deltaY value (handles both discrete mouse wheels
 * and fine-grained trackpad scroll deltas).
 */
export function wheelDeltaToZoomFactor(deltaY: number, deltaMode = 0): number {
  const normalized = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 240 : deltaY;
  const clamped = Math.max(-180, Math.min(180, normalized));
  return Math.exp(-clamped * 0.0018);
}

export const NODE_DIMENSIONS: Record<FlowNodeType, { width: number; height: number }> = {
  start: { width: 196, height: 74 },
  task: { width: 264, height: 126 },
  decision: { width: 244, height: 118 },
  milestone: { width: 256, height: 122 },
  break: { width: 224, height: 96 },
};

export const VALID_NODE_TYPES: FlowNodeType[] = ['start', 'task', 'decision', 'milestone', 'break'];
export const VALID_PORTS: FlowPort[] = ['top', 'right', 'bottom', 'left'];
export const VALID_EDGE_STYLES: FlowEdgeStyle[] = ['solid', 'dashed'];

export function createFlowNodeId(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 7);
  return `n-${base || 'node'}-${rand}`;
}

export function createFlowEdgeId(source: string, target: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `e-${source.slice(0, 10)}-${target.slice(0, 10)}-${rand}`;
}

export function getPortPoint(
  node: Pick<FlowNode, 'x' | 'y' | 'type'>,
  port: FlowPort,
): { x: number; y: number } {
  const { width, height } = NODE_DIMENSIONS[node.type] ?? NODE_DIMENSIONS.task;
  switch (port) {
    case 'top':
      return { x: node.x + width / 2, y: node.y };
    case 'bottom':
      return { x: node.x + width / 2, y: node.y + height };
    case 'left':
      return { x: node.x, y: node.y + height / 2 };
    case 'right':
    default:
      return { x: node.x + width, y: node.y + height / 2 };
  }
}

export function pickBestPorts(
  source: Pick<FlowNode, 'x' | 'y' | 'type'>,
  target: Pick<FlowNode, 'x' | 'y' | 'type'>,
): { sourcePort: FlowPort; targetPort: FlowPort } {
  const sDim = NODE_DIMENSIONS[source.type] ?? NODE_DIMENSIONS.task;
  const tDim = NODE_DIMENSIONS[target.type] ?? NODE_DIMENSIONS.task;
  const sx = source.x + sDim.width / 2;
  const sy = source.y + sDim.height / 2;
  const tx = target.x + tDim.width / 2;
  const ty = target.y + tDim.height / 2;
  const dx = tx - sx;
  const dy = ty - sy;

  if (Math.abs(dx) >= Math.abs(dy) * 0.75) {
    return dx >= 0
      ? { sourcePort: 'right', targetPort: 'left' }
      : { sourcePort: 'left', targetPort: 'right' };
  }
  return dy >= 0
    ? { sourcePort: 'bottom', targetPort: 'top' }
    : { sourcePort: 'top', targetPort: 'bottom' };
}

export interface SnapTarget {
  nodeId: string;
  port: FlowPort;
  x: number;
  y: number;
  distance: number;
}

/**
 * Finds the nearest magnetic link port on another node within `maxDistance`
 * world pixels of the dragged arrow tip (counting from the node's box edge).
 */
export function findSnapTarget(
  point: { x: number; y: number },
  nodes: Pick<FlowNode, 'id' | 'x' | 'y' | 'type'>[],
  excludeNodeId: string,
  maxDistance = 76,
): SnapTarget | null {
  let best: SnapTarget | null = null;
  let bestEdgeDist = Infinity;

  for (const node of nodes) {
    if (node.id === excludeNodeId) continue;
    const dim = NODE_DIMENSIONS[node.type] ?? NODE_DIMENSIONS.task;
    // Distance from pointer to the node's outer bounding box (0 when inside)
    const clampedX = Math.max(node.x, Math.min(point.x, node.x + dim.width));
    const clampedY = Math.max(node.y, Math.min(point.y, node.y + dim.height));
    const boxDist = Math.hypot(point.x - clampedX, point.y - clampedY);
    if (boxDist > maxDistance) continue;

    // Pick whichever of the 4 ports is closest to the pointer
    let chosenPort: FlowPort = 'left';
    let chosenPt = getPortPoint(node, 'left');
    let chosenPortDist = Math.hypot(point.x - chosenPt.x, point.y - chosenPt.y);

    for (const port of VALID_PORTS) {
      const pt = getPortPoint(node, port);
      const d = Math.hypot(point.x - pt.x, point.y - pt.y);
      if (d < chosenPortDist) {
        chosenPortDist = d;
        chosenPort = port;
        chosenPt = pt;
      }
    }

    if (
      boxDist < bestEdgeDist ||
      (boxDist === bestEdgeDist && best && chosenPortDist < best.distance)
    ) {
      bestEdgeDist = boxDist;
      best = {
        nodeId: node.id,
        port: chosenPort,
        x: chosenPt.x,
        y: chosenPt.y,
        distance: chosenPortDist,
      };
    }
  }

  return best;
}

export function buildBezierEdgePath(
  start: { x: number; y: number },
  sourcePort: FlowPort,
  end: { x: number; y: number },
  targetPort: FlowPort,
): { path: string; midX: number; midY: number } {
  const dist = Math.max(48, Math.min(180, Math.hypot(end.x - start.x, end.y - start.y) * 0.45));

  const offset = (pt: { x: number; y: number }, port: FlowPort) => {
    switch (port) {
      case 'top':
        return { x: pt.x, y: pt.y - dist };
      case 'bottom':
        return { x: pt.x, y: pt.y + dist };
      case 'left':
        return { x: pt.x - dist, y: pt.y };
      case 'right':
      default:
        return { x: pt.x + dist, y: pt.y };
    }
  };

  const c1 = offset(start, sourcePort);
  const c2 = offset(end, targetPort);
  const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  // Exact cubic Bezier midpoint at t = 0.5
  const midX = 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x;
  const midY = 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y;
  return { path, midX, midY };
}

/**
 * Clean left-to-right layered DAG layout for flowchart nodes.
 * Handles branching graphs, disconnected nodes, and cycles gracefully.
 */
export function autoLayoutFlow(nodes: FlowNode[], edges: FlowEdge[]): FlowNode[] {
  if (nodes.length === 0) return [];

  const nodeIds = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    incoming.set(n.id, []);
    outgoing.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) continue;
    outgoing.get(e.source)!.push(e.target);
    incoming.get(e.target)!.push(e.source);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Kahn's algorithm with longest-path layer assignment
  const layer = new Map<string, number>();
  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
      layer.set(n.id, 0);
    }
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited.add(id);
    const currentLayer = layer.get(id) ?? 0;
    for (const next of outgoing.get(id) ?? []) {
      const candidate = currentLayer + 1;
      if ((layer.get(next) ?? 0) < candidate) {
        layer.set(next, candidate);
      }
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg <= 0 && !visited.has(next)) {
        queue.push(next);
      }
    }
  }

  // Any remaining nodes (cycles or isolated) get placed cleanly after visited layers
  let maxLayer = 0;
  for (const l of layer.values()) maxLayer = Math.max(maxLayer, l);
  for (const n of nodes) {
    if (!layer.has(n.id)) {
      layer.set(n.id, incoming.get(n.id)!.length === 0 ? 0 : maxLayer + 1);
    }
  }

  // Group nodes by layer
  const columns = new Map<number, FlowNode[]>();
  for (const n of nodes) {
    const l = layer.get(n.id) ?? 0;
    const list = columns.get(l) ?? [];
    list.push(n);
    columns.set(l, list);
  }

  const sortedLayers = Array.from(columns.keys()).sort((a, b) => a - b);
  const START_X = 64;
  const START_Y = 120;
  const COL_GAP = 96;
  const ROW_GAP = 44;

  const positioned = new Map<string, { x: number; y: number }>();
  let cursorX = START_X;

  // Estimate max column height to vertically center shorter columns
  let maxColHeight = 0;
  for (const colIdx of sortedLayers) {
    const colNodes = columns.get(colIdx)!;
    const colHeight =
      colNodes.reduce((sum, n) => sum + (NODE_DIMENSIONS[n.type] ?? NODE_DIMENSIONS.task).height, 0) +
      Math.max(0, colNodes.length - 1) * ROW_GAP;
    maxColHeight = Math.max(maxColHeight, colHeight);
  }

  for (const colIdx of sortedLayers) {
    const colNodes = columns.get(colIdx)!;
    const colWidth = colNodes.reduce(
      (max, n) => Math.max(max, (NODE_DIMENSIONS[n.type] ?? NODE_DIMENSIONS.task).width),
      180,
    );
    const colHeight =
      colNodes.reduce((sum, n) => sum + (NODE_DIMENSIONS[n.type] ?? NODE_DIMENSIONS.task).height, 0) +
      Math.max(0, colNodes.length - 1) * ROW_GAP;

    let cursorY = START_Y + Math.max(0, (maxColHeight - colHeight) / 2);

    for (const n of colNodes) {
      const dim = NODE_DIMENSIONS[n.type] ?? NODE_DIMENSIONS.task;
      positioned.set(n.id, {
        x: Math.round(cursorX + (colWidth - dim.width) / 2),
        y: Math.round(cursorY),
      });
      cursorY += dim.height + ROW_GAP;
    }
    cursorX += colWidth + COL_GAP;
  }

  return nodes.map((n) => {
    const pt = positioned.get(n.id);
    return pt ? { ...n, x: pt.x, y: pt.y } : n;
  });
}

/** Builds a clean connected flowchart chronologically from a day's Clock tasks. */
export function buildFlowFromTasks(
  dateKey: string,
  dayTasks: ClockTask[],
  clockMode: ClockMode = '24h',
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const sorted = dayTasks
    .slice()
    .sort((a, b) => a.startMinutes - b.startMinutes || a.title.localeCompare(b.title));

  if (sorted.length === 0) {
    return {
      nodes: [
        {
          id: `n-start-${dateKey}`,
          dateKey,
          type: 'start',
          label: 'Day Start',
          subtitle: 'Add tasks or ask Agent',
          x: 80,
          y: 220,
          color: 'emerald',
        },
      ],
      edges: [],
    };
  }

  const nodes: FlowNode[] = [
    {
      id: `n-start-${dateKey}`,
      dateKey,
      type: 'start',
      label: 'Start Day',
      subtitle: formatTimeRange(sorted[0].startMinutes, 0, clockMode).split('–')[0],
      x: 64,
      y: 200,
      color: 'emerald',
    },
  ];

  const edges: FlowEdge[] = [];
  let prevId = nodes[0].id;

  sorted.forEach((task, idx) => {
    const isBreak = task.category.toLowerCase().includes('health') || task.title.toLowerCase().includes('lunch');
    const isMilestone = task.priority === 'high' && idx === sorted.length - 1;
    const nodeType: FlowNodeType = isBreak ? 'break' : isMilestone ? 'milestone' : 'task';
    const nodeId = `n-${task.id}`;
    nodes.push({
      id: nodeId,
      dateKey,
      type: nodeType,
      label: task.title,
      subtitle: `${formatTimeRange(task.startMinutes, task.durationMinutes, clockMode)} · ${formatDuration(task.durationMinutes)}`,
      x: 0,
      y: 0,
      color: task.color,
      taskId: task.id,
    });
    edges.push({
      id: createFlowEdgeId(prevId, nodeId),
      dateKey,
      source: prevId,
      target: nodeId,
      sourcePort: 'right',
      targetPort: 'left',
      label: idx === 0 ? 'begin' : 'then',
      style: 'solid',
    });
    prevId = nodeId;
  });

  return {
    nodes: autoLayoutFlow(nodes, edges),
    edges,
  };
}

/** Computes bounding box across all nodes for Fit-to-View. */
export function getFlowBounds(nodes: FlowNode[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  if (nodes.length === 0) {
    return { minX: 0, minY: 0, maxX: 600, maxY: 400, width: 600, height: 400 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const dim = NODE_DIMENSIONS[n.type] ?? NODE_DIMENSIONS.task;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + dim.width);
    maxY = Math.max(maxY, n.y + dim.height);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(100, maxX - minX),
    height: Math.max(100, maxY - minY),
  };
}

/** Deterministic starter flowchart for today showcasing branching decision + clock-linked tasks. */
export function buildInitialSampleFlow(
  todayKey: string,
  todayTasks: ClockTask[],
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const byId = new Map(todayTasks.map((t) => [t.id, t]));
  const nodeFor = (
    id: string,
    type: FlowNodeType,
    fallbackLabel: string,
    fallbackSub: string,
    color: AccentColor,
    taskId?: string,
  ): FlowNode => {
    const t = taskId ? byId.get(taskId) : undefined;
    return {
      id,
      dateKey: todayKey,
      type,
      label: t ? t.title : fallbackLabel,
      subtitle: t
        ? `${formatTimeRange(t.startMinutes, t.durationMinutes, '24h')} · ${formatDuration(t.durationMinutes)}`
        : fallbackSub,
      x: 0,
      y: 0,
      color: t ? t.color : color,
      ...(t ? { taskId: t.id } : {}),
    };
  };

  const nodes: FlowNode[] = [
    nodeFor('n-start', 'start', 'Kickoff Day', '09:00 check-in', 'emerald'),
    nodeFor('n-focus', 'task', 'Deep Work Sprint', '09:00–10:30 · 1h 30m', 'indigo', 't-morning-focus'),
    nodeFor('n-standup', 'task', 'Product Standup', '11:00–11:45 · 45m', 'sky', 't-team-standup'),
    nodeFor('n-lunch', 'break', 'Lunch & Walk', '12:30–13:30 · 1h', 'emerald', 't-lunch-reset'),
    nodeFor('n-review-gate', 'decision', 'Prototype ready?', 'Check blockers', 'amber'),
    nodeFor('n-proto', 'task', 'Dashboard Prototyping', '14:30–16:00 · 1h 30m', 'teal', 't-design-polish'),
    nodeFor('n-reading', 'task', 'Technical Reading', '17:30–18:15 · 45m', 'amber', 't-reading-block'),
    nodeFor('n-wrap', 'milestone', 'Plan Tomorrow', '20:00–20:30 · 30m', 'rose', 't-evening-review'),
  ];

  const edges: FlowEdge[] = [
    { id: 'e-1', dateKey: todayKey, source: 'n-start', target: 'n-focus', sourcePort: 'right', targetPort: 'left', label: 'start', style: 'solid' },
    { id: 'e-2', dateKey: todayKey, source: 'n-focus', target: 'n-standup', sourcePort: 'right', targetPort: 'left', label: 'share', style: 'solid' },
    { id: 'e-3', dateKey: todayKey, source: 'n-standup', target: 'n-lunch', sourcePort: 'right', targetPort: 'left', label: 'reset', style: 'solid' },
    { id: 'e-4', dateKey: todayKey, source: 'n-lunch', target: 'n-review-gate', sourcePort: 'right', targetPort: 'left', label: 'check', style: 'solid' },
    { id: 'e-5', dateKey: todayKey, source: 'n-review-gate', target: 'n-proto', sourcePort: 'right', targetPort: 'left', label: 'yes', style: 'solid' },
    { id: 'e-6', dateKey: todayKey, source: 'n-review-gate', target: 'n-reading', sourcePort: 'bottom', targetPort: 'left', label: 'research', style: 'dashed' },
    { id: 'e-7', dateKey: todayKey, source: 'n-proto', target: 'n-wrap', sourcePort: 'right', targetPort: 'left', label: 'ship', style: 'solid' },
    { id: 'e-8', dateKey: todayKey, source: 'n-reading', target: 'n-wrap', sourcePort: 'right', targetPort: 'left', label: 'notes', style: 'dashed' },
  ];

  return {
    nodes: autoLayoutFlow(nodes, edges),
    edges,
  };
}

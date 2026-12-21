import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  Diamond,
  Edit3,
  Flag,
  GitBranch,
  LayoutGrid,
  Link2,
  Loader2,
  Maximize2,
  Minus,
  MousePointerClick,
  Play,
  Plus,
  Redo2,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDuration,
  formatTimeRange,
  minutesToTimeString,
  timeStringToMinutes,
} from '../lib/clockMath';
import { addDays, formatReadableDate, parseDateKey, toDateKey } from '../lib/dateUtils';
import {
  NODE_DIMENSIONS,
  MAX_FLOW_ZOOM,
  MIN_FLOW_ZOOM,
  buildBezierEdgePath,
  createFlowEdgeId,
  createFlowNodeId,
  findSnapTarget,
  getFlowBounds,
  getPortPoint,
  pickBestPorts,
  wheelDeltaToZoomFactor,
  zoomViewportAtPoint,
  type FlowViewport,
  type SnapTarget,
} from '../lib/flowMath';
import { ACCENT_COLORS, COLOR_ORDER } from '../lib/palette';
import type {
  AccentColor,
  ClockMode,
  ClockTask,
  FlowEdge,
  FlowEdgeStyle,
  FlowNode,
  FlowNodeType,
  FlowPort,
  TaskDraft,
} from '../types/planner';

interface FlowchartPageProps {
  dateKey: string;
  todayKey: string;
  clockMode: ClockMode;
  dayTasks: ClockTask[];
  dayNodes: FlowNode[];
  dayEdges: FlowEdge[];
  focusedTaskId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  sendingAgent: boolean;
  agentError: string | null;
  providerShortName: string;
  addNodeSignal: number;
  onChangeDate: (dateKey: string) => void;
  onClearFocusedTask: () => void;
  onCommitFlow: (nextNodes: FlowNode[], nextEdges: FlowEdge[], recordHistory?: boolean) => void;
  onAutoLayout: () => void;
  onAutoMapFromClock: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleTaskComplete: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<ClockTask>) => void;
  onCreateTaskAndLink: (node: FlowNode, draft: TaskDraft) => void;
  onEditTaskModal: (task: ClockTask) => void;
  onJumpToClock: (taskId?: string) => void;
  onRunAgent: (prompt: string) => Promise<void>;
  onDismissAgentError: () => void;
}

const NODE_TYPE_META: Record<
  FlowNodeType,
  { label: string; icon: React.ComponentType<{ className?: string }>; defaultColor: AccentColor }
> = {
  start: { label: 'Start', icon: Play, defaultColor: 'emerald' },
  task: { label: 'Task', icon: Clock, defaultColor: 'sky' },
  decision: { label: 'Decision', icon: Diamond, defaultColor: 'amber' },
  milestone: { label: 'Milestone', icon: Flag, defaultColor: 'rose' },
  break: { label: 'Break', icon: Coffee, defaultColor: 'teal' },
};

const EDGE_LABEL_PRESETS = ['then', 'yes', 'no', 'if blocked', 'review', 'next'];

const FLOW_PROMPTS = [
  'Add a QA decision branch',
  'Insert a 15m break after Standup',
  'Map a full launch day',
];

const PORTS: FlowPort[] = ['top', 'right', 'bottom', 'left'];

function isInsideScrollableOrOverlay(target: EventTarget | null, boundary: HTMLElement): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== boundary) {
    if (node instanceof HTMLElement) {
      if (node.dataset.flowOverlay === 'true') return true;
      const style = window.getComputedStyle(node);
      const canScrollY =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 1;
      const canScrollX =
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth + 1;
      if (canScrollY || canScrollX) return true;
    }
    node = node.parentElement;
  }
  return false;
}

export function FlowchartPage({
  dateKey,
  todayKey,
  clockMode,
  dayTasks,
  dayNodes,
  dayEdges,
  focusedTaskId,
  canUndo,
  canRedo,
  sendingAgent,
  agentError,
  providerShortName,
  addNodeSignal,
  onChangeDate,
  onClearFocusedTask,
  onCommitFlow,
  onAutoLayout,
  onAutoMapFromClock,
  onUndo,
  onRedo,
  onToggleTaskComplete,
  onUpdateTask,
  onCreateTaskAndLink,
  onEditTaskModal,
  onJumpToClock,
  onRunAgent,
  onDismissAgentError,
}: FlowchartPageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState<FlowViewport>({ panX: 36, panY: 40, zoom: 0.75 });
  const pan = { x: viewport.panX, y: viewport.panY };
  const zoom = viewport.zoom;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
  } | null>(null);

  const [dragPositions, setDragPositions] = useState<Map<string, { x: number; y: number }>>(new Map());
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const nodeDragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [flowToast, setFlowToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [connecting, setConnecting] = useState<{
    sourceId: string;
    sourcePort: FlowPort;
    cursorX: number;
    cursorY: number;
    screenX: number;
    screenY: number;
    detachingEdgeId: string | null;
    originalTargetId: string | null;
    snapTarget: SnapTarget | null;
  } | null>(null);

  const showToast = useCallback((message: string) => {
    setFlowToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setFlowToast(null), 1800);
  }, []);

  const taskMap = useMemo(() => new Map(dayTasks.map((t) => [t.id, t])), [dayTasks]);

  const renderedNodes = useMemo(() => {
    if (dragPositions.size === 0) return dayNodes;
    return dayNodes.map((n) => {
      const override = dragPositions.get(n.id);
      return override ? { ...n, x: override.x, y: override.y } : n;
    });
  }, [dayNodes, dragPositions]);

  const nodeMap = useMemo(() => new Map(renderedNodes.map((n) => [n.id, n])), [renderedNodes]);

  const fitToView = useCallback((nodesToFit: FlowNode[]) => {
    const el = viewportRef.current;
    if (!el || nodesToFit.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const bounds = getFlowBounds(nodesToFit);
    const padX = Math.min(56, Math.max(20, Math.round(rect.width * 0.04)));
    const padY = Math.min(80, Math.max(36, Math.round(rect.height * 0.08)));
    const usableW = Math.max(220, rect.width - padX * 2);
    const usableH = Math.max(180, rect.height - padY * 2 - 76);
    const nextZoom = Number(
      Math.max(
        MIN_FLOW_ZOOM,
        Math.min(1.05, Math.min(usableW / bounds.width, usableH / bounds.height)),
      ).toFixed(3),
    );
    const nextPanX = (rect.width - bounds.width * nextZoom) / 2 - bounds.minX * nextZoom;
    const nextPanY = (rect.height - 84 - bounds.height * nextZoom) / 2 - bounds.minY * nextZoom;
    setViewport({
      zoom: nextZoom,
      panX: Math.round(nextPanX),
      panY: Math.round(Math.max(54, nextPanY)),
    });
  }, []);

  // Fit ONLY on initial mount or explicit date change — NEVER on node click or inspector toggle!
  const dayNodesRef = useRef(dayNodes);
  useEffect(() => {
    dayNodesRef.current = dayNodes;
  }, [dayNodes]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      fitToView(dayNodesRef.current);
    }, 30);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setDetailsOpen(false);
    setContextMenu(null);
    return () => window.clearTimeout(t);
  }, [dateKey, fitToView]);

  // Smoothly focus node navigated from Clock / Calendar / Tasks (WITHOUT zooming out!)
  useEffect(() => {
    if (!focusedTaskId) return;
    const match = dayNodes.find((n) => n.taskId === focusedTaskId);
    if (match) {
      setSelectedNodeId(match.id);
      setSelectedEdgeId(null);
      setDetailsOpen(true);
      const el = viewportRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const dim = NODE_DIMENSIONS[match.type] ?? NODE_DIMENSIONS.task;
        setViewport((prev) => ({
          ...prev,
          panX: Math.round((rect.width - 260) / 2 - (match.x + dim.width / 2) * prev.zoom),
          panY: Math.round((rect.height - 90) / 2 - (match.y + dim.height / 2) * prev.zoom),
        }));
      }
    }
    onClearFocusedTask();
  }, [focusedTaskId, dayNodes, onClearFocusedTask]);

  const handleAddNode = useCallback(
    (type: FlowNodeType, afterNode?: FlowNode) => {
      const el = viewportRef.current;
      const rect = el?.getBoundingClientRect();
      const dim = NODE_DIMENSIONS[type];
      const baseX = afterNode
        ? afterNode.x + (NODE_DIMENSIONS[afterNode.type] ?? NODE_DIMENSIONS.task).width + 96
        : rect
          ? (rect.width / 2 - pan.x) / zoom - dim.width / 2
          : 160 + dayNodes.length * 40;
      const baseY = afterNode
        ? afterNode.y
        : rect
          ? ((rect.height - 90) / 2 - pan.y) / zoom - dim.height / 2
          : 180;
      const meta = NODE_TYPE_META[type];
      const newNode: FlowNode = {
        id: createFlowNodeId(meta.label),
        dateKey,
        type,
        label:
          type === 'decision'
            ? 'Check condition?'
            : type === 'start'
              ? 'Start Flow'
              : type === 'milestone'
                ? 'Key Milestone'
                : type === 'break'
                  ? 'Short Recharge'
                  : 'New Task Step',
        subtitle:
          type === 'decision'
            ? 'Branch yes / no'
            : type === 'task'
              ? 'Click to schedule & write notes'
              : type === 'milestone'
                ? 'Target checkpoint'
                : 'Take a breather',
        x: Math.round(baseX),
        y: Math.round(baseY),
        color: meta.defaultColor,
      };
      const nextNodes = [...dayNodes, newNode];
      const nextEdges = afterNode
        ? [
            ...dayEdges,
            {
              id: createFlowEdgeId(afterNode.id, newNode.id),
              dateKey,
              source: afterNode.id,
              target: newNode.id,
              sourcePort: 'right' as FlowPort,
              targetPort: 'left' as FlowPort,
              label: afterNode.type === 'decision' ? 'yes' : 'next',
              style: 'solid' as FlowEdgeStyle,
            },
          ]
        : dayEdges;
      onCommitFlow(nextNodes, nextEdges, true);
      setSelectedNodeId(newNode.id);
      setSelectedEdgeId(null);
      setDetailsOpen(true);
      setShowAddMenu(false);
      setContextMenu(null);
    },
    [dateKey, dayNodes, dayEdges, pan.x, pan.y, zoom, onCommitFlow],
  );

  const prevSignalRef = useRef(addNodeSignal);
  useEffect(() => {
    if (addNodeSignal !== prevSignalRef.current) {
      prevSignalRef.current = addNodeSignal;
      handleAddNode('task');
    }
  }, [addNodeSignal, handleAddNode]);

  const deleteSelectionById = useCallback(
    (nodeId?: string | null, edgeId?: string | null) => {
      if (nodeId) {
        onCommitFlow(
          dayNodes.filter((n) => n.id !== nodeId),
          dayEdges.filter((e) => e.source !== nodeId && e.target !== nodeId),
          true,
        );
        if (selectedNodeId === nodeId) {
          setSelectedNodeId(null);
          setDetailsOpen(false);
        }
      } else if (edgeId) {
        onCommitFlow(
          dayNodes,
          dayEdges.filter((e) => e.id !== edgeId),
          true,
        );
        if (selectedEdgeId === edgeId) {
          setSelectedEdgeId(null);
          setDetailsOpen(false);
        }
      }
      setContextMenu(null);
    },
    [dayNodes, dayEdges, onCommitFlow, selectedNodeId, selectedEdgeId],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (inField) return;

      if (e.key === 'Escape') {
        setConnecting(null);
        setContextMenu(null);
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setDetailsOpen(false);
        setShowAddMenu(false);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeId || selectedEdgeId) {
          e.preventDefault();
          deleteSelectionById(selectedNodeId, selectedEdgeId);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) onRedo();
        } else {
          if (canUndo) onUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, selectedEdgeId, deleteSelectionById, canUndo, canRedo, onUndo, onRedo]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  // Left-click background ALWAYS pans the canvas smoothly
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setContextMenu(null);
    setShowAddMenu(false);
    if (e.button !== 0) return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connecting) {
      const rect = viewportRef.current?.getBoundingClientRect();
      const pt = clientToWorld(e.clientX, e.clientY);
      const snap = findSnapTarget(pt, renderedNodes, connecting.sourceId, 82);
      setConnecting((prev) =>
        prev
          ? {
              ...prev,
              cursorX: snap ? snap.x : pt.x,
              cursorY: snap ? snap.y : pt.y,
              screenX: rect ? e.clientX - rect.left : 0,
              screenY: rect ? e.clientY - rect.top : 0,
              snapTarget: snap,
            }
          : null,
      );
      return;
    }

    if (nodeDragRef.current) {
      const d = nodeDragRef.current;
      const dx = (e.clientX - d.startClientX) / zoom;
      const dy = (e.clientY - d.startClientY) / zoom;
      if (Math.hypot(dx, dy) > 4) d.moved = true;
      if (d.moved) {
        const nextX = Math.round(d.origX + dx);
        const nextY = Math.round(d.origY + dy);
        setDragPositions((prev) => {
          const next = new Map(prev);
          next.set(d.nodeId, { x: nextX, y: nextY });
          return next;
        });
      }
      return;
    }

    if (panDragRef.current) {
      const p = panDragRef.current;
      const nextX = Math.round(p.origX + (e.clientX - p.startX));
      const nextY = Math.round(p.origY + (e.clientY - p.startY));
      setViewport((prev) => ({ ...prev, panX: nextX, panY: nextY }));
    }
  };

  const completeConnection = useCallback(
    (targetNodeId: string, targetPort?: FlowPort) => {
      if (!connecting) return;
      const isDetach = Boolean(connecting.detachingEdgeId);
      if (connecting.sourceId !== targetNodeId) {
        const srcNode = nodeMap.get(connecting.sourceId);
        const tgtNode = nodeMap.get(targetNodeId);
        const best =
          srcNode && tgtNode
            ? pickBestPorts(srcNode, tgtNode)
            : { sourcePort: 'right' as FlowPort, targetPort: 'left' as FlowPort };
        const resolvedTargetPort = targetPort ?? best.targetPort;

        if (isDetach && connecting.detachingEdgeId) {
          if (targetNodeId === connecting.originalTargetId && !targetPort) {
            setConnecting(null);
            return;
          }
          // Re-wire pulled arrow to new target (avoid duplicate edge to same pair)
          const duplicate = dayEdges.some(
            (edge) =>
              edge.id !== connecting.detachingEdgeId &&
              edge.source === connecting.sourceId &&
              edge.target === targetNodeId,
          );
          if (duplicate) {
            const nextEdges = dayEdges.filter((e) => e.id !== connecting.detachingEdgeId);
            onCommitFlow(dayNodes, nextEdges, true);
            showToast('Merged duplicate link');
          } else {
            const nextEdges = dayEdges.map((edge) =>
              edge.id === connecting.detachingEdgeId
                ? { ...edge, target: targetNodeId, targetPort: resolvedTargetPort }
                : edge,
            );
            onCommitFlow(dayNodes, nextEdges, true);
            if (targetNodeId !== connecting.originalTargetId) {
              setSelectedEdgeId(connecting.detachingEdgeId);
              setSelectedNodeId(null);
              showToast(`Linked to ${tgtNode?.label ?? 'task'}`);
            }
          }
        } else {
          const exists = dayEdges.some(
            (edge) => edge.source === connecting.sourceId && edge.target === targetNodeId,
          );
          if (!exists) {
            const newEdge: FlowEdge = {
              id: createFlowEdgeId(connecting.sourceId, targetNodeId),
              dateKey,
              source: connecting.sourceId,
              target: targetNodeId,
              sourcePort: connecting.sourcePort,
              targetPort: resolvedTargetPort,
              label: srcNode?.type === 'decision' ? 'yes' : 'then',
              style: 'solid',
            };
            onCommitFlow(dayNodes, [...dayEdges, newEdge], true);
            setSelectedEdgeId(newEdge.id);
            setSelectedNodeId(null);
            setDetailsOpen(true);
            showToast(`Linked to ${tgtNode?.label ?? 'task'}`);
          }
        }
      }
      setConnecting(null);
    },
    [connecting, dayEdges, dayNodes, dateKey, nodeMap, onCommitFlow, showToast],
  );

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connecting) {
      if (connecting.snapTarget) {
        completeConnection(connecting.snapTarget.nodeId, connecting.snapTarget.port);
      } else if (connecting.detachingEdgeId) {
        // Pulled an existing link out into empty canvas -> unlink!
        const removedId = connecting.detachingEdgeId;
        onCommitFlow(
          dayNodes,
          dayEdges.filter((edge) => edge.id !== removedId),
          true,
        );
        if (selectedEdgeId === removedId) {
          setSelectedEdgeId(null);
          setDetailsOpen(false);
        }
        showToast('Link removed');
        setConnecting(null);
      } else {
        setConnecting(null);
      }
      panDragRef.current = null;
      return;
    }

    if (nodeDragRef.current) {
      const d = nodeDragRef.current;
      const movedPos = dragPositions.get(d.nodeId);
      if (d.moved && movedPos) {
        const updated = dayNodes.map((n) =>
          n.id === d.nodeId ? { ...n, x: movedPos.x, y: movedPos.y } : n,
        );
        onCommitFlow(updated, dayEdges, true);
      } else {
        // Pure left-click on node: open rich details card showing what was done & schedule! (NO zoom-out!)
        setSelectedNodeId(d.nodeId);
        setSelectedEdgeId(null);
        setDetailsOpen(true);
      }
      nodeDragRef.current = null;
      setDragPositions(new Map());
    } else if (panDragRef.current) {
      const movedDist = Math.hypot(
        e.clientX - panDragRef.current.startX,
        e.clientY - panDragRef.current.startY,
      );
      if (movedDist < 4) {
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setDetailsOpen(false);
      }
    }
    panDragRef.current = null;
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: FlowNode) => {
    e.stopPropagation();
    setContextMenu(null);
    setShowAddMenu(false);
    if (connecting && e.button === 0) {
      completeConnection(node.id);
      return;
    }
    // Left button: drag moves node, short click opens details
    if (e.button === 0) {
      nodeDragRef.current = {
        nodeId: node.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: node.x,
        origY: node.y,
        moved: false,
      };
      viewportRef.current?.setPointerCapture(e.pointerId);
    }
  };

  // Right-click explicitly selects the task node and opens quick actions context menu!
  const handleNodeContextMenu = (e: React.MouseEvent, node: FlowNode) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = viewportRef.current?.getBoundingClientRect();
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setDetailsOpen(true);
    if (rect) {
      const menuW = 216;
      const menuH = 260;
      const localX = Math.min(rect.width - menuW - 12, Math.max(12, e.clientX - rect.left));
      const localY = Math.min(rect.height - menuH - 12, Math.max(12, e.clientY - rect.top));
      setContextMenu({ x: localX, y: localY, nodeId: node.id });
    }
  };

  const handlePortPointerDown = (e: React.PointerEvent, node: FlowNode, port: FlowPort) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    const pt = getPortPoint(node, port);
    setConnecting({
      sourceId: node.id,
      sourcePort: port,
      cursorX: pt.x,
      cursorY: pt.y,
      screenX: rect ? e.clientX - rect.left : 0,
      screenY: rect ? e.clientY - rect.top : 0,
      detachingEdgeId: null,
      originalTargetId: null,
      snapTarget: null,
    });
    viewportRef.current?.setPointerCapture(e.pointerId);
  };

  // Grab an existing edge's arrowhead handle to pull it out (unlink) or snap near another task (re-link)
  const handleEdgeEndPointerDown = (
    e: React.PointerEvent,
    edge: FlowEdge,
    endPt: { x: number; y: number },
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    setContextMenu(null);
    setSelectedEdgeId(edge.id);
    setSelectedNodeId(null);
    setConnecting({
      sourceId: edge.source,
      sourcePort: edge.sourcePort,
      cursorX: endPt.x,
      cursorY: endPt.y,
      screenX: rect ? e.clientX - rect.left : 0,
      screenY: rect ? e.clientY - rect.top : 0,
      detachingEdgeId: edge.id,
      originalTargetId: edge.target,
      snapTarget: null,
    });
    viewportRef.current?.setPointerCapture(e.pointerId);
  };

  // Hover-aware native non-passive wheel listener:
  // - If hovering inside a scrollable panel, Task Details drawer, context menu, or Agent bar,
  //   scroll ONLY that hovered container and NEVER zoom the map.
  // - If hovering over the flowchart canvas or a non-scrollable task card, zoom precisely
  //   anchored at the exact mouse pointer position with atomic { panX, panY, zoom } state.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const hovered = document.elementFromPoint(e.clientX, e.clientY) ?? e.target;
      if (
        isInsideScrollableOrOverlay(e.target, el) ||
        isInsideScrollableOrOverlay(hovered, el)
      ) {
        return;
      }

      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = wheelDeltaToZoomFactor(e.deltaY, e.deltaMode);
      setViewport((prev) =>
        zoomViewportAtPoint(prev, mouseX, mouseY, prev.zoom * factor, MIN_FLOW_ZOOM, MAX_FLOW_ZOOM),
      );
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomFromCenter = useCallback((delta: number) => {
    const el = viewportRef.current;
    const rect = el?.getBoundingClientRect();
    const cx = rect ? rect.width / 2 : 0;
    const cy = rect ? rect.height / 2 : 0;
    setViewport((prev) => zoomViewportAtPoint(prev, cx, cy, prev.zoom + delta, MIN_FLOW_ZOOM, MAX_FLOW_ZOOM));
  }, []);

  const selectedNode = useMemo(
    () => (selectedNodeId ? dayNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [dayNodes, selectedNodeId],
  );
  const selectedEdge = useMemo(
    () => (selectedEdgeId ? dayEdges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [dayEdges, selectedEdgeId],
  );
  const linkedTask = selectedNode?.taskId ? taskMap.get(selectedNode.taskId) ?? null : null;

  const incomingConnections = useMemo(
    () =>
      selectedNode
        ? dayEdges
            .filter((e) => e.target === selectedNode.id)
            .map((e) => ({ edge: e, node: dayNodes.find((n) => n.id === e.source) }))
        : [],
    [selectedNode, dayEdges, dayNodes],
  );
  const outgoingConnections = useMemo(
    () =>
      selectedNode
        ? dayEdges
            .filter((e) => e.source === selectedNode.id)
            .map((e) => ({ edge: e, node: dayNodes.find((n) => n.id === e.target) }))
        : [],
    [selectedNode, dayEdges, dayNodes],
  );

  const updateSelectedNode = (patch: Partial<FlowNode>) => {
    if (!selectedNode) return;
    const nextNodes = dayNodes.map((n) => (n.id === selectedNode.id ? { ...n, ...patch } : n));
    onCommitFlow(nextNodes, dayEdges, false);
    if (selectedNode.taskId && (patch.label !== undefined || patch.color !== undefined)) {
      onUpdateTask(selectedNode.taskId, {
        ...(patch.label !== undefined ? { title: patch.label } : {}),
        ...(patch.color !== undefined ? { color: patch.color } : {}),
      });
    }
  };

  const updateSelectedEdge = (patch: Partial<FlowEdge>) => {
    if (!selectedEdge) return;
    const nextEdges = dayEdges.map((e) => (e.id === selectedEdge.id ? { ...e, ...patch } : e));
    onCommitFlow(dayNodes, nextEdges, false);
  };

  const handleDuplicateNode = (node: FlowNode) => {
    const copy: FlowNode = {
      ...node,
      id: createFlowNodeId(node.label),
      label: `${node.label} (Copy)`,
      x: node.x + 48,
      y: node.y + 48,
      taskId: undefined,
    };
    onCommitFlow([...dayNodes, copy], dayEdges, true);
    setSelectedNodeId(copy.id);
    setContextMenu(null);
  };

  const handleAgentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = agentPrompt.trim();
    if (!trimmed || sendingAgent) return;
    setAgentPrompt('');
    await onRunAgent(trimmed);
  };

  const pendingCurve = useMemo(() => {
    if (!connecting) return null;
    const srcNode = nodeMap.get(connecting.sourceId);
    if (!srcNode) return null;
    const start = getPortPoint(srcNode, connecting.sourcePort);
    const opposite: Record<FlowPort, FlowPort> = {
      left: 'right',
      right: 'left',
      top: 'bottom',
      bottom: 'top',
    };
    const endPort = connecting.snapTarget
      ? connecting.snapTarget.port
      : opposite[connecting.sourcePort];
    return buildBezierEdgePath(
      start,
      connecting.sourcePort,
      { x: connecting.cursorX, y: connecting.cursorY },
      endPort,
    );
  }, [connecting, nodeMap]);

  const edgeGeometries = useMemo(() => {
    return dayEdges
      .map((edge) => {
        const src = nodeMap.get(edge.source);
        const tgt = nodeMap.get(edge.target);
        if (!src || !tgt) return null;
        const start = getPortPoint(src, edge.sourcePort);
        const end = getPortPoint(tgt, edge.targetPort);
        const bezier = buildBezierEdgePath(start, edge.sourcePort, end, edge.targetPort);
        return { edge, src, tgt, start, end, ...bezier };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [dayEdges, nodeMap]);

  const ctxNode = contextMenu ? dayNodes.find((n) => n.id === contextMenu.nodeId) ?? null : null;
  const ctxTask = ctxNode?.taskId ? taskMap.get(ctxNode.taskId) ?? null : null;

  return (
    <div className="flex flex-col h-[calc(100dvh-108px)] sm:h-[calc(100dvh-60px)] min-h-[540px] overflow-hidden">
      {/* Crisp Humane Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FFFDF9] dark:bg-[#201E1B] border-b border-stone-300/80 dark:border-[#38332C] z-20">
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-xl border border-stone-900/20 dark:border-stone-500/60 bg-white dark:bg-[#171614] overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeDate(toDateKey(addDays(parseDateKey(dateKey), -1)))}
              aria-label="Previous day"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(todayKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-stone-900 dark:text-[#F4EFE6] hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              {dateKey === todayKey ? 'Today' : formatReadableDate(dateKey)}
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(toDateKey(addDays(parseDateKey(dateKey), 1)))}
              aria-label="Next day"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <span className="hidden md:inline text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
            {dayNodes.length} steps · {dayEdges.length} links
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-xs hover:brightness-105 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Step
            </button>
            {showAddMenu ? (
              <div className="absolute left-0 top-10 w-44 rounded-2xl border border-stone-900/20 dark:border-stone-500/60 bg-white dark:bg-[#24221F] shadow-xl p-1.5 z-40">
                {(Object.keys(NODE_TYPE_META) as FlowNodeType[]).map((type) => {
                  const MetaIcon = NODE_TYPE_META[type].icon;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleAddNode(type)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors"
                    >
                      <MetaIcon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      {NODE_TYPE_META[type].label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onAutoMapFromClock}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-stone-800 dark:text-stone-200 hover:border-teal-500 transition-colors whitespace-nowrap"
          >
            <GitBranch className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span className="hidden sm:inline">Map from Clock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAutoLayout();
              window.setTimeout(() => fitToView(dayNodesRef.current), 40);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-stone-800 dark:text-stone-200 hover:border-stone-500 transition-colors whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tidy Layout</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            className="w-8 h-8 flex items-center justify-center rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-stone-700 dark:text-stone-200 disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            className="w-8 h-8 flex items-center justify-center rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-stone-700 dark:text-stone-200 disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="hidden sm:flex items-center rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] overflow-hidden">
            <button
              type="button"
              onClick={() => zoomFromCenter(-0.12)}
              aria-label="Zoom out"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-stone-700 dark:text-stone-200 min-w-[44px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomFromCenter(0.12)}
              aria-label="Zoom in"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => fitToView(dayNodes)}
            title="Fit flow to screen"
            aria-label="Fit flow to screen"
            className="w-8 h-8 flex items-center justify-center rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Full-Bleed Canvas Viewport (Inspector floats OVER it — NEVER triggers resize/zoom-out!) */}
      <div
        ref={viewportRef}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex-1 overflow-hidden flow-canvas-grid select-none touch-none ${
          connecting ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
      >
        {/* Scaled World Layer */}
        <div
          className="absolute top-0 left-0 origin-top-left will-change-transform"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {/* Curved Connectors Layer */}
          <svg
            className="overflow-visible pointer-events-none"
            width={1}
            height={1}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="edge-grad-active" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0D9488" />
                <stop offset="100%" stopColor="#4F46E5" />
              </linearGradient>
              <marker id="arrow-warm" markerWidth="11" markerHeight="9" refX="9" refY="4.5" orient="auto">
                <path d="M0,0 L11,4.5 L0,9 Z" className="fill-stone-400 dark:fill-stone-500" />
              </marker>
              <marker id="arrow-active" markerWidth="11" markerHeight="9" refX="9" refY="4.5" orient="auto">
                <path d="M0,0 L11,4.5 L0,9 Z" fill="#0D9488" />
              </marker>
              <marker id="arrow-unlink" markerWidth="11" markerHeight="9" refX="9" refY="4.5" orient="auto">
                <path d="M0,0 L11,4.5 L0,9 Z" fill="#E11D48" />
              </marker>
            </defs>

            {edgeGeometries.map(({ edge, path, end }) => {
              const isDetachingThis = connecting?.detachingEdgeId === edge.id;
              const isHovered = hoveredEdgeId === edge.id;
              const isSelected =
                selectedEdgeId === edge.id ||
                edge.source === selectedNodeId ||
                edge.target === selectedNodeId;
              return (
                <g
                  key={edge.id}
                  className={`pointer-events-auto cursor-pointer transition-opacity ${
                    isDetachingThis ? 'opacity-20' : 'opacity-100'
                  }`}
                  onMouseEnter={() => setHoveredEdgeId(edge.id)}
                  onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
                >
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={24}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                      setDetailsOpen(true);
                    }}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={isSelected || isHovered ? 'url(#edge-grad-active)' : undefined}
                    strokeWidth={isSelected || isHovered ? 3.5 : 2.5}
                    strokeDasharray={edge.style === 'dashed' || isSelected ? '7 5' : undefined}
                    markerEnd={isSelected || isHovered ? 'url(#arrow-active)' : 'url(#arrow-warm)'}
                    className={
                      isSelected
                        ? 'flow-edge-animated'
                        : 'stroke-stone-400/90 dark:stroke-stone-500/85 hover:stroke-teal-600'
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                      setDetailsOpen(true);
                    }}
                  />
                </g>
              );
            })}

            {pendingCurve ? (
              <path
                d={pendingCurve.path}
                fill="none"
                stroke={
                  connecting?.detachingEdgeId && !connecting?.snapTarget
                    ? '#E11D48'
                    : '#0D9488'
                }
                strokeWidth={3.5}
                strokeDasharray="7 4"
                className="flow-edge-animated"
                markerEnd={
                  connecting?.detachingEdgeId && !connecting?.snapTarget
                    ? 'url(#arrow-unlink)'
                    : 'url(#arrow-active)'
                }
              />
            ) : null}
          </svg>

          {/* Readable Pill Edge Labels */}
          {edgeGeometries.map(({ edge, midX, midY }) => {
            if (!edge.label && selectedEdgeId !== edge.id) return null;
            if (connecting?.detachingEdgeId === edge.id) return null;
            const isSelected = selectedEdgeId === edge.id;
            return (
              <button
                key={`lbl-${edge.id}`}
                type="button"
                style={{ left: midX, top: midY }}
                onMouseEnter={() => setHoveredEdgeId(edge.id)}
                onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedEdgeId(edge.id);
                  setSelectedNodeId(null);
                  setDetailsOpen(true);
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shadow-sm transition-all whitespace-nowrap ${
                  isSelected
                    ? 'bg-gradient-to-r from-teal-600 to-indigo-600 text-white border-transparent scale-105'
                    : 'bg-[#FFFDF9] dark:bg-[#24221F] text-stone-700 dark:text-stone-200 border-stone-300 dark:border-stone-600 hover:border-teal-500'
                }`}
              >
                {edge.label || 'link'}
              </button>
            );
          })}

          {/* Rich Tactile Humane Nodes */}
          {renderedNodes.map((node) => {
            const dim = NODE_DIMENSIONS[node.type] ?? NODE_DIMENSIONS.task;
            const palette = ACCENT_COLORS[node.color] ?? ACCENT_COLORS.sky;
            const meta = NODE_TYPE_META[node.type] ?? NODE_TYPE_META.task;
            const Icon = meta.icon;
            const isSelected = selectedNodeId === node.id;
            const nodeTask = node.taskId ? taskMap.get(node.taskId) : undefined;
            const subtitle = nodeTask
              ? `${formatTimeRange(nodeTask.startMinutes, nodeTask.durationMinutes, clockMode)} · ${formatDuration(nodeTask.durationMinutes)}`
              : node.subtitle;

            const statusLabel = nodeTask
              ? nodeTask.completed
                ? 'Done'
                : 'Scheduled'
              : node.type === 'decision'
                ? 'Decision'
                : node.type === 'milestone'
                  ? 'Milestone'
                  : node.type === 'break'
                    ? 'Break'
                    : 'Start';

            const isSnapCandidate = connecting?.snapTarget?.nodeId === node.id;

            return (
              <div
                key={node.id}
                data-node-id={node.id}
                style={{ left: node.x, top: node.y, width: dim.width, height: dim.height }}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onContextMenu={(e) => handleNodeContextMenu(e, node)}
                onPointerUp={(e) => {
                  if (connecting) {
                    e.stopPropagation();
                    completeConnection(
                      node.id,
                      connecting.snapTarget?.nodeId === node.id ? connecting.snapTarget.port : undefined,
                    );
                  }
                }}
                className={`group absolute flex flex-col overflow-visible transition-all cursor-pointer ${
                  node.type === 'start' ? 'rounded-full' : 'rounded-2xl'
                } ${palette.softGradient} border-[1.5px] ${
                  isSnapCandidate
                    ? 'border-teal-500 ring-6 ring-teal-500/30 scale-[1.02] shadow-[0_20px_44px_-12px_rgba(13,148,136,0.45)] z-20'
                    : isSelected
                      ? 'border-stone-900 dark:border-amber-300 ring-4 ring-teal-500/20 shadow-[0_18px_36px_-12px_rgba(13,148,136,0.32)] z-10'
                      : 'border-stone-900/22 dark:border-stone-600/80 shadow-[0_8px_22px_-12px_rgba(28,25,23,0.28)] hover:shadow-[0_14px_28px_-12px_rgba(28,25,23,0.38)] hover:border-stone-900/50 dark:hover:border-stone-400'
                } ${node.type === 'decision' || node.type === 'break' ? 'border-dashed' : ''}`}
              >
                {/* Warm Gradient Top Ribbon for non-start nodes */}
                {node.type !== 'start' ? (
                  <div className={`h-1.5 w-full rounded-t-[14px] ${palette.gradient} shrink-0`} />
                ) : null}

                <div
                  className={`flex-1 min-h-0 px-3.5 py-2.5 flex flex-col justify-between ${
                    node.type === 'start' ? 'items-center justify-center text-center' : ''
                  }`}
                >
                  {/* Top Meta Row: Icon/Check + Status Badge */}
                  {node.type !== 'start' ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {nodeTask ? (
                          <button
                            type="button"
                            aria-label={nodeTask.completed ? `Reopen ${nodeTask.title}` : `Complete ${nodeTask.title}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskComplete(nodeTask.id);
                            }}
                            className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-transform hover:scale-110 ${
                              nodeTask.completed
                                ? palette.checkBg
                                : `bg-white dark:bg-[#201E1B] ${palette.checkBorder}`
                            }`}
                          >
                            {nodeTask.completed ? <Check className="w-3 h-3 text-white" /> : null}
                          </button>
                        ) : (
                          <span className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 text-white ${palette.swatch}`}>
                            <Icon className="w-3 h-3" />
                          </span>
                        )}
                        <span className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-300 truncate">
                          {subtitle}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          nodeTask?.completed
                            ? 'bg-emerald-600 text-white'
                            : node.type === 'decision'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                              : node.type === 'milestone'
                                ? 'bg-rose-500/20 text-rose-800 dark:text-rose-200'
                                : 'bg-stone-900/8 dark:bg-white/10 text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  ) : null}

                  {/* Main Title */}
                  <div className={node.type === 'start' ? 'flex items-center gap-2' : 'mt-1'}>
                    {node.type === 'start' ? (
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-white ${palette.swatch}`}>
                        <Play className="w-3 h-3 fill-white" />
                      </span>
                    ) : null}
                    <h3
                      className={`font-semibold text-sm leading-snug text-stone-900 dark:text-[#F4EFE6] truncate ${
                        nodeTask?.completed ? 'line-through opacity-65' : ''
                      }`}
                    >
                      {node.label}
                    </h3>
                  </div>

                  {/* Real Notes Preview ("What we have done / goal") */}
                  {node.type !== 'start' && nodeTask?.notes ? (
                    <p className="text-[11px] leading-snug text-stone-600 dark:text-stone-400 line-clamp-2 mt-1">
                      {nodeTask.notes}
                    </p>
                  ) : node.type === 'start' ? (
                    <p className="text-[11px] font-mono text-stone-600 dark:text-stone-300 mt-0.5">
                      {subtitle}
                    </p>
                  ) : null}
                </div>

                {/* 4 Drag-to-Connect Port Buttons */}
                {PORTS.map((port) => {
                  const posClass =
                    port === 'top'
                      ? 'left-1/2 -top-2.5 -translate-x-1/2'
                      : port === 'bottom'
                        ? 'left-1/2 -bottom-2.5 -translate-x-1/2'
                        : port === 'left'
                          ? '-left-2.5 top-1/2 -translate-y-1/2'
                          : '-right-2.5 top-1/2 -translate-y-1/2';
                  const isSnappedPort =
                    connecting?.snapTarget?.nodeId === node.id &&
                    connecting.snapTarget.port === port;
                  return (
                    <button
                      key={port}
                      type="button"
                      aria-label={`Connect from ${port} of ${node.label}`}
                      title="Drag to connect near another task"
                      onPointerDown={(e) => handlePortPointerDown(e, node, port)}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        if (connecting) completeConnection(node.id, port);
                      }}
                      className={`absolute rounded-full border-2 border-white dark:border-[#201E1B] text-white flex items-center justify-center shadow-sm transition-all z-20 ${posClass} ${
                        isSnappedPort
                          ? 'w-7 h-7 bg-emerald-500 ring-4 ring-emerald-400/40 scale-110 opacity-100'
                          : `w-5 h-5 bg-teal-600 hover:scale-125 ${
                              isSelected || connecting
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100'
                            }`
                      }`}
                    >
                      <Plus className={isSnappedPort ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
                    </button>
                  );
                })}
              </div>
            );
          })}

          {/* Unobstructed Detach/Re-link Arrowhead Handles (positioned just outside target node port at z-30) */}
          {!connecting
            ? edgeGeometries.map(({ edge, end }) => {
                const offsetX =
                  edge.targetPort === 'left' ? -18 : edge.targetPort === 'right' ? 18 : 0;
                const offsetY =
                  edge.targetPort === 'top' ? -18 : edge.targetPort === 'bottom' ? 18 : 0;
                const isActive = hoveredEdgeId === edge.id || selectedEdgeId === edge.id;
                return (
                  <button
                    key={`detach-${edge.id}`}
                    type="button"
                    data-edge-end-handle={edge.id}
                    aria-label={`Detach or move link to ${nodeMap.get(edge.target)?.label ?? 'task'}`}
                    title="Pull arrow out to unlink, or drag near another task to re-link"
                    style={{ left: end.x + offsetX, top: end.y + offsetY }}
                    onMouseEnter={() => setHoveredEdgeId(edge.id)}
                    onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
                    onPointerDown={(e) => handleEdgeEndPointerDown(e, edge, end)}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-[#FFFDF9] dark:border-[#201E1B] flex items-center justify-center shadow-md z-30 cursor-grab active:cursor-grabbing transition-all ${
                      isActive
                        ? 'bg-rose-600 scale-125 opacity-100'
                        : 'bg-teal-600/85 hover:bg-rose-600 hover:scale-125 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <X className="w-3 h-3 text-white" />
                  </button>
                );
              })
            : null}
        </div>

        {/* Unscaled Crisp Drag Feedback Chip */}
        {connecting ? (
          <div
            style={{
              left: Math.max(16, connecting.screenX + 18),
              top: Math.max(52, connecting.screenY - 34),
            }}
            className={`pointer-events-none absolute z-50 px-3 py-1 rounded-full text-xs font-bold shadow-xl whitespace-nowrap ${
              connecting.snapTarget
                ? 'bg-teal-600 text-white'
                : connecting.detachingEdgeId
                  ? 'bg-rose-600 text-white'
                  : 'bg-stone-900 text-white'
            }`}
          >
            {connecting.snapTarget
              ? `Release to link → ${nodeMap.get(connecting.snapTarget.nodeId)?.label ?? 'task'}`
              : connecting.detachingEdgeId
                ? 'Drop in open space to unlink'
                : 'Bring near a task to snap-link'}
          </div>
        ) : null}

        {/* Friendly Controls Pill */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/92 dark:bg-[#201E1B]/92 border border-stone-900/15 dark:border-stone-600 text-[11px] font-medium text-stone-700 dark:text-stone-300 shadow-xs backdrop-blur-sm">
          <MousePointerClick className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="hidden md:inline">
            Left-drag canvas to move · Pull arrow tip off to unlink · Drag near task to snap-link · Right-click for menu
          </span>
          <span className="md:hidden">Drag arrow off to unlink · Tap task for details</span>
        </div>

        {/* Subtle Unlink / Snap-Link Feedback Toast */}
        {flowToast ? (
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-3 z-40 px-3.5 py-1.5 rounded-full bg-stone-900 text-white dark:bg-amber-200 dark:text-stone-900 text-xs font-semibold shadow-lg">
            {flowToast}
          </div>
        ) : null}

        {/* Right-Click Context Menu */}
        {contextMenu && ctxNode ? (
          <div
            data-flow-overlay="true"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="absolute z-50 w-54 rounded-2xl border-[1.5px] border-stone-900/25 dark:border-stone-500 bg-[#FFFDF9] dark:bg-[#24221F] shadow-2xl p-1.5 space-y-0.5 overscroll-contain"
          >
            <div className="px-2.5 py-1.5 border-b border-stone-200 dark:border-stone-700 mb-1">
              <p className="text-xs font-semibold text-stone-900 dark:text-[#F4EFE6] truncate">
                {ctxNode.label}
              </p>
              <p className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                Selected via right-click
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDetailsOpen(true);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
              View Details &amp; Notes
            </button>
            {ctxTask ? (
              <button
                type="button"
                onClick={() => {
                  onToggleTaskComplete(ctxTask.id);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                {ctxTask.completed ? 'Mark Incomplete' : 'Mark Completed'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleAddNode('task', ctxNode)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Plus className="w-3.5 h-3.5 text-sky-600" />
              Add Next Step →
            </button>
            <button
              type="button"
              onClick={() => handleAddNode('decision', ctxNode)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Diamond className="w-3.5 h-3.5 text-amber-600" />
              Add Decision Branch
            </button>
            {ctxTask ? (
              <button
                type="button"
                onClick={() => {
                  onEditTaskModal(ctxTask);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                Edit Schedule &amp; Notes
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleDuplicateNode(ctxNode)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              Duplicate Step
            </button>
            <div className="border-t border-stone-200 dark:border-stone-700 my-1" />
            <button
              type="button"
              onClick={() => deleteSelectionById(ctxNode.id, null)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-xl text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Step
            </button>
          </div>
        ) : null}

        {/* Floating Task Detail Card (Overlaid — NEVER resizes canvas or zooms out!) */}
        {detailsOpen && (selectedNode || selectedEdge) ? (
          <aside
            data-flow-overlay="true"
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="absolute right-3 top-3 bottom-24 w-[330px] max-w-[calc(100vw-24px)] rounded-2xl border-[1.5px] border-stone-900/25 dark:border-stone-500 bg-[#FFFDF9]/98 dark:bg-[#201E1B]/98 backdrop-blur-md shadow-2xl flex flex-col overflow-hidden overscroll-contain z-30"
          >
            {/* Card Header — warm editorial surface matching Clock & Calendar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 dark:border-[#38332C] bg-[#FAF7F2] dark:bg-[#171614] text-stone-900 dark:text-[#F4EFE6]">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                <span
                  className={`w-2 h-2 rounded-full ${
                    selectedNode
                      ? (ACCENT_COLORS[selectedNode.color] ?? ACCENT_COLORS.sky).swatch
                      : 'bg-teal-600'
                  }`}
                />
                {selectedNode ? 'Task & Step Details' : 'Connection Details'}
              </span>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close details"
                className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:text-[#F4EFE6] dark:hover:bg-stone-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedNode ? (
              <div className="p-4 space-y-4 overflow-y-auto overscroll-contain thin-scroll flex-1">
                {/* Headline Summary: What we have done & When it is scheduled */}
                <div className={`rounded-xl border p-3.5 space-y-2 ${(ACCENT_COLORS[selectedNode.color] ?? ACCENT_COLORS.sky).border} ${(ACCENT_COLORS[selectedNode.color] ?? ACCENT_COLORS.sky).softGradient}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-white/85 dark:bg-[#171614]/80 text-stone-800 dark:text-stone-200">
                      {linkedTask
                        ? linkedTask.completed
                          ? 'Completed ✓'
                          : 'Scheduled'
                        : NODE_TYPE_META[selectedNode.type].label}
                    </span>
                    {linkedTask ? (
                      <span className="text-[10px] font-bold uppercase tracking-wide text-stone-600 dark:text-stone-300">
                        {linkedTask.priority} priority
                      </span>
                    ) : null}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-[#F4EFE6]">
                    {selectedNode.label}
                  </h3>
                  <p className="text-xs font-mono tabular-nums text-stone-700 dark:text-stone-300">
                    {linkedTask
                      ? `${formatReadableDate(linkedTask.dateKey)} · ${formatTimeRange(linkedTask.startMinutes, linkedTask.durationMinutes, clockMode)} (${formatDuration(linkedTask.durationMinutes)})`
                      : selectedNode.subtitle || 'Unscheduled workflow step'}
                  </p>
                  <div className="pt-1 border-t border-stone-900/10 dark:border-white/10">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      What’s done / notes
                    </p>
                    <p className="text-xs text-stone-700 dark:text-stone-200 mt-0.5 leading-relaxed">
                      {linkedTask?.notes || selectedNode.subtitle || 'No notes yet — add details using Edit below.'}
                    </p>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap gap-2">
                  {linkedTask ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleTaskComplete(linkedTask.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {linkedTask.completed ? 'Mark Open' : 'Mark Done'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditTaskModal(linkedTask)}
                        className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-stone-300 dark:border-stone-600 text-xs font-semibold text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onJumpToClock(linkedTask.id)}
                        className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-xl border border-stone-300 dark:border-stone-600 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-teal-500"
                      >
                        <Clock className="w-3.5 h-3.5 text-teal-600" />
                        Open on Day Clock
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onCreateTaskAndLink(selectedNode, {
                          title: selectedNode.label,
                          dateKey,
                          startMinutes: 10 * 60,
                          durationMinutes: selectedNode.type === 'break' ? 30 : 60,
                          color: selectedNode.color,
                          priority: selectedNode.type === 'milestone' ? 'high' : 'medium',
                          category: selectedNode.type === 'break' ? 'Break' : 'Deep Work',
                          notes: selectedNode.subtitle,
                        })
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-600 to-indigo-600"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Schedule This Step on Clock
                    </button>
                  )}
                </div>

                {/* Inline Rename / Schedule / Type */}
                <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-stone-700">
                  <div className="space-y-1">
                    <label htmlFor="insp-title" className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                      Step Title
                    </label>
                    <input
                      id="insp-title"
                      type="text"
                      maxLength={64}
                      value={selectedNode.label}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-sm text-stone-900 dark:text-[#F4EFE6]"
                    />
                  </div>

                  {linkedTask ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label htmlFor="insp-start" className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                          Start Time
                        </label>
                        <input
                          id="insp-start"
                          type="time"
                          value={minutesToTimeString(linkedTask.startMinutes)}
                          onChange={(e) =>
                            onUpdateTask(linkedTask.id, { startMinutes: timeStringToMinutes(e.target.value) })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="insp-dur" className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                          Duration (min)
                        </label>
                        <input
                          id="insp-dur"
                          type="number"
                          min={15}
                          max={720}
                          step={15}
                          value={linkedTask.durationMinutes}
                          onChange={(e) =>
                            onUpdateTask(linkedTask.id, {
                              durationMinutes: Math.min(720, Math.max(15, Number(e.target.value) || 30)),
                            })
                          }
                          className="w-full h-8 px-2 rounded-lg border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-xs font-mono"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">Color</span>
                    <div className="flex items-center gap-2">
                      {COLOR_ORDER.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={ACCENT_COLORS[c].label}
                          onClick={() => updateSelectedNode({ color: c })}
                          className={`w-6 h-6 rounded-full ${ACCENT_COLORS[c].swatch} ${
                            selectedNode.color === c ? 'ring-2 ring-offset-2 ring-stone-900 dark:ring-amber-300 dark:ring-offset-[#201E1B]' : 'opacity-75 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Connected Workflow Steps */}
                <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-700 text-xs">
                  <p className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                    Workflow Connections
                  </p>
                  {incomingConnections.length === 0 && outgoingConnections.length === 0 ? (
                    <p className="text-stone-500 dark:text-stone-400">No links yet — drag a + dot on the card to connect.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {incomingConnections.map(({ edge, node }) => (
                        <div key={edge.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800/70">
                          <span className="truncate">← From <strong>{node?.label ?? 'Step'}</strong></span>
                          {edge.label ? <span className="text-[10px] font-mono text-stone-500">{edge.label}</span> : null}
                        </div>
                      ))}
                      {outgoingConnections.map(({ edge, node }) => (
                        <div key={edge.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800/70">
                          <span className="truncate">→ To <strong>{node?.label ?? 'Step'}</strong></span>
                          {edge.label ? <span className="text-[10px] font-mono text-stone-500">{edge.label}</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => deleteSelectionById(selectedNode.id, null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Step
                </button>
              </div>
            ) : selectedEdge ? (
              <div className="p-4 space-y-4">
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  Link from <strong>{nodeMap.get(selectedEdge.source)?.label ?? 'Step'}</strong> →{' '}
                  <strong>{nodeMap.get(selectedEdge.target)?.label ?? 'Step'}</strong>
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="edge-lbl" className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                    Label
                  </label>
                  <input
                    id="edge-lbl"
                    type="text"
                    maxLength={28}
                    value={selectedEdge.label}
                    onChange={(e) => updateSelectedEdge({ label: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#171614] text-sm"
                  />
                  <div className="flex flex-wrap gap-1 pt-1">
                    {EDGE_LABEL_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => updateSelectedEdge({ label: p })}
                        className="px-2 py-0.5 text-[11px] rounded-full border border-stone-300 dark:border-stone-600 hover:border-teal-500"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['solid', 'dashed'] as FlowEdgeStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => updateSelectedEdge({ style })}
                      className={`py-1.5 text-xs font-semibold rounded-xl border capitalize ${
                        selectedEdge.style === style
                          ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-stone-300 dark:border-stone-600'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedEdge({
                      source: selectedEdge.target,
                      target: selectedEdge.source,
                      sourcePort: selectedEdge.targetPort,
                      targetPort: selectedEdge.sourcePort,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-xl border border-stone-300 dark:border-stone-600"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Flip Direction
                </button>
                <button
                  type="button"
                  onClick={() => deleteSelectionById(null, selectedEdge.id)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 rounded-xl"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Link
                </button>
              </div>
            ) : null}
          </aside>
        ) : null}

        {/* Empty Canvas Helper */}
        {dayNodes.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div
              data-flow-overlay="true"
              onWheel={(e) => e.stopPropagation()}
              className="pointer-events-auto max-w-sm text-center rounded-2xl border-2 border-stone-900/20 dark:border-stone-600 bg-[#FFFDF9] dark:bg-[#201E1B] p-6 shadow-xl space-y-3"
            >
              <GitBranch className="w-9 h-9 text-teal-600 mx-auto" />
              <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-[#F4EFE6]">
                Fresh Flowchart Canvas
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Pull tasks automatically from this day’s Clock, add your first step, or ask the Agent below to sketch a connected plan.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onAutoMapFromClock}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-700 rounded-xl"
                >
                  Map from Clock
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNode('task')}
                  className="px-3.5 py-2 text-xs font-semibold border border-stone-300 dark:border-stone-600 rounded-xl"
                >
                  Add First Step
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Bottom Floating Agent Bar */}
        <div
          className="absolute inset-x-0 bottom-3 px-3 sm:px-4 pointer-events-none flex flex-col items-center gap-2 z-20"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {agentError ? (
            <div
              role="alert"
              className="pointer-events-auto w-full max-w-2xl flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/95 border border-rose-300 dark:border-rose-700 text-xs text-rose-800 dark:text-rose-200 shadow-lg"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{agentError}</span>
              </span>
              <button type="button" onClick={onDismissAgentError} aria-label="Dismiss error" className="p-0.5">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          <div
            data-flow-overlay="true"
            onWheel={(e) => e.stopPropagation()}
            className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-[#FFFDF9]/95 dark:bg-[#201E1B]/95 border-[1.5px] border-stone-900/20 dark:border-stone-600 shadow-xl backdrop-blur-md p-2"
          >
            <form onSubmit={handleAgentSubmit} className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
                {sendingAgent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              </div>
              <input
                type="text"
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                disabled={sendingAgent}
                placeholder={`Ask ${providerShortName} to add steps, branches, or schedule your day…`}
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-stone-900 dark:text-[#F4EFE6] placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!agentPrompt.trim() || sendingAgent}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-700 disabled:opacity-40 transition-all shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Map Flow
              </button>
            </form>
            <div className="mt-1.5 pt-1.5 border-t border-stone-200/80 dark:border-stone-700/70 hidden sm:flex items-center gap-1.5">
              <span className="text-[10px] font-semibold text-stone-400 shrink-0">Try:</span>
              {FLOW_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={sendingAgent}
                  onClick={() => setAgentPrompt(chip)}
                  className="px-2.5 py-0.5 text-[11px] rounded-full bg-stone-100 dark:bg-[#171614] text-stone-700 dark:text-stone-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:text-teal-800 dark:hover:text-teal-200 whitespace-nowrap transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

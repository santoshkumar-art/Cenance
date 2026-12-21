import type {
  AccentColor,
  AppliedActionSummary,
  AssistantAction,
  ClockMode,
  ClockTask,
  DayScheduleSummary,
  FlowEdge,
  FlowEdgeStyle,
  FlowNode,
  FlowNodeType,
  FlowPort,
  FreeSlot,
  PluginConfig,
  ProviderPreset,
  TaskDraft,
  TaskPriority,
} from '../types/planner';
import { pad2 } from './dateUtils';
import {
  autoLayoutFlow,
  createFlowEdgeId,
  createFlowNodeId,
  NODE_DIMENSIONS,
  pickBestPorts,
  VALID_EDGE_STYLES,
  VALID_NODE_TYPES,
  VALID_PORTS,
} from './flowMath';

export const MAX_TASK_TITLE = 80;
export const MAX_TASK_CATEGORY = 32;
export const MAX_TASK_NOTES = 280;
export const MIN_TASK_DURATION = 15;
export const MAX_TASK_DURATION = 720;

export const VALID_TASK_COLORS: AccentColor[] = [
  'emerald',
  'teal',
  'sky',
  'indigo',
  'amber',
  'rose',
];

export const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];

export const TASK_CATEGORIES = [
  'Deep Work',
  'Meetings',
  'Planning',
  'Review',
  'Learning',
  'Break',
  'Personal',
];

export const PROVIDER_PRESETS: Record<PluginConfig['provider'], ProviderPreset> = {
  'builtin-gemini': {
    id: 'builtin-gemini',
    name: 'Built-in Gemini',
    shortName: 'Gemini (Built-in)',
    description: 'Uses the server-configured Gemini API with zero client key setup.',
    defaultModel: 'gemini-helium',
    suggestedModels: ['gemini-helium', 'gemini-flash'],
    requiresApiKey: false,
    requiresBaseUrl: false,
    keyPlaceholder: '',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (Custom Key)',
    shortName: 'Gemini (Key)',
    description: 'Connect your own Google AI Studio API key per request.',
    defaultModel: 'gemini-helium',
    suggestedModels: ['gemini-helium', 'gemini-flash'],
    requiresApiKey: true,
    requiresBaseUrl: false,
    keyPlaceholder: 'AIza...',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    description: 'Connect your OpenAI API key for GPT task scheduling & flow mapping.',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
    requiresApiKey: true,
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-...',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    description: 'Connect your Anthropic API key for Claude task & flowchart planning.',
    defaultModel: 'claude-sonnet-4-20250514',
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    requiresApiKey: true,
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-ant-...',
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: 'Custom API',
    description: 'Connect any HTTPS OpenAI-compatible endpoint (Groq, OpenRouter, etc.).',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: [],
    requiresApiKey: true,
    requiresBaseUrl: true,
    keyPlaceholder: 'Provider API key',
  },
};

export const DEFAULT_PLUGIN_CONFIG: PluginConfig = {
  provider: 'builtin-gemini',
  model: 'gemini-helium',
  baseUrl: '',
  persistKeyLocally: false,
  tools: {
    schedule: true,
    flowchart: true,
    reschedule: true,
    completeDelete: true,
    freeSlotFinder: true,
  },
};

export function clampMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 0;
  const rounded = Math.round(minutes);
  return ((rounded % 1440) + 1440) % 1440;
}

export function formatMinutes24h(minutes: number): string {
  const m = clampMinutes(minutes);
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${pad2(h)}:${pad2(min)}`;
}

export function formatMinutes12h(minutes: number): string {
  const m = clampMinutes(minutes);
  const h24 = Math.floor(m / 60);
  const min = m % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(min)} ${period}`;
}

export function formatClockTime(minutes: number, mode: ClockMode = '24h'): string {
  return mode === '12h' ? formatMinutes12h(minutes) : formatMinutes24h(minutes);
}

export function formatTimeRange(
  startMinutes: number,
  durationMinutes: number,
  mode: ClockMode = '24h',
): string {
  const end = (startMinutes + durationMinutes) % 1440;
  return `${formatClockTime(startMinutes, mode)}–${formatClockTime(end, mode)}`;
}

export function formatDuration(durationMinutes: number): string {
  const total = Math.max(0, Math.round(durationMinutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function timeStringToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return 540;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function minutesToTimeString(minutes: number): string {
  return formatMinutes24h(minutes);
}

export function minutesToClockAngle(minutes: number, mode: ClockMode = '24h'): number {
  const cycle = mode === '12h' ? 720 : 1440;
  const normalized = ((minutes % cycle) + cycle) % cycle;
  return (normalized / cycle) * 360;
}

export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function pointToClockMinutes(
  cx: number,
  cy: number,
  x: number,
  y: number,
  mode: ClockMode = '24h',
  amPmOffset: 'am' | 'pm' = 'am',
  step = 15,
): number {
  const dx = x - cx;
  const dy = y - cy;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (angle < 0) angle += 360;
  const cycle = mode === '12h' ? 720 : 1440;
  const raw = (angle / 360) * cycle;
  const snapped = Math.round(raw / step) * step;
  const base = mode === '12h' && amPmOffset === 'pm' ? 720 : 0;
  return clampMinutes(base + (snapped % cycle));
}

export function describeArcPath(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = Math.max(0.5, Math.min(359.5, endAngle - startAngle));
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle + sweep);
  const largeArcFlag = sweep > 180 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function describeRingSegmentPath(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = Math.max(1.5, Math.min(359.5, endAngle - startAngle));
  const end = startAngle + sweep;
  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, end);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, end);
  const innerStart = polarToCartesian(cx, cy, innerRadius, startAngle);
  const largeArc = sweep > 180 ? 1 : 0;
  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function getTasksForDate(tasks: ClockTask[], dateKey: string): ClockTask[] {
  return tasks
    .filter((t) => t.dateKey === dateKey)
    .slice()
    .sort((a, b) => a.startMinutes - b.startMinutes || a.title.localeCompare(b.title));
}

export function taskEndMinutes(task: Pick<ClockTask, 'startMinutes' | 'durationMinutes'>): number {
  return Math.min(1440, task.startMinutes + task.durationMinutes);
}

export function detectTaskConflicts(dayTasks: ClockTask[]): Set<string> {
  const conflicts = new Set<string>();
  const sorted = dayTasks
    .slice()
    .sort((a, b) => a.startMinutes - b.startMinutes || a.durationMinutes - b.durationMinutes);

  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i];
    const aEnd = taskEndMinutes(a);
    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j];
      if (b.startMinutes >= aEnd) break;
      conflicts.add(a.id);
      conflicts.add(b.id);
    }
  }
  return conflicts;
}

export function findFreeSlots(
  dayTasks: ClockTask[],
  windowStart = 480,
  windowEnd = 1320,
  minDurationMinutes = 30,
): FreeSlot[] {
  const startBound = Math.max(0, Math.min(1440, windowStart));
  const endBound = Math.max(startBound, Math.min(1440, windowEnd));
  const sorted = dayTasks
    .map((t) => ({
      start: Math.max(startBound, t.startMinutes),
      end: Math.min(endBound, taskEndMinutes(t)),
    }))
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start);

  const merged: { start: number; end: number }[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (!last || interval.start > last.end) {
      merged.push({ ...interval });
    } else {
      last.end = Math.max(last.end, interval.end);
    }
  }

  const free: FreeSlot[] = [];
  let cursor = startBound;
  for (const busy of merged) {
    if (busy.start - cursor >= minDurationMinutes) {
      free.push({
        startMinutes: cursor,
        endMinutes: busy.start,
        durationMinutes: busy.start - cursor,
      });
    }
    cursor = Math.max(cursor, busy.end);
  }
  if (endBound - cursor >= minDurationMinutes) {
    free.push({
      startMinutes: cursor,
      endMinutes: endBound,
      durationMinutes: endBound - cursor,
    });
  }
  return free;
}

export function computeDayScheduleSummary(
  dayTasks: ClockTask[],
  nowMinutes: number,
  isToday: boolean,
): DayScheduleSummary {
  const conflicts = detectTaskConflicts(dayTasks);
  const totalTasks = dayTasks.length;
  const completedTasks = dayTasks.filter((t) => t.completed).length;
  const plannedMinutes = dayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
  const completedMinutes = dayTasks
    .filter((t) => t.completed)
    .reduce((sum, t) => sum + t.durationMinutes, 0);
  const windowStart = isToday ? Math.min(1320, Math.max(480, Math.ceil(nowMinutes / 15) * 15)) : 480;
  const remainingSlots = findFreeSlots(dayTasks, windowStart, 1320, 15);
  const freeMinutesRemaining = remainingSlots.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    totalTasks,
    completedTasks,
    plannedMinutes,
    completedMinutes,
    freeMinutesRemaining,
    conflictTaskIds: conflicts,
    conflictCount: conflicts.size,
  };
}

export function validateTaskDraft(draft: TaskDraft): string | null {
  const title = draft.title.trim();
  if (!title) return 'Enter a task title.';
  if (title.length > MAX_TASK_TITLE) return `Title must be ${MAX_TASK_TITLE} characters or fewer.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateKey)) return 'Choose a valid date.';
  if (!Number.isFinite(draft.startMinutes) || draft.startMinutes < 0 || draft.startMinutes > 1439) {
    return 'Start time must be between 00:00 and 23:59.';
  }
  if (
    !Number.isFinite(draft.durationMinutes) ||
    draft.durationMinutes < MIN_TASK_DURATION ||
    draft.durationMinutes > MAX_TASK_DURATION
  ) {
    return `Duration must be between ${MIN_TASK_DURATION} and ${MAX_TASK_DURATION} minutes.`;
  }
  if (draft.notes.length > MAX_TASK_NOTES) {
    return `Notes must be ${MAX_TASK_NOTES} characters or fewer.`;
  }
  return null;
}

export function createTaskId(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 7);
  return `t-${base || 'task'}-${rand}`;
}

export function sanitizeAssistantAction(
  raw: unknown,
  defaultDateKey: string,
): AssistantAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;

  const safeIdStr = (v: unknown) =>
    typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v.trim()) ? v.trim() : undefined;

  if (type === 'create_task') {
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, MAX_TASK_TITLE) : '';
    const startRaw = Number(obj.startMinutes);
    const durationRaw = Number(obj.durationMinutes);
    if (!title || !Number.isFinite(startRaw) || !Number.isFinite(durationRaw)) return null;
    const dateKey =
      typeof obj.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateKey)
        ? obj.dateKey
        : defaultDateKey;
    return {
      type: 'create_task',
      tempKey: safeIdStr(obj.tempKey),
      title,
      dateKey,
      startMinutes: clampMinutes(Math.round(startRaw)),
      durationMinutes: Math.min(
        MAX_TASK_DURATION,
        Math.max(MIN_TASK_DURATION, Math.round(durationRaw)),
      ),
      color:
        typeof obj.color === 'string' && VALID_TASK_COLORS.includes(obj.color as AccentColor)
          ? (obj.color as AccentColor)
          : 'sky',
      priority:
        typeof obj.priority === 'string' && VALID_PRIORITIES.includes(obj.priority as TaskPriority)
          ? (obj.priority as TaskPriority)
          : 'medium',
      category:
        typeof obj.category === 'string' && obj.category.trim()
          ? obj.category.trim().slice(0, MAX_TASK_CATEGORY)
          : 'Deep Work',
      notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, MAX_TASK_NOTES) : '',
      addToFlow: obj.addToFlow !== false,
      flowNodeType:
        typeof obj.flowNodeType === 'string' &&
        VALID_NODE_TYPES.includes(obj.flowNodeType as FlowNodeType)
          ? (obj.flowNodeType as FlowNodeType)
          : 'task',
    };
  }

  if (type === 'update_task') {
    const taskId = safeIdStr(obj.taskId);
    if (!taskId) return null;
    const patch: Extract<AssistantAction, { type: 'update_task' }> = {
      type: 'update_task',
      taskId,
    };
    if (typeof obj.title === 'string' && obj.title.trim()) {
      patch.title = obj.title.trim().slice(0, MAX_TASK_TITLE);
    }
    if (typeof obj.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateKey)) {
      patch.dateKey = obj.dateKey;
    }
    if (obj.startMinutes !== undefined && Number.isFinite(Number(obj.startMinutes))) {
      patch.startMinutes = clampMinutes(Math.round(Number(obj.startMinutes)));
    }
    if (obj.durationMinutes !== undefined && Number.isFinite(Number(obj.durationMinutes))) {
      patch.durationMinutes = Math.min(
        MAX_TASK_DURATION,
        Math.max(MIN_TASK_DURATION, Math.round(Number(obj.durationMinutes))),
      );
    }
    if (typeof obj.color === 'string' && VALID_TASK_COLORS.includes(obj.color as AccentColor)) {
      patch.color = obj.color as AccentColor;
    }
    if (typeof obj.priority === 'string' && VALID_PRIORITIES.includes(obj.priority as TaskPriority)) {
      patch.priority = obj.priority as TaskPriority;
    }
    if (typeof obj.category === 'string' && obj.category.trim()) {
      patch.category = obj.category.trim().slice(0, MAX_TASK_CATEGORY);
    }
    if (typeof obj.notes === 'string') {
      patch.notes = obj.notes.trim().slice(0, MAX_TASK_NOTES);
    }
    return patch;
  }

  if (type === 'complete_task') {
    const taskId = safeIdStr(obj.taskId);
    if (!taskId) return null;
    return { type: 'complete_task', taskId, completed: obj.completed !== false };
  }

  if (type === 'delete_task') {
    const taskId = safeIdStr(obj.taskId);
    if (!taskId) return null;
    return { type: 'delete_task', taskId };
  }

  if (type === 'create_flow_node') {
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 64) : '';
    if (!label) return null;
    const nodeType =
      typeof obj.nodeType === 'string' && VALID_NODE_TYPES.includes(obj.nodeType as FlowNodeType)
        ? (obj.nodeType as FlowNodeType)
        : 'task';
    return {
      type: 'create_flow_node',
      tempKey: safeIdStr(obj.tempKey),
      nodeType,
      label,
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 64) : '',
      color:
        typeof obj.color === 'string' && VALID_TASK_COLORS.includes(obj.color as AccentColor)
          ? (obj.color as AccentColor)
          : nodeType === 'decision'
            ? 'amber'
            : nodeType === 'milestone'
              ? 'rose'
              : 'emerald',
      taskId: safeIdStr(obj.taskId),
      x: typeof obj.x === 'number' && Number.isFinite(obj.x) ? Math.max(-2000, Math.min(4000, obj.x)) : undefined,
      y: typeof obj.y === 'number' && Number.isFinite(obj.y) ? Math.max(-2000, Math.min(4000, obj.y)) : undefined,
    };
  }

  if (type === 'connect_nodes') {
    const source = safeIdStr(obj.source);
    const target = safeIdStr(obj.target);
    if (!source || !target || source === target) return null;
    return {
      type: 'connect_nodes',
      source,
      target,
      label: typeof obj.label === 'string' ? obj.label.trim().slice(0, 28) : '',
      style:
        typeof obj.style === 'string' && VALID_EDGE_STYLES.includes(obj.style as FlowEdgeStyle)
          ? (obj.style as FlowEdgeStyle)
          : 'solid',
      sourcePort:
        typeof obj.sourcePort === 'string' && VALID_PORTS.includes(obj.sourcePort as FlowPort)
          ? (obj.sourcePort as FlowPort)
          : undefined,
      targetPort:
        typeof obj.targetPort === 'string' && VALID_PORTS.includes(obj.targetPort as FlowPort)
          ? (obj.targetPort as FlowPort)
          : undefined,
    };
  }

  if (type === 'delete_flow_node') {
    const nodeId = safeIdStr(obj.nodeId);
    if (!nodeId) return null;
    return { type: 'delete_flow_node', nodeId };
  }

  if (type === 'delete_flow_edge') {
    const edgeId = safeIdStr(obj.edgeId);
    if (!edgeId) return null;
    return { type: 'delete_flow_edge', edgeId };
  }

  if (type === 'auto_layout') {
    return { type: 'auto_layout' };
  }

  if (type === 'suggest_slots' && Array.isArray(obj.slots)) {
    const slots: FreeSlot[] = [];
    for (const s of obj.slots.slice(0, 6)) {
      if (!s || typeof s !== 'object') continue;
      const slotObj = s as Record<string, unknown>;
      const startMinutes = Number(slotObj.startMinutes);
      const endMinutes = Number(slotObj.endMinutes);
      if (Number.isFinite(startMinutes) && Number.isFinite(endMinutes) && endMinutes > startMinutes) {
        const clampedStart = clampMinutes(startMinutes);
        const clampedEnd = Math.min(1440, Math.round(endMinutes));
        if (clampedEnd > clampedStart) {
          slots.push({
            startMinutes: clampedStart,
            endMinutes: clampedEnd,
            durationMinutes: clampedEnd - clampedStart,
          });
        }
      }
    }
    return { type: 'suggest_slots', slots };
  }

  return null;
}

export function applyAssistantActions(
  currentTasks: ClockTask[],
  currentNodes: FlowNode[],
  currentEdges: FlowEdge[],
  rawActions: AssistantAction[],
  defaultDateKey: string,
  tools: PluginConfig['tools'],
  clockMode: ClockMode = '24h',
): {
  nextTasks: ClockTask[];
  nextNodes: FlowNode[];
  nextEdges: FlowEdge[];
  summaries: AppliedActionSummary[];
  mutatedTaskIds: string[];
  deletedTaskIds: string[];
  mutatedFlow: boolean;
} {
  let nextTasks = currentTasks.slice();
  let nextNodes = currentNodes.slice();
  let nextEdges = currentEdges.slice();
  const summaries: AppliedActionSummary[] = [];
  const mutatedTaskIds: string[] = [];
  const deletedTaskIds: string[] = [];
  let mutatedFlow = false;
  let shouldAutoLayout = false;

  // Map tempKey or taskId -> created flow node id so connect_nodes can link them in one turn
  const refToNodeId = new Map<string, string>();
  const refToTaskId = new Map<string, string>();
  for (const n of nextNodes) {
    refToNodeId.set(n.id, n.id);
    if (n.taskId) refToNodeId.set(n.taskId, n.id);
  }

  for (let i = 0; i < rawActions.length; i += 1) {
    const action = rawActions[i];
    const summaryId = `act-${Date.now()}-${i}`;

    if (action.type === 'create_task') {
      if (!tools.schedule) {
        summaries.push({
          id: summaryId,
          type: action.type,
          label: `Skipped "${action.title}"`,
          detail: 'Schedule Tasks plugin is disabled',
          status: 'skipped',
        });
        continue;
      }
      const dateKey = action.dateKey ?? defaultDateKey;
      const created: ClockTask = {
        id: createTaskId(action.title),
        title: action.title,
        dateKey,
        startMinutes: action.startMinutes,
        durationMinutes: action.durationMinutes,
        color: action.color ?? 'sky',
        priority: action.priority ?? 'medium',
        category: action.category ?? 'Deep Work',
        completed: false,
        notes: action.notes ?? '',
      };
      nextTasks.push(created);
      mutatedTaskIds.push(created.id);
      if (action.tempKey) refToTaskId.set(action.tempKey, created.id);

      if (tools.flowchart && action.addToFlow !== false) {
        const nodeId = createFlowNodeId(created.title);
        const nodeType: FlowNodeType = action.flowNodeType ?? (created.category.toLowerCase().includes('break') ? 'break' : 'task');
        const node: FlowNode = {
          id: nodeId,
          dateKey,
          type: nodeType,
          label: created.title,
          subtitle: `${formatTimeRange(created.startMinutes, created.durationMinutes, clockMode)} · ${formatDuration(created.durationMinutes)}`,
          x: 80 + nextNodes.length * 40,
          y: 160,
          color: created.color,
          taskId: created.id,
        };
        nextNodes.push(node);
        refToNodeId.set(nodeId, nodeId);
        refToNodeId.set(created.id, nodeId);
        if (action.tempKey) refToNodeId.set(action.tempKey, nodeId);
        mutatedFlow = true;
        shouldAutoLayout = true;
      }

      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Scheduled "${created.title}"`,
        detail: `${formatTimeRange(created.startMinutes, created.durationMinutes, clockMode)} · ${formatDuration(created.durationMinutes)}`,
        status: 'applied',
      });
    } else if (action.type === 'update_task') {
      if (!tools.reschedule) {
        summaries.push({
          id: summaryId,
          type: action.type,
          label: 'Skipped reschedule',
          detail: 'Reschedule plugin is disabled',
          status: 'skipped',
        });
        continue;
      }
      const idx = nextTasks.findIndex((t) => t.id === action.taskId);
      if (idx === -1) continue;
      const updated: ClockTask = {
        ...nextTasks[idx],
        ...(action.title !== undefined ? { title: action.title } : {}),
        ...(action.dateKey !== undefined ? { dateKey: action.dateKey } : {}),
        ...(action.startMinutes !== undefined ? { startMinutes: action.startMinutes } : {}),
        ...(action.durationMinutes !== undefined ? { durationMinutes: action.durationMinutes } : {}),
        ...(action.color !== undefined ? { color: action.color } : {}),
        ...(action.priority !== undefined ? { priority: action.priority } : {}),
        ...(action.category !== undefined ? { category: action.category } : {}),
        ...(action.notes !== undefined ? { notes: action.notes } : {}),
      };
      nextTasks = nextTasks.slice();
      nextTasks[idx] = updated;
      mutatedTaskIds.push(updated.id);

      // Keep linked flowchart node subtitle/label synced
      nextNodes = nextNodes.map((n) =>
        n.taskId === updated.id
          ? {
              ...n,
              label: updated.title,
              color: updated.color,
              subtitle: `${formatTimeRange(updated.startMinutes, updated.durationMinutes, clockMode)} · ${formatDuration(updated.durationMinutes)}`,
            }
          : n,
      );
      mutatedFlow = true;

      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Updated "${updated.title}"`,
        detail: `${formatTimeRange(updated.startMinutes, updated.durationMinutes, clockMode)} · ${formatDuration(updated.durationMinutes)}`,
        status: 'applied',
      });
    } else if (action.type === 'complete_task') {
      if (!tools.completeDelete) continue;
      const idx = nextTasks.findIndex((t) => t.id === action.taskId);
      if (idx === -1) continue;
      const updated: ClockTask = { ...nextTasks[idx], completed: action.completed };
      nextTasks = nextTasks.slice();
      nextTasks[idx] = updated;
      mutatedTaskIds.push(updated.id);
      summaries.push({
        id: summaryId,
        type: action.type,
        label: action.completed ? `Completed "${updated.title}"` : `Reopened "${updated.title}"`,
        detail: formatTimeRange(updated.startMinutes, updated.durationMinutes, clockMode),
        status: 'applied',
      });
    } else if (action.type === 'delete_task') {
      if (!tools.completeDelete) continue;
      const existing = nextTasks.find((t) => t.id === action.taskId);
      if (!existing) continue;
      nextTasks = nextTasks.filter((t) => t.id !== action.taskId);
      deletedTaskIds.push(existing.id);
      const removedNodeIds = new Set(nextNodes.filter((n) => n.taskId === existing.id).map((n) => n.id));
      if (removedNodeIds.size > 0) {
        nextNodes = nextNodes.filter((n) => !removedNodeIds.has(n.id));
        nextEdges = nextEdges.filter((e) => !removedNodeIds.has(e.source) && !removedNodeIds.has(e.target));
        mutatedFlow = true;
      }
      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Removed "${existing.title}"`,
        detail: formatTimeRange(existing.startMinutes, existing.durationMinutes, clockMode),
        status: 'applied',
      });
    } else if (action.type === 'create_flow_node') {
      if (!tools.flowchart) {
        summaries.push({
          id: summaryId,
          type: action.type,
          label: `Skipped node "${action.label}"`,
          detail: 'Flowchart Builder plugin is disabled',
          status: 'skipped',
        });
        continue;
      }
      const linkedTaskId = action.taskId ? refToTaskId.get(action.taskId) ?? action.taskId : undefined;
      const dim = NODE_DIMENSIONS[action.nodeType] ?? NODE_DIMENSIONS.task;
      const node: FlowNode = {
        id: createFlowNodeId(action.label),
        dateKey: defaultDateKey,
        type: action.nodeType,
        label: action.label,
        subtitle: action.subtitle ?? '',
        x: action.x ?? 80 + nextNodes.length * (dim.width * 0.4),
        y: action.y ?? 160,
        color: action.color ?? 'emerald',
        ...(linkedTaskId ? { taskId: linkedTaskId } : {}),
      };
      nextNodes.push(node);
      refToNodeId.set(node.id, node.id);
      if (action.tempKey) refToNodeId.set(action.tempKey, node.id);
      if (linkedTaskId) refToNodeId.set(linkedTaskId, node.id);
      mutatedFlow = true;
      if (action.x === undefined || action.y === undefined) shouldAutoLayout = true;
      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Added flow node "${node.label}"`,
        detail: `${node.type} node`,
        status: 'applied',
      });
    } else if (action.type === 'connect_nodes') {
      if (!tools.flowchart) continue;
      const sourceId = refToNodeId.get(action.source);
      const targetId = refToNodeId.get(action.target);
      if (!sourceId || !targetId || sourceId === targetId) continue;
      const duplicate = nextEdges.some(
        (e) => e.dateKey === defaultDateKey && e.source === sourceId && e.target === targetId,
      );
      if (duplicate) continue;
      const sourceNode = nextNodes.find((n) => n.id === sourceId);
      const targetNode = nextNodes.find((n) => n.id === targetId);
      const ports =
        sourceNode && targetNode
          ? pickBestPorts(sourceNode, targetNode)
          : { sourcePort: 'right' as FlowPort, targetPort: 'left' as FlowPort };
      const edge: FlowEdge = {
        id: createFlowEdgeId(sourceId, targetId),
        dateKey: defaultDateKey,
        source: sourceId,
        target: targetId,
        sourcePort: action.sourcePort ?? ports.sourcePort,
        targetPort: action.targetPort ?? ports.targetPort,
        label: action.label ?? '',
        style: action.style ?? 'solid',
      };
      nextEdges.push(edge);
      mutatedFlow = true;
      shouldAutoLayout = true;
      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Connected "${sourceNode?.label ?? 'Step'}" → "${targetNode?.label ?? 'Step'}"`,
        detail: edge.label ? `Label: ${edge.label}` : 'Flow link added',
        status: 'applied',
      });
    } else if (action.type === 'delete_flow_node') {
      if (!tools.flowchart) continue;
      const removed = nextNodes.find((n) => n.id === action.nodeId);
      if (!removed) continue;
      nextNodes = nextNodes.filter((n) => n.id !== action.nodeId);
      nextEdges = nextEdges.filter((e) => e.source !== action.nodeId && e.target !== action.nodeId);
      mutatedFlow = true;
      summaries.push({
        id: summaryId,
        type: action.type,
        label: `Removed flow node "${removed.label}"`,
        detail: 'Disconnected linked edges',
        status: 'applied',
      });
    } else if (action.type === 'delete_flow_edge') {
      if (!tools.flowchart) continue;
      nextEdges = nextEdges.filter((e) => e.id !== action.edgeId);
      mutatedFlow = true;
      summaries.push({
        id: summaryId,
        type: action.type,
        label: 'Removed connection',
        detail: 'Flow edge deleted',
        status: 'applied',
      });
    } else if (action.type === 'auto_layout') {
      if (!tools.flowchart) continue;
      shouldAutoLayout = true;
      mutatedFlow = true;
    } else if (action.type === 'suggest_slots') {
      const detail = action.slots
        .map((s) => formatTimeRange(s.startMinutes, s.durationMinutes, clockMode))
        .join(', ');
      summaries.push({
        id: summaryId,
        type: action.type,
        label: 'Open clock slots',
        detail: detail || 'No open windows found',
        status: 'applied',
      });
    }
  }

  if (shouldAutoLayout) {
    const dayNodes = nextNodes.filter((n) => n.dateKey === defaultDateKey);
    const dayEdges = nextEdges.filter((e) => e.dateKey === defaultDateKey);
    const otherNodes = nextNodes.filter((n) => n.dateKey !== defaultDateKey);
    const laidOut = autoLayoutFlow(dayNodes, dayEdges);
    nextNodes = [...otherNodes, ...laidOut];

    // Refresh edge ports neatly after layout
    const nodeMap = new Map(laidOut.map((n) => [n.id, n]));
    nextEdges = nextEdges.map((e) => {
      if (e.dateKey !== defaultDateKey) return e;
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      if (!src || !tgt) return e;
      const best = pickBestPorts(src, tgt);
      return { ...e, sourcePort: e.sourcePort || best.sourcePort, targetPort: e.targetPort || best.targetPort };
    });
  }

  return {
    nextTasks,
    nextNodes,
    nextEdges,
    summaries,
    mutatedTaskIds,
    deletedTaskIds,
    mutatedFlow,
  };
}

export function buildInitialSampleTasks(todayKey: string): ClockTask[] {
  return [
    {
      id: 't-morning-focus',
      title: 'Deep Work Sprint',
      dateKey: todayKey,
      startMinutes: 9 * 60,
      durationMinutes: 90,
      color: 'indigo',
      priority: 'high',
      category: 'Deep Work',
      completed: true,
      notes: 'Draft architecture outline and ship the priority module before standup.',
    },
    {
      id: 't-team-standup',
      title: 'Product Standup',
      dateKey: todayKey,
      startMinutes: 11 * 60,
      durationMinutes: 45,
      color: 'sky',
      priority: 'medium',
      category: 'Meetings',
      completed: true,
      notes: 'Share sprint progress and align on afternoon QA handoff.',
    },
    {
      id: 't-lunch-reset',
      title: 'Lunch & Walk',
      dateKey: todayKey,
      startMinutes: 12 * 60 + 30,
      durationMinutes: 60,
      color: 'emerald',
      priority: 'low',
      category: 'Break',
      completed: false,
      notes: 'Recharge away from the screen before the afternoon build block.',
    },
    {
      id: 't-design-polish',
      title: 'Dashboard Prototyping',
      dateKey: todayKey,
      startMinutes: 14 * 60 + 30,
      durationMinutes: 90,
      color: 'teal',
      priority: 'high',
      category: 'Deep Work',
      completed: false,
      notes: 'Polish interactive nodes, connectors, and mobile states.',
    },
    {
      id: 't-reading-block',
      title: 'Technical Reading',
      dateKey: todayKey,
      startMinutes: 17 * 60 + 30,
      durationMinutes: 45,
      color: 'amber',
      priority: 'medium',
      category: 'Learning',
      completed: false,
      notes: 'Review layout algorithms and jot down improvement ideas.',
    },
    {
      id: 't-evening-review',
      title: 'Plan Tomorrow',
      dateKey: todayKey,
      startMinutes: 20 * 60,
      durationMinutes: 30,
      color: 'rose',
      priority: 'low',
      category: 'Planning',
      completed: false,
      notes: 'Wrap up notes and map tomorrow’s top 3 blocks.',
    },
    // Spread across December 2026 so the current month calendar shows toughness gradients immediately
    {
      id: 't-dec-22-a',
      title: 'Sprint Retro',
      dateKey: '2026-12-22',
      startMinutes: 10 * 60,
      durationMinutes: 60,
      color: 'sky',
      priority: 'medium',
      category: 'Meetings',
      completed: false,
      notes: 'Review completed tasks and note blockers to remove.',
    },
    {
      id: 't-dec-22-b',
      title: 'Write API Docs',
      dateKey: '2026-12-22',
      startMinutes: 14 * 60,
      durationMinutes: 120,
      color: 'indigo',
      priority: 'medium',
      category: 'Deep Work',
      completed: false,
      notes: 'Document request schemas and Linux run steps.',
    },
    {
      id: 't-dec-23-a',
      title: 'Release Dry Run',
      dateKey: '2026-12-23',
      startMinutes: 9 * 60,
      durationMinutes: 90,
      color: 'rose',
      priority: 'high',
      category: 'Review',
      completed: false,
      notes: 'Verify production bundle and database rules.',
    },
    {
      id: 't-dec-23-b',
      title: 'UI Accessibility Check',
      dateKey: '2026-12-23',
      startMinutes: 11 * 60,
      durationMinutes: 60,
      color: 'teal',
      priority: 'high',
      category: 'Review',
      completed: false,
      notes: 'Test contrast, keyboard tabs, and light/dark readability.',
    },
    {
      id: 't-dec-23-c',
      title: 'Lunch Reset',
      dateKey: '2026-12-23',
      startMinutes: 12 * 60 + 30,
      durationMinutes: 45,
      color: 'emerald',
      priority: 'low',
      category: 'Break',
      completed: false,
      notes: 'Unplug for lunch and a quick walk.',
    },
    {
      id: 't-dec-23-d',
      title: 'Stakeholder Demo',
      dateKey: '2026-12-23',
      startMinutes: 15 * 60,
      durationMinutes: 60,
      color: 'amber',
      priority: 'high',
      category: 'Meetings',
      completed: false,
      notes: 'Walk through Calendar, Clock, and Flowchart upgrades.',
    },
    {
      id: 't-dec-23-e',
      title: 'Bug Triage & Patch',
      dateKey: '2026-12-23',
      startMinutes: 16 * 60 + 30,
      durationMinutes: 90,
      color: 'rose',
      priority: 'high',
      category: 'Deep Work',
      completed: false,
      notes: 'Fix any issues flagged during demo.',
    },
    {
      id: 't-dec-23-f',
      title: 'Send Release Notes',
      dateKey: '2026-12-23',
      startMinutes: 18 * 60 + 30,
      durationMinutes: 45,
      color: 'indigo',
      priority: 'medium',
      category: 'Planning',
      completed: false,
      notes: 'Share changelog summary with the team.',
    },
    {
      id: 't-dec-24-a',
      title: 'Light Inbox Zero',
      dateKey: '2026-12-24',
      startMinutes: 10 * 60,
      durationMinutes: 45,
      color: 'emerald',
      priority: 'low',
      category: 'Planning',
      completed: false,
      notes: 'Clear urgent messages before holiday break.',
    },
    // January 2027 showcase — including a PACKED (red #2) day on Jan 2!
    {
      id: 't-jan-01-a',
      title: 'New Year Goal Map',
      dateKey: '2027-01-01',
      startMinutes: 10 * 60 + 30,
      durationMinutes: 60,
      color: 'emerald',
      priority: 'low',
      category: 'Planning',
      completed: false,
      notes: 'Draft calm Q1 themes and weekly focus blocks.',
    },
    {
      id: 't-jan-02-1',
      title: 'Architecture Kickoff',
      dateKey: '2027-01-02',
      startMinutes: 8 * 60 + 30,
      durationMinutes: 90,
      color: 'rose',
      priority: 'high',
      category: 'Deep Work',
      completed: false,
      notes: 'Finalize Q1 milestone specs and system boundaries.',
    },
    {
      id: 't-jan-02-2',
      title: 'Database Migration Check',
      dateKey: '2027-01-02',
      startMinutes: 10 * 60 + 15,
      durationMinutes: 75,
      color: 'indigo',
      priority: 'high',
      category: 'Review',
      completed: false,
      notes: 'Dry-run backup restore on staging Linux server.',
    },
    {
      id: 't-jan-02-3',
      title: 'Client Sync Call',
      dateKey: '2027-01-02',
      startMinutes: 12 * 60,
      durationMinutes: 60,
      color: 'sky',
      priority: 'high',
      category: 'Meetings',
      completed: false,
      notes: 'Confirm delivery schedule and feature sign-off.',
    },
    {
      id: 't-jan-02-4',
      title: 'Frontend Perf Pass',
      dateKey: '2027-01-02',
      startMinutes: 14 * 60,
      durationMinutes: 90,
      color: 'teal',
      priority: 'medium',
      category: 'Deep Work',
      completed: false,
      notes: 'Trim bundle size and smooth flowchart panning.',
    },
    {
      id: 't-jan-02-5',
      title: 'QA Regression Suite',
      dateKey: '2027-01-02',
      startMinutes: 16 * 60,
      durationMinutes: 60,
      color: 'amber',
      priority: 'high',
      category: 'Review',
      completed: false,
      notes: 'Test calendar edge dates, agent actions, and dark mode.',
    },
    {
      id: 't-jan-02-6',
      title: 'Launch Readiness Sign-Off',
      dateKey: '2027-01-02',
      startMinutes: 17 * 60 + 30,
      durationMinutes: 60,
      color: 'rose',
      priority: 'high',
      category: 'Planning',
      completed: false,
      notes: 'Final go/no-go decision checklist.',
    },
    {
      id: 't-jan-04-1',
      title: 'Monday Planning',
      dateKey: '2027-01-04',
      startMinutes: 9 * 60,
      durationMinutes: 60,
      color: 'sky',
      priority: 'medium',
      category: 'Planning',
      completed: false,
      notes: 'Assign tasks across the week.',
    },
    {
      id: 't-jan-04-2',
      title: 'Build Core Module',
      dateKey: '2027-01-04',
      startMinutes: 10 * 60 + 30,
      durationMinutes: 120,
      color: 'indigo',
      priority: 'high',
      category: 'Deep Work',
      completed: false,
      notes: 'Implement workflow hooks and tests.',
    },
    {
      id: 't-jan-04-3',
      title: 'Code Review',
      dateKey: '2027-01-04',
      startMinutes: 15 * 60,
      durationMinutes: 60,
      color: 'teal',
      priority: 'medium',
      category: 'Review',
      completed: false,
      notes: 'Check open pull requests.',
    },
    {
      id: 't-jan-06-1',
      title: 'Design Workshop',
      dateKey: '2027-01-06',
      startMinutes: 9 * 60 + 30,
      durationMinutes: 90,
      color: 'amber',
      priority: 'medium',
      category: 'Meetings',
      completed: false,
      notes: 'Explore new visual direction.',
    },
    {
      id: 't-jan-06-2',
      title: 'Prototype Iteration',
      dateKey: '2027-01-06',
      startMinutes: 12 * 60,
      durationMinutes: 120,
      color: 'sky',
      priority: 'high',
      category: 'Deep Work',
      completed: false,
      notes: 'Polish interactions based on feedback.',
    },
    {
      id: 't-jan-06-3',
      title: 'User Testing Notes',
      dateKey: '2027-01-06',
      startMinutes: 15 * 60,
      durationMinutes: 60,
      color: 'emerald',
      priority: 'medium',
      category: 'Review',
      completed: false,
      notes: 'Synthesize takeaways into action items.',
    },
    {
      id: 't-jan-06-4',
      title: 'Team Check-in',
      dateKey: '2027-01-06',
      startMinutes: 16 * 60 + 30,
      durationMinutes: 45,
      color: 'indigo',
      priority: 'low',
      category: 'Meetings',
      completed: false,
      notes: 'Align on Thursday priorities.',
    },
  ];
}

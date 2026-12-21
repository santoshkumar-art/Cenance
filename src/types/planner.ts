export type AccentColor = 'emerald' | 'teal' | 'sky' | 'indigo' | 'amber' | 'rose';
export type ThemePreference = 'light' | 'dark';
export type AppPage = 'calendar' | 'clock' | 'flowchart' | 'tasks' | 'agent' | 'plugins';

export type TaskPriority = 'low' | 'medium' | 'high';
export type ClockMode = '24h' | '12h';
export type AmPm = 'am' | 'pm';

export interface ClockTask {
  id: string;
  title: string;
  /** Local YYYY-MM-DD date string. */
  dateKey: string;
  /** Minutes since local midnight (0..1439). */
  startMinutes: number;
  /** Duration in minutes (15..720). */
  durationMinutes: number;
  color: AccentColor;
  priority: TaskPriority;
  category: string;
  completed: boolean;
  notes: string;
}

export interface TaskDraft {
  title: string;
  dateKey: string;
  startMinutes: number;
  durationMinutes: number;
  color: AccentColor;
  priority: TaskPriority;
  category: string;
  notes: string;
}

export type FlowNodeType = 'start' | 'task' | 'decision' | 'milestone' | 'break';
export type FlowPort = 'top' | 'right' | 'bottom' | 'left';
export type FlowEdgeStyle = 'solid' | 'dashed';

export interface FlowNode {
  id: string;
  dateKey: string;
  type: FlowNodeType;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  color: AccentColor;
  /** Optional link to a scheduled ClockTask on the same day. */
  taskId?: string;
}

export interface FlowEdge {
  id: string;
  dateKey: string;
  source: string;
  target: string;
  sourcePort: FlowPort;
  targetPort: FlowPort;
  label: string;
  style: FlowEdgeStyle;
}

export interface DayFlow {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export type AiProviderId =
  | 'builtin-gemini'
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'custom';

export interface EnabledToolPlugins {
  schedule: boolean;
  flowchart: boolean;
  reschedule: boolean;
  completeDelete: boolean;
  freeSlotFinder: boolean;
}

export interface PluginConfig {
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  persistKeyLocally: boolean;
  tools: EnabledToolPlugins;
}

export interface FreeSlot {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}

export type AssistantAction =
  | {
      type: 'create_task';
      tempKey?: string;
      title: string;
      dateKey?: string;
      startMinutes: number;
      durationMinutes: number;
      color?: AccentColor;
      priority?: TaskPriority;
      category?: string;
      notes?: string;
      addToFlow?: boolean;
      flowNodeType?: FlowNodeType;
    }
  | {
      type: 'update_task';
      taskId: string;
      title?: string;
      dateKey?: string;
      startMinutes?: number;
      durationMinutes?: number;
      color?: AccentColor;
      priority?: TaskPriority;
      category?: string;
      notes?: string;
    }
  | {
      type: 'complete_task';
      taskId: string;
      completed: boolean;
    }
  | {
      type: 'delete_task';
      taskId: string;
    }
  | {
      type: 'create_flow_node';
      tempKey?: string;
      nodeType: FlowNodeType;
      label: string;
      subtitle?: string;
      color?: AccentColor;
      taskId?: string;
      x?: number;
      y?: number;
    }
  | {
      type: 'connect_nodes';
      source: string;
      target: string;
      label?: string;
      style?: FlowEdgeStyle;
      sourcePort?: FlowPort;
      targetPort?: FlowPort;
    }
  | {
      type: 'delete_flow_node';
      nodeId: string;
    }
  | {
      type: 'delete_flow_edge';
      edgeId: string;
    }
  | {
      type: 'auto_layout';
    }
  | {
      type: 'suggest_slots';
      slots: FreeSlot[];
    };

export interface AppliedActionSummary {
  id: string;
  type: AssistantAction['type'];
  label: string;
  detail: string;
  status: 'applied' | 'skipped';
}

export interface WorkspaceSnapshot {
  tasks: ClockTask[];
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  providerLabel?: string;
  actions?: AppliedActionSummary[];
  undoSnapshot?: WorkspaceSnapshot;
  createdFlowChanges?: boolean;
  createdTaskChanges?: boolean;
  error?: boolean;
}

export interface DayScheduleSummary {
  totalTasks: number;
  completedTasks: number;
  plannedMinutes: number;
  completedMinutes: number;
  freeMinutesRemaining: number;
  conflictTaskIds: Set<string>;
  conflictCount: number;
}

export interface ProviderPreset {
  id: AiProviderId;
  name: string;
  shortName: string;
  description: string;
  defaultModel: string;
  suggestedModels: string[];
  requiresApiKey: boolean;
  requiresBaseUrl: boolean;
  keyPlaceholder: string;
}

export interface PlannerPrefs {
  theme: ThemePreference;
  clockMode: ClockMode;
}

import type { User } from 'firebase/auth';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  CalendarDays,
  CheckSquare,
  Clock,
  GitBranch,
  MessageSquarePlus,
  Moon,
  Plug,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthControls } from './components/AuthControls';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TaskModal } from './components/TaskModal';
import {
  PROVIDER_PRESETS,
  applyAssistantActions,
  buildInitialSampleTasks,
  createTaskId,
  formatDuration,
  formatTimeRange,
  getTasksForDate,
  sanitizeAssistantAction,
} from './lib/clockMath';
import { toDateKey } from './lib/dateUtils';
import { auth, googleProvider } from './lib/firebase';
import {
  autoLayoutFlow,
  buildFlowFromTasks,
  buildInitialSampleFlow,
  createFlowNodeId,
} from './lib/flowMath';
import {
  DEFAULT_PREFS,
  deleteCloudTask,
  importWorkspaceToCloud,
  loadCloudWorkspace,
  loadLocalPluginConfig,
  loadLocalWorkspace,
  loadOptInProviderKey,
  saveCloudDayFlow,
  saveCloudPrefs,
  saveLocalPluginConfig,
  saveLocalWorkspace,
  saveOptInProviderKey,
  clearOptInProviderKeys,
  upsertCloudTask,
} from './lib/storage';
import { AgentPage } from './pages/AgentPage';
import { CalendarPage } from './pages/CalendarPage';
import { ClockPage } from './pages/ClockPage';
import { FlowchartPage } from './pages/FlowchartPage';
import { PluginsPage } from './pages/PluginsPage';
import { TasksPage } from './pages/TasksPage';
import type {
  AiProviderId,
  AppPage,
  AssistantMessage,
  ClockMode,
  ClockTask,
  FlowEdge,
  FlowNode,
  PlannerPrefs,
  PluginConfig,
  TaskDraft,
} from './types/planner';

const NAV_ITEMS: { id: AppPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'clock', label: 'Clock', icon: Clock },
  { id: 'flowchart', label: 'Flowchart', icon: GitBranch },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'agent', label: 'Agent', icon: Sparkles },
  { id: 'plugins', label: 'Plugins', icon: Plug },
];

const VALID_PAGES: AppPage[] = ['calendar', 'clock', 'flowchart', 'tasks', 'agent', 'plugins'];

function parseHashPage(): AppPage {
  const clean = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (VALID_PAGES.includes(clean as AppPage)) return clean as AppPage;
  return 'calendar';
}

function getNowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function loadInitialWorkspace(todayKey: string) {
  const saved = loadLocalWorkspace();
  if (saved) return saved;
  const tasks = buildInitialSampleTasks(todayKey);
  const flow = buildInitialSampleFlow(todayKey, tasks);
  return {
    tasks,
    nodes: flow.nodes,
    edges: flow.edges,
    prefs: DEFAULT_PREFS,
  };
}

export default function App() {
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const initialRef = useRef(loadInitialWorkspace(todayKey));

  const [activePage, setActivePage] = useState<AppPage>(() => parseHashPage());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getNowMinutes());

  const [tasks, setTasks] = useState<ClockTask[]>(initialRef.current.tasks);
  const [nodes, setNodes] = useState<FlowNode[]>(initialRef.current.nodes);
  const [edges, setEdges] = useState<FlowEdge[]>(initialRef.current.edges);
  const [prefs, setPrefs] = useState<PlannerPrefs>(initialRef.current.prefs);

  // Selection / cross-page navigation
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [focusedFlowTaskId, setFocusedFlowTaskId] = useState<string | null>(null);
  const [addNodeSignal, setAddNodeSignal] = useState(0);

  // Task Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ClockTask | null>(null);
  const [modalStartMinutes, setModalStartMinutes] = useState<number | null>(null);

  // Flowchart undo/redo history (scoped per workspace snapshot of nodes+edges)
  const [flowPast, setFlowPast] = useState<{ nodes: FlowNode[]; edges: FlowEdge[] }[]>([]);
  const [flowFuture, setFlowFuture] = useState<{ nodes: FlowNode[]; edges: FlowEdge[] }[]>([]);

  // Modular AI provider plugin state
  const [pluginConfig, setPluginConfig] = useState<PluginConfig>(() => loadLocalPluginConfig());
  const [apiKeys, setApiKeys] = useState<Partial<Record<AiProviderId, string>>>(() => {
    const initial = loadLocalPluginConfig();
    if (!initial.persistKeyLocally) return {};
    return {
      gemini: loadOptInProviderKey('gemini'),
      openai: loadOptInProviderKey('openai'),
      anthropic: loadOptInProviderKey('anthropic'),
      custom: loadOptInProviderKey('custom'),
    };
  });
  const [builtinAvailable, setBuiltinAvailable] = useState(true);

  // Assistant state
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [sendingAgent, setSendingAgent] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [lastAgentResult, setLastAgentResult] = useState<AssistantMessage | null>(null);

  // Optional Firebase Auth / Cloud Sync
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showImportPrompt, setShowImportPrompt] = useState(false);
  const hasProfileRef = useRef(false);
  const cloudFlowDatesRef = useRef<Set<string>>(new Set());
  const flowSyncTimerRef = useRef<number | null>(null);

  // Keep hash route synced
  useEffect(() => {
    const onHashChange = () => setActivePage(parseHashPage());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((page: AppPage) => {
    setActivePage(page);
    if (window.location.hash !== `#/${page}`) {
      window.location.hash = `#/${page}`;
    }
  }, []);

  // Desktop keyboard shortcuts (Ctrl/Cmd + 1..6) for snappy page switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < NAV_ITEMS.length) {
        e.preventDefault();
        navigate(NAV_ITEMS[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  // Update clock live hand every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowMinutes(getNowMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Sync Tailwind dark class on <html>
  const isDark = prefs.theme === 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Persist workspace locally on Linux/offline browser
  useEffect(() => {
    saveLocalWorkspace({ tasks, nodes, edges, prefs });
  }, [tasks, nodes, edges, prefs]);

  // Persist plugin settings (never keys unless opt-in checked)
  useEffect(() => {
    saveLocalPluginConfig(pluginConfig);
    (['gemini', 'openai', 'anthropic', 'custom'] as AiProviderId[]).forEach((pid) => {
      saveOptInProviderKey(pid, apiKeys[pid] ?? '', pluginConfig.persistKeyLocally);
    });
  }, [pluginConfig, apiKeys]);

  // Probe server for built-in Gemini availability
  useEffect(() => {
    fetch('/api/assistant/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { builtinGeminiAvailable?: boolean } | null) => {
        if (data && typeof data.builtinGeminiAvailable === 'boolean') {
          setBuiltinAvailable(data.builtinGeminiAvailable);
        }
      })
      .catch(() => {
        setBuiltinAvailable(false);
      });
  }, []);

  // Optional Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setSyncError(null);
      if (!nextUser) {
        hasProfileRef.current = false;
        setShowImportPrompt(false);
        return;
      }
      setSyncing(true);
      try {
        const cloud = await loadCloudWorkspace(nextUser.uid);
        hasProfileRef.current = cloud.prefs !== null;
        cloudFlowDatesRef.current = cloud.flowDates;
        if (cloud.tasks.length > 0 || cloud.nodes.length > 0) {
          setTasks(cloud.tasks);
          setNodes(cloud.nodes);
          setEdges(cloud.edges);
          if (cloud.prefs) setPrefs(cloud.prefs);
          setShowImportPrompt(false);
        } else {
          setShowImportPrompt(true);
        }
      } catch {
        setSyncError('Cloud sync unavailable — keeping local copy.');
      } finally {
        setSyncing(false);
      }
    });
    return () => unsub();
  }, []);

  // Debounced cloud sync for flowchart day updates when signed in
  const scheduleCloudFlowSave = useCallback(
    (dateKey: string, nextAllNodes: FlowNode[], nextAllEdges: FlowEdge[]) => {
      if (!user) return;
      if (flowSyncTimerRef.current) window.clearTimeout(flowSyncTimerRef.current);
      flowSyncTimerRef.current = window.setTimeout(() => {
        const dayN = nextAllNodes.filter((n) => n.dateKey === dateKey);
        const dayE = nextAllEdges.filter((e) => e.dateKey === dateKey);
        saveCloudDayFlow(user.uid, dateKey, dayN, dayE, cloudFlowDatesRef.current).catch(() => {});
      }, 650);
    },
    [user],
  );

  // Scoped slices for currently selected day
  const dayTasks = useMemo(() => getTasksForDate(tasks, selectedDateKey), [tasks, selectedDateKey]);
  const dayNodes = useMemo(
    () => nodes.filter((n) => n.dateKey === selectedDateKey),
    [nodes, selectedDateKey],
  );
  const dayEdges = useMemo(
    () => edges.filter((e) => e.dateKey === selectedDateKey),
    [edges, selectedDateKey],
  );

  const commitDayFlow = useCallback(
    (nextDayNodes: FlowNode[], nextDayEdges: FlowEdge[], recordHistory = true) => {
      if (recordHistory) {
        setFlowPast((prev) => [...prev.slice(-24), { nodes, edges }]);
        setFlowFuture([]);
      }
      const nextAllNodes = [...nodes.filter((n) => n.dateKey !== selectedDateKey), ...nextDayNodes];
      const nextAllEdges = [...edges.filter((e) => e.dateKey !== selectedDateKey), ...nextDayEdges];
      setNodes(nextAllNodes);
      setEdges(nextAllEdges);
      scheduleCloudFlowSave(selectedDateKey, nextAllNodes, nextAllEdges);
    },
    [nodes, edges, selectedDateKey, scheduleCloudFlowSave],
  );

  const handleUndoFlow = useCallback(() => {
    setFlowPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFlowFuture((f) => [{ nodes, edges }, ...f.slice(0, 24)]);
      setNodes(last.nodes);
      setEdges(last.edges);
      scheduleCloudFlowSave(selectedDateKey, last.nodes, last.edges);
      return prev.slice(0, -1);
    });
  }, [nodes, edges, selectedDateKey, scheduleCloudFlowSave]);

  const handleRedoFlow = useCallback(() => {
    setFlowFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setFlowPast((p) => [...p.slice(-24), { nodes, edges }]);
      setNodes(next.nodes);
      setEdges(next.edges);
      scheduleCloudFlowSave(selectedDateKey, next.nodes, next.edges);
      return prev.slice(1);
    });
  }, [nodes, edges, selectedDateKey, scheduleCloudFlowSave]);

  const handleAutoLayout = useCallback(() => {
    const laidOut = autoLayoutFlow(dayNodes, dayEdges);
    commitDayFlow(laidOut, dayEdges, true);
  }, [dayNodes, dayEdges, commitDayFlow]);

  const handleAutoMapFromClock = useCallback(() => {
    const built = buildFlowFromTasks(selectedDateKey, dayTasks, prefs.clockMode);
    commitDayFlow(built.nodes, built.edges, true);
  }, [selectedDateKey, dayTasks, prefs.clockMode, commitDayFlow]);

  const handleOpenFlowchartForDate = useCallback(
    (dKey: string, taskId?: string) => {
      const existingNodesForDay = nodes.filter((n) => n.dateKey === dKey);
      const tasksForDay = getTasksForDate(tasks, dKey);
      if (existingNodesForDay.length === 0 && tasksForDay.length > 0) {
        const built = buildFlowFromTasks(dKey, tasksForDay, prefs.clockMode);
        const nextAllNodes = [...nodes.filter((n) => n.dateKey !== dKey), ...built.nodes];
        const nextAllEdges = [...edges.filter((e) => e.dateKey !== dKey), ...built.edges];
        setNodes(nextAllNodes);
        setEdges(nextAllEdges);
        scheduleCloudFlowSave(dKey, nextAllNodes, nextAllEdges);
      }
      setSelectedDateKey(dKey);
      if (taskId) setFocusedFlowTaskId(taskId);
      navigate('flowchart');
    },
    [nodes, edges, tasks, prefs.clockMode, scheduleCloudFlowSave, navigate],
  );

  // Task CRUD (keeps Flowchart nodes synced!)
  const handleSaveTask = useCallback(
    (draft: TaskDraft, existingId?: string) => {
      if (existingId) {
        const updatedTask = tasks.find((t) => t.id === existingId);
        if (!updatedTask) return;
        const nextTask: ClockTask = { ...updatedTask, ...draft };
        setTasks((prev) => prev.map((t) => (t.id === existingId ? nextTask : t)));
        const nextNodes = nodes.map((n) =>
          n.taskId === existingId
            ? {
                ...n,
                dateKey: nextTask.dateKey,
                label: nextTask.title,
                color: nextTask.color,
                subtitle: `${formatTimeRange(nextTask.startMinutes, nextTask.durationMinutes, prefs.clockMode)} · ${formatDuration(nextTask.durationMinutes)}`,
              }
            : n,
        );
        setNodes(nextNodes);
        scheduleCloudFlowSave(nextTask.dateKey, nextNodes, edges);
        if (user) upsertCloudTask(user.uid, nextTask, 'update').catch(() => {});
        setSelectedDateKey(nextTask.dateKey);
        setSelectedTaskId(nextTask.id);
      } else {
        const created: ClockTask = {
          id: createTaskId(draft.title),
          ...draft,
          completed: false,
        };
        setTasks((prev) => [...prev, created]);
        // Also add a linked Flowchart node so the task appears on both Clock and Flowchart
        const newNode: FlowNode = {
          id: createFlowNodeId(created.title),
          dateKey: created.dateKey,
          type: created.category.toLowerCase().includes('break') ? 'break' : 'task',
          label: created.title,
          subtitle: `${formatTimeRange(created.startMinutes, created.durationMinutes, prefs.clockMode)} · ${formatDuration(created.durationMinutes)}`,
          x: 80 + nodes.filter((n) => n.dateKey === created.dateKey).length * 48,
          y: 180 + (nodes.filter((n) => n.dateKey === created.dateKey).length % 3) * 44,
          color: created.color,
          taskId: created.id,
        };
        const nextNodes = [...nodes, newNode];
        setNodes(nextNodes);
        scheduleCloudFlowSave(created.dateKey, nextNodes, edges);
        if (user) upsertCloudTask(user.uid, created, 'create').catch(() => {});
        setSelectedDateKey(created.dateKey);
        setSelectedTaskId(created.id);
      }
    },
    [tasks, nodes, edges, prefs.clockMode, user, scheduleCloudFlowSave],
  );

  const handleCreateTaskAndLinkNode = useCallback(
    (node: FlowNode, draft: TaskDraft) => {
      const created: ClockTask = {
        id: createTaskId(draft.title),
        ...draft,
        completed: false,
      };
      setTasks((prev) => [...prev, created]);
      const nextNodes = nodes.map((n) =>
        n.id === node.id
          ? {
              ...n,
              taskId: created.id,
              subtitle: `${formatTimeRange(created.startMinutes, created.durationMinutes, prefs.clockMode)} · ${formatDuration(created.durationMinutes)}`,
            }
          : n,
      );
      setNodes(nextNodes);
      scheduleCloudFlowSave(node.dateKey, nextNodes, edges);
      if (user) upsertCloudTask(user.uid, created, 'create').catch(() => {});
    },
    [nodes, edges, prefs.clockMode, user, scheduleCloudFlowSave],
  );

  const handleToggleComplete = useCallback(
    (taskId: string) => {
      let nextTask: ClockTask | null = null;
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== taskId) return t;
          nextTask = { ...t, completed: !t.completed };
          return nextTask;
        }),
      );
      if (user && nextTask) upsertCloudTask(user.uid, nextTask, 'update').catch(() => {});
    },
    [user],
  );

  const handleUpdateTask = useCallback(
    (taskId: string, patch: Partial<ClockTask>) => {
      const existing = tasks.find((t) => t.id === taskId);
      if (!existing) return;
      const updated: ClockTask = { ...existing, ...patch };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      const nextNodes = nodes.map((n) =>
        n.taskId === taskId
          ? {
              ...n,
              label: updated.title,
              color: updated.color,
              subtitle: `${formatTimeRange(updated.startMinutes, updated.durationMinutes, prefs.clockMode)} · ${formatDuration(updated.durationMinutes)}`,
            }
          : n,
      );
      setNodes(nextNodes);
      scheduleCloudFlowSave(updated.dateKey, nextNodes, edges);
      if (user) upsertCloudTask(user.uid, updated, 'update').catch(() => {});
    },
    [tasks, nodes, edges, prefs.clockMode, user, scheduleCloudFlowSave],
  );

  const handleRescheduleTask = useCallback(
    (taskId: string, nextStartMinutes: number) => {
      handleUpdateTask(taskId, { startMinutes: ((nextStartMinutes % 1440) + 1440) % 1440 });
    },
    [handleUpdateTask],
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      const existing = tasks.find((t) => t.id === taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      const removedNodeIds = new Set(nodes.filter((n) => n.taskId === taskId).map((n) => n.id));
      const nextNodes = nodes.filter((n) => !removedNodeIds.has(n.id));
      const nextEdges = edges.filter(
        (e) => !removedNodeIds.has(e.source) && !removedNodeIds.has(e.target),
      );
      setNodes(nextNodes);
      setEdges(nextEdges);
      if (selectedTaskId === taskId) setSelectedTaskId(null);
      if (existing) scheduleCloudFlowSave(existing.dateKey, nextNodes, nextEdges);
      if (user) deleteCloudTask(user.uid, taskId).catch(() => {});
    },
    [tasks, nodes, edges, selectedTaskId, user, scheduleCloudFlowSave],
  );

  // Preferences
  const handleToggleTheme = () => {
    const nextPrefs: PlannerPrefs = { ...prefs, theme: isDark ? 'light' : 'dark' };
    setPrefs(nextPrefs);
    if (user) {
      saveCloudPrefs(user.uid, user.displayName || 'Planner', nextPrefs, hasProfileRef.current).catch(() => {});
      hasProfileRef.current = true;
    }
  };

  const handleChangeClockMode = (mode: ClockMode) => {
    const nextPrefs: PlannerPrefs = { ...prefs, clockMode: mode };
    setPrefs(nextPrefs);
    if (user) {
      saveCloudPrefs(user.uid, user.displayName || 'Planner', nextPrefs, hasProfileRef.current).catch(() => {});
      hasProfileRef.current = true;
    }
  };

  // Run AI Agent (shared by Clock inline bar, Flowchart bottom bar, and Agent page!)
  const handleRunAgent = useCallback(
    async (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed || sendingAgent) return;

      const userMsg: AssistantMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      };
      setAssistantMessages((prev) => [...prev, userMsg]);
      setSendingAgent(true);
      setAgentError(null);

      const preset = PROVIDER_PRESETS[pluginConfig.provider];
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const key = apiKeys[pluginConfig.provider]?.trim() ?? '';
      if (preset.requiresApiKey && key) {
        headers['x-provider-api-key'] = key;
      }

      const historyPayload = assistantMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      try {
        const res = await fetch('/api/assistant', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            provider: pluginConfig.provider,
            model: pluginConfig.model.trim() || preset.defaultModel,
            baseUrl: pluginConfig.baseUrl.trim(),
            dateKey: selectedDateKey,
            nowMinutes,
            clockMode: prefs.clockMode,
            tools: pluginConfig.tools,
            tasks,
            flowNodes: dayNodes,
            flowEdges: dayEdges,
            messages: [...historyPayload, { role: 'user', content: trimmed }],
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          actions?: unknown[];
          error?: string;
        };

        if (!res.ok) {
          const message = data.error || `Agent request failed (${res.status}).`;
          setAgentError(message);
          setAssistantMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              content: message,
              createdAt: Date.now(),
              error: true,
              providerLabel: preset.shortName,
            },
          ]);
          return;
        }

        const sanitizedActions = Array.isArray(data.actions)
          ? data.actions
              .map((raw) => sanitizeAssistantAction(raw, selectedDateKey))
              .filter((a): a is NonNullable<typeof a> => a !== null)
          : [];

        const snapshot = { tasks, nodes, edges };
        const result = applyAssistantActions(
          tasks,
          nodes,
          edges,
          sanitizedActions,
          selectedDateKey,
          pluginConfig.tools,
          prefs.clockMode,
        );

        const changedAnything = result.mutatedTaskIds.length > 0 || result.deletedTaskIds.length > 0 || result.mutatedFlow;
        if (changedAnything) {
          if (result.mutatedFlow) {
            setFlowPast((prev) => [...prev.slice(-24), { nodes, edges }]);
            setFlowFuture([]);
          }
          setTasks(result.nextTasks);
          setNodes(result.nextNodes);
          setEdges(result.nextEdges);
          scheduleCloudFlowSave(selectedDateKey, result.nextNodes, result.nextEdges);
          if (user) {
            for (const id of result.mutatedTaskIds) {
              const t = result.nextTasks.find((item) => item.id === id);
              if (t) upsertCloudTask(user.uid, t, 'create').catch(() => {});
            }
            for (const id of result.deletedTaskIds) {
              deleteCloudTask(user.uid, id).catch(() => {});
            }
          }
        }

        const replyMsg: AssistantMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply?.trim() || 'Updated your schedule and flowchart.',
          createdAt: Date.now(),
          providerLabel: preset.shortName,
          actions: result.summaries,
          undoSnapshot: changedAnything ? snapshot : undefined,
          createdFlowChanges: result.mutatedFlow,
          createdTaskChanges: result.mutatedTaskIds.length > 0 || result.deletedTaskIds.length > 0,
        };
        setAssistantMessages((prev) => [...prev, replyMsg]);
        setLastAgentResult(replyMsg);
      } catch {
        const message = 'Could not reach the local server. Check that npm run dev is running.';
        setAgentError(message);
        setAssistantMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: message,
            createdAt: Date.now(),
            error: true,
            providerLabel: preset.shortName,
          },
        ]);
      } finally {
        setSendingAgent(false);
      }
    },
    [
      sendingAgent,
      pluginConfig,
      apiKeys,
      assistantMessages,
      selectedDateKey,
      nowMinutes,
      tasks,
      nodes,
      edges,
      dayNodes,
      dayEdges,
      prefs.clockMode,
      user,
      scheduleCloudFlowSave,
    ],
  );

  const handleUndoAgent = useCallback(
    (msg: AssistantMessage) => {
      if (!msg.undoSnapshot) return;
      const snap = msg.undoSnapshot;
      setTasks(snap.tasks);
      setNodes(snap.nodes);
      setEdges(snap.edges);
      scheduleCloudFlowSave(selectedDateKey, snap.nodes, snap.edges);
      setAssistantMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, undoSnapshot: undefined } : m)),
      );
      if (lastAgentResult?.id === msg.id) {
        setLastAgentResult(null);
      }
    },
    [selectedDateKey, scheduleCloudFlowSave, lastAgentResult],
  );

  // Backup / Export / Import
  const handleExportWorkspace = () => {
    const payload = JSON.stringify({ version: 2, tasks, nodes, edges, prefs }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cadence-workspace-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportWorkspaceFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as {
          tasks?: ClockTask[];
          nodes?: FlowNode[];
          edges?: FlowEdge[];
          prefs?: PlannerPrefs;
        };
        if (Array.isArray(parsed.tasks)) {
          setTasks(parsed.tasks);
          setNodes(Array.isArray(parsed.nodes) ? parsed.nodes : []);
          setEdges(Array.isArray(parsed.edges) ? parsed.edges : []);
          if (parsed.prefs) setPrefs(parsed.prefs);
        }
      } catch {
        setAgentError('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleResetSampleDay = () => {
    const sampleTasks = buildInitialSampleTasks(selectedDateKey);
    const sampleFlow = buildInitialSampleFlow(selectedDateKey, sampleTasks);
    setTasks((prev) => [...prev.filter((t) => t.dateKey !== selectedDateKey), ...sampleTasks]);
    commitDayFlow(sampleFlow.nodes, sampleFlow.edges, true);
  };

  // Auth actions
  const handleSignIn = async () => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setSyncError('Sign-in was canceled or blocked.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      setSyncError('Could not sign out.');
    }
  };

  const handleImportLocalToCloud = async () => {
    if (!user) return;
    setSyncing(true);
    try {
      await importWorkspaceToCloud(
        user.uid,
        user.displayName || 'Planner',
        { tasks, nodes, edges, prefs },
        hasProfileRef.current,
        cloudFlowDatesRef.current,
      );
      hasProfileRef.current = true;
      setShowImportPrompt(false);
    } catch {
      setSyncError('Could not upload local workspace.');
    } finally {
      setSyncing(false);
    }
  };

  const openNewTaskModal = (startMin: number | null = 9 * 60) => {
    setEditingTask(null);
    setModalStartMinutes(startMin);
    setTaskModalOpen(true);
  };

  const preset = PROVIDER_PRESETS[pluginConfig.provider];
  const hasKeyConfigured = Boolean(apiKeys[pluginConfig.provider]?.trim());

  // Contextual single primary CTA button (keeps top bar strictly 3-zone)
  const renderPrimaryCta = () => {
    if (activePage === 'flowchart') {
      return (
        <button
          type="button"
          onClick={() => setAddNodeSignal((n) => n + 1)}
          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Node
        </button>
      );
    }
    if (activePage === 'agent') {
      return (
        <button
          type="button"
          onClick={() => {
            setAssistantMessages([]);
            setLastAgentResult(null);
            setAgentError(null);
          }}
          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          New Chat
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => openNewTaskModal(9 * 60)}
        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        New Task
      </button>
    );
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-[#FAF7F2] dark:bg-[#161513] text-[#1F2421] dark:text-[#F4EFE6]">
        {/* Warm Humane Top Bar with Visible Light/Dark Toggle */}
        <header className="sticky top-0 z-40 h-15 bg-[#FFFDF9]/95 dark:bg-[#201E1B]/95 backdrop-blur-md border-b border-stone-900/12 dark:border-[#38332C]">
          <div className="h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            {/* Brand */}
            <button
              type="button"
              onClick={() => navigate('calendar')}
              className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
            >
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0B2252] to-teal-600 text-white flex items-center justify-center shadow-xs">
                <Clock className="w-4 h-4" />
              </span>
              <span className="font-display text-lg font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
                Cadence
              </span>
            </button>

            {/* Navigation Links */}
            <nav aria-label="Workspace pages" className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 h-8.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[#0B2252] to-[#1D4282] text-white shadow-xs dark:from-amber-200 dark:to-amber-100 dark:text-stone-900'
                        : 'text-stone-600 dark:text-[#B5AC9E] hover:text-stone-900 dark:hover:text-[#F4EFE6] hover:bg-stone-200/60 dark:hover:bg-stone-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Right Controls: Visible Light/Dark Toggle + Contextual CTA */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl border border-stone-900/20 dark:border-stone-500 bg-white dark:bg-[#171614] text-xs font-semibold text-stone-800 dark:text-amber-200 hover:border-stone-900 dark:hover:border-amber-300 transition-colors"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{isDark ? 'Light' : 'Dark'}</span>
              </button>
              {renderPrimaryCta()}
            </div>
          </div>
        </header>

        {/* Compact Mobile Tab Strip */}
        <nav
          aria-label="Mobile workspace navigation"
          className="md:hidden flex items-center justify-around px-1.5 py-1.5 bg-[#FFFDF9] dark:bg-[#201E1B] border-b border-stone-200 dark:border-[#38332C]"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap ${
                  active
                    ? 'text-[#0B2252] bg-stone-200/70 dark:text-amber-200 dark:bg-stone-800'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Active Page Content */}
        <main className="flex-1 flex flex-col min-w-0">
          {activePage === 'calendar' ? (
            <CalendarPage
              selectedDateKey={selectedDateKey}
              todayKey={todayKey}
              clockMode={prefs.clockMode}
              tasks={tasks}
              onSelectDate={setSelectedDateKey}
              onAddTaskOnDate={(dKey) => {
                setSelectedDateKey(dKey);
                openNewTaskModal(9 * 60);
              }}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onToggleComplete={handleToggleComplete}
              onOpenClockForDate={(dKey) => {
                setSelectedDateKey(dKey);
                navigate('clock');
              }}
              onOpenFlowchartForDate={(dKey) => handleOpenFlowchartForDate(dKey)}
            />
          ) : null}

          {activePage === 'clock' ? (
            <ClockPage
              dateKey={selectedDateKey}
              todayKey={todayKey}
              nowMinutes={nowMinutes}
              isDark={isDark}
              clockMode={prefs.clockMode}
              dayTasks={dayTasks}
              dayNodes={dayNodes}
              dayEdges={dayEdges}
              selectedTaskId={selectedTaskId}
              sendingAgent={sendingAgent}
              agentError={agentError}
              lastAgentResult={lastAgentResult}
              providerShortName={preset.shortName}
              onChangeDate={setSelectedDateKey}
              onChangeClockMode={handleChangeClockMode}
              onSelectTask={setSelectedTaskId}
              onToggleComplete={handleToggleComplete}
              onRescheduleTask={handleRescheduleTask}
              onQuickAddAt={(min) => openNewTaskModal(min)}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onJumpToFlowchart={(taskId) => {
                if (taskId) setFocusedFlowTaskId(taskId);
                navigate('flowchart');
              }}
              onRunAgent={handleRunAgent}
              onUndoAgent={handleUndoAgent}
              onDismissAgentError={() => setAgentError(null)}
              onDismissLastResult={() => setLastAgentResult(null)}
            />
          ) : null}

          {activePage === 'flowchart' ? (
            <FlowchartPage
              dateKey={selectedDateKey}
              todayKey={todayKey}
              clockMode={prefs.clockMode}
              dayTasks={dayTasks}
              dayNodes={dayNodes}
              dayEdges={dayEdges}
              focusedTaskId={focusedFlowTaskId}
              canUndo={flowPast.length > 0}
              canRedo={flowFuture.length > 0}
              sendingAgent={sendingAgent}
              agentError={agentError}
              providerShortName={preset.shortName}
              addNodeSignal={addNodeSignal}
              onChangeDate={setSelectedDateKey}
              onClearFocusedTask={() => setFocusedFlowTaskId(null)}
              onCommitFlow={commitDayFlow}
              onAutoLayout={handleAutoLayout}
              onAutoMapFromClock={handleAutoMapFromClock}
              onUndo={handleUndoFlow}
              onRedo={handleRedoFlow}
              onToggleTaskComplete={handleToggleComplete}
              onUpdateTask={handleUpdateTask}
              onCreateTaskAndLink={handleCreateTaskAndLinkNode}
              onEditTaskModal={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onJumpToClock={(taskId) => {
                if (taskId) setSelectedTaskId(taskId);
                navigate('clock');
              }}
              onRunAgent={handleRunAgent}
              onDismissAgentError={() => setAgentError(null)}
            />
          ) : null}

          {activePage === 'tasks' ? (
            <TasksPage
              dateKey={selectedDateKey}
              clockMode={prefs.clockMode}
              tasks={tasks}
              nodes={nodes}
              edges={edges}
              onQuickCreateTask={(draft) => handleSaveTask(draft)}
              onToggleComplete={handleToggleComplete}
              onRescheduleTask={handleRescheduleTask}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onDeleteTask={handleDeleteTask}
              onJumpToClock={(dKey, taskId) => {
                setSelectedDateKey(dKey);
                setSelectedTaskId(taskId);
                navigate('clock');
              }}
              onJumpToFlowchart={(dKey, taskId) => handleOpenFlowchartForDate(dKey, taskId)}
            />
          ) : null}

          {activePage === 'agent' ? (
            <AgentPage
              dateKey={selectedDateKey}
              messages={assistantMessages}
              sending={sendingAgent}
              pluginConfig={pluginConfig}
              providerName={preset.shortName}
              hasKeyConfigured={hasKeyConfigured}
              builtinAvailable={builtinAvailable}
              onSendMessage={handleRunAgent}
              onUndoMessage={handleUndoAgent}
              onClearChat={() => {
                setAssistantMessages([]);
                setLastAgentResult(null);
                setAgentError(null);
              }}
              onOpenPage={(p) => navigate(p)}
            />
          ) : null}

          {activePage === 'plugins' ? (
            <PluginsPage
              config={pluginConfig}
              apiKeys={apiKeys}
              builtinAvailable={builtinAvailable}
              onChangeConfig={setPluginConfig}
              onChangeApiKey={(provider, value) =>
                setApiKeys((prev) => ({ ...prev, [provider]: value }))
              }
              onClearKeys={() => {
                setApiKeys({});
                clearOptInProviderKeys();
              }}
              onExportWorkspace={handleExportWorkspace}
              onImportWorkspaceFile={handleImportWorkspaceFile}
              onResetSampleDay={handleResetSampleDay}
            />
          ) : null}
        </main>

        {/* Minimal Footer Utility Strip (hidden on full-bleed Flowchart canvas) */}
        {activePage !== 'flowchart' ? (
          <footer className="border-t border-stone-900/12 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-stone-500 dark:text-[#A69D8F]">
                Cadence · Calendar, Clock &amp; Flowchart · Windows &amp; Linux Desktop Ready
              </span>
              <AuthControls
                user={user}
                authReady={authReady}
                syncing={syncing}
                syncError={syncError}
                showImportPrompt={showImportPrompt}
                isDark={isDark}
                onToggleTheme={handleToggleTheme}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onImportLocal={handleImportLocalToCloud}
              />
            </div>
          </footer>
        ) : null}

        {/* Shared Task Editor Modal */}
        <TaskModal
          open={taskModalOpen}
          dateKey={selectedDateKey}
          initialStartMinutes={modalStartMinutes}
          editingTask={editingTask}
          onClose={() => {
            setTaskModalOpen(false);
            setEditingTask(null);
          }}
          onSave={handleSaveTask}
          onDelete={handleDeleteTask}
        />
      </div>
    </ErrorBoundary>
  );
}

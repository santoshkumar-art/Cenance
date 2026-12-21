import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AccentColor,
  ClockTask,
  FlowEdge,
  FlowNode,
  PlannerPrefs,
  PluginConfig,
  TaskPriority,
} from '../types/planner';
import {
  DEFAULT_PLUGIN_CONFIG,
  MAX_TASK_CATEGORY,
  MAX_TASK_DURATION,
  MAX_TASK_NOTES,
  MAX_TASK_TITLE,
  MIN_TASK_DURATION,
  VALID_PRIORITIES,
  VALID_TASK_COLORS,
} from './clockMath';
import { db, handleFirestoreError, OperationType } from './firebase';

const LOCAL_WORKSPACE_KEY = 'cadence_task_planner_v3';
const LOCAL_PLUGIN_CONFIG_KEY = 'cadence_plugin_config_v2';
const LOCAL_PROVIDER_KEY_PREFIX = 'cadence_provider_key_optin_';

export interface PlannerWorkspace {
  tasks: ClockTask[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  prefs: PlannerPrefs;
}

export const DEFAULT_PREFS: PlannerPrefs = {
  theme: 'light',
  clockMode: '24h',
};

export function loadLocalWorkspace(): PlannerWorkspace | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_WORKSPACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlannerWorkspace>;
    if (!Array.isArray(parsed.tasks)) return null;
    return {
      tasks: parsed.tasks,
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      prefs: {
        theme: parsed.prefs?.theme === 'light' ? 'light' : 'dark',
        clockMode: parsed.prefs?.clockMode === '12h' ? '12h' : '24h',
      },
    };
  } catch {
    return null;
  }
}

export function saveLocalWorkspace(workspace: PlannerWorkspace): void {
  try {
    window.localStorage.setItem(LOCAL_WORKSPACE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalPluginConfig(): PluginConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_PLUGIN_CONFIG_KEY);
    if (!raw) return DEFAULT_PLUGIN_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PluginConfig>;
    return {
      provider: parsed.provider ?? DEFAULT_PLUGIN_CONFIG.provider,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_PLUGIN_CONFIG.model,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      persistKeyLocally: Boolean(parsed.persistKeyLocally),
      tools: {
        ...DEFAULT_PLUGIN_CONFIG.tools,
        ...(parsed.tools ?? {}),
      },
    };
  } catch {
    return DEFAULT_PLUGIN_CONFIG;
  }
}

export function saveLocalPluginConfig(config: PluginConfig): void {
  try {
    window.localStorage.setItem(LOCAL_PLUGIN_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

export function loadOptInProviderKey(provider: PluginConfig['provider']): string {
  try {
    return window.localStorage.getItem(`${LOCAL_PROVIDER_KEY_PREFIX}${provider}`) ?? '';
  } catch {
    return '';
  }
}

export function saveOptInProviderKey(
  provider: PluginConfig['provider'],
  apiKey: string,
  persist: boolean,
): void {
  try {
    const storageKey = `${LOCAL_PROVIDER_KEY_PREFIX}${provider}`;
    if (persist && apiKey.trim()) {
      window.localStorage.setItem(storageKey, apiKey.trim());
    } else {
      window.localStorage.removeItem(storageKey);
    }
  } catch {
    // Ignore quota errors
  }
}

export function clearOptInProviderKeys(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LOCAL_PROVIDER_KEY_PREFIX)) keys.push(k);
    }
    for (const k of keys) window.localStorage.removeItem(k);
  } catch {
    // Ignore quota errors
  }
}

function sanitizeTaskForFirestore(task: ClockTask, uid: string) {
  const safeId = task.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `t-${Date.now()}`;
  return {
    id: safeId,
    ownerId: uid,
    title: task.title.trim().slice(0, MAX_TASK_TITLE) || 'Untitled Task',
    dateKey: /^\d{4}-\d{2}-\d{2}$/.test(task.dateKey) ? task.dateKey : '2026-01-01',
    startMinutes: Math.min(1439, Math.max(0, Math.round(task.startMinutes || 0))),
    durationMinutes: Math.min(
      MAX_TASK_DURATION,
      Math.max(MIN_TASK_DURATION, Math.round(task.durationMinutes || 30)),
    ),
    color: (VALID_TASK_COLORS.includes(task.color) ? task.color : 'sky') as AccentColor,
    priority: (VALID_PRIORITIES.includes(task.priority) ? task.priority : 'medium') as TaskPriority,
    category: task.category.trim().slice(0, MAX_TASK_CATEGORY) || 'Deep Work',
    completed: Boolean(task.completed),
    notes: task.notes.trim().slice(0, MAX_TASK_NOTES),
  };
}

export async function loadCloudWorkspace(uid: string): Promise<{
  prefs: PlannerPrefs | null;
  tasks: ClockTask[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  flowDates: Set<string>;
}> {
  let prefs: PlannerPrefs | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data();
      prefs = {
        theme: data.theme === 'light' ? 'light' : 'dark',
        clockMode: data.clockMode === '12h' ? '12h' : '24h',
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  const tasks: ClockTask[] = [];
  try {
    const q = query(collection(db, 'users', uid, 'tasks'), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      tasks.push({
        id: String(data.id ?? d.id),
        title: String(data.title ?? ''),
        dateKey: String(data.dateKey ?? '2026-01-01'),
        startMinutes: Number(data.startMinutes ?? 540),
        durationMinutes: Number(data.durationMinutes ?? 60),
        color: VALID_TASK_COLORS.includes(data.color) ? data.color : 'sky',
        priority: VALID_PRIORITIES.includes(data.priority) ? data.priority : 'medium',
        category: String(data.category ?? 'Deep Work'),
        completed: Boolean(data.completed),
        notes: String(data.notes ?? ''),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/tasks`);
  }

  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const flowDates = new Set<string>();
  try {
    const q = query(collection(db, 'users', uid, 'flows'), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      if (typeof data.dateKey === 'string') flowDates.add(data.dateKey);
      if (Array.isArray(data.nodes)) nodes.push(...(data.nodes as FlowNode[]));
      if (Array.isArray(data.edges)) edges.push(...(data.edges as FlowEdge[]));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/flows`);
  }

  return { prefs, tasks, nodes, edges, flowDates };
}

export async function saveCloudPrefs(
  uid: string,
  displayName: string,
  prefs: PlannerPrefs,
  hasProfile: boolean,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    if (hasProfile) {
      await setDoc(
        ref,
        {
          displayName: displayName.slice(0, 100),
          theme: prefs.theme,
          clockMode: prefs.clockMode,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        uid,
        displayName: displayName.slice(0, 100),
        theme: prefs.theme,
        clockMode: prefs.clockMode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function upsertCloudTask(
  uid: string,
  task: ClockTask,
  mode: 'create' | 'update',
): Promise<void> {
  const clean = sanitizeTaskForFirestore(task, uid);
  const ref = doc(db, 'users', uid, 'tasks', clean.id);
  try {
    if (mode === 'create') {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          title: clean.title,
          dateKey: clean.dateKey,
          startMinutes: clean.startMinutes,
          durationMinutes: clean.durationMinutes,
          color: clean.color,
          priority: clean.priority,
          category: clean.category,
          completed: clean.completed,
          notes: clean.notes,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
  } catch (error) {
    handleFirestoreError(
      error,
      mode === 'create' ? OperationType.CREATE : OperationType.UPDATE,
      `users/${uid}/tasks/${clean.id}`,
    );
  }
}

export async function deleteCloudTask(uid: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/tasks/${taskId}`);
  }
}

export async function saveCloudDayFlow(
  uid: string,
  dateKey: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
  existingDates: Set<string>,
): Promise<void> {
  const ref = doc(db, 'users', uid, 'flows', dateKey);
  const safeNodes = nodes.slice(0, 100);
  const safeEdges = edges.slice(0, 200);
  try {
    if (existingDates.has(dateKey)) {
      await setDoc(
        ref,
        { nodes: safeNodes, edges: safeEdges, updatedAt: serverTimestamp() },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        ownerId: uid,
        dateKey,
        nodes: safeNodes,
        edges: safeEdges,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingDates.add(dateKey);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/flows/${dateKey}`);
  }
}

export async function importWorkspaceToCloud(
  uid: string,
  displayName: string,
  workspace: PlannerWorkspace,
  hasProfile: boolean,
  existingFlowDates: Set<string>,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);
    if (hasProfile) {
      batch.set(
        userRef,
        {
          displayName: displayName.slice(0, 100),
          theme: workspace.prefs.theme,
          clockMode: workspace.prefs.clockMode,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      batch.set(userRef, {
        uid,
        displayName: displayName.slice(0, 100),
        theme: workspace.prefs.theme,
        clockMode: workspace.prefs.clockMode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const task of workspace.tasks.slice(0, 100)) {
      const clean = sanitizeTaskForFirestore(task, uid);
      batch.set(doc(db, 'users', uid, 'tasks', clean.id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const dates = new Set<string>();
    for (const n of workspace.nodes) dates.add(n.dateKey);
    for (const e of workspace.edges) dates.add(e.dateKey);

    for (const dateKey of dates) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
      const dayNodes = workspace.nodes.filter((n) => n.dateKey === dateKey).slice(0, 100);
      const dayEdges = workspace.edges.filter((e) => e.dateKey === dateKey).slice(0, 200);
      const flowRef = doc(db, 'users', uid, 'flows', dateKey);
      if (existingFlowDates.has(dateKey)) {
        batch.set(flowRef, { nodes: dayNodes, edges: dayEdges, updatedAt: serverTimestamp() }, { merge: true });
      } else {
        batch.set(flowRef, {
          ownerId: uid,
          dateKey,
          nodes: dayNodes,
          edges: dayEdges,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingFlowDates.add(dateKey);
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

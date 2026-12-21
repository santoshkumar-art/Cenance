import {
  AlertTriangle,
  Check,
  Clock,
  Edit3,
  GitBranch,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  TASK_CATEGORIES,
  detectTaskConflicts,
  formatDuration,
  formatTimeRange,
  minutesToTimeString,
  timeStringToMinutes,
} from '../lib/clockMath';
import { formatReadableDate } from '../lib/dateUtils';
import { ACCENT_COLORS } from '../lib/palette';
import type { ClockMode, ClockTask, FlowEdge, FlowNode, TaskDraft, TaskPriority } from '../types/planner';

interface TasksPageProps {
  dateKey: string;
  clockMode: ClockMode;
  tasks: ClockTask[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  onQuickCreateTask: (draft: TaskDraft) => void;
  onToggleComplete: (taskId: string) => void;
  onRescheduleTask: (taskId: string, nextStartMinutes: number) => void;
  onEditTask: (task: ClockTask) => void;
  onDeleteTask: (taskId: string) => void;
  onJumpToClock: (dateKey: string, taskId: string) => void;
  onJumpToFlowchart: (dateKey: string, taskId: string) => void;
}

type StatusFilter = 'all' | 'pending' | 'completed' | 'conflicts';
type ScopeFilter = 'day' | 'all';

export function TasksPage({
  dateKey,
  clockMode,
  tasks,
  nodes,
  edges,
  onQuickCreateTask,
  onToggleComplete,
  onRescheduleTask,
  onEditTask,
  onDeleteTask,
  onJumpToClock,
  onJumpToFlowchart,
}: TasksPageProps) {
  const [scope, setScope] = useState<ScopeFilter>('day');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [search, setSearch] = useState('');

  // Quick-add form
  const [quickTitle, setQuickTitle] = useState('');
  const [quickStart, setQuickStart] = useState('10:00');
  const [quickDuration, setQuickDuration] = useState(60);
  const [quickCategory, setQuickCategory] = useState('Deep Work');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('medium');

  const conflictMap = useMemo(() => {
    const byDate = new Map<string, ClockTask[]>();
    for (const t of tasks) {
      const list = byDate.get(t.dateKey) ?? [];
      list.push(t);
      byDate.set(t.dateKey, list);
    }
    const allConflicts = new Set<string>();
    for (const group of byDate.values()) {
      for (const id of detectTaskConflicts(group)) {
        allConflicts.add(id);
      }
    }
    return allConflicts;
  }, [tasks]);

  const flowLinksByTask = useMemo(() => {
    const nodeByTask = new Map<string, string>();
    for (const n of nodes) {
      if (n.taskId) nodeByTask.set(n.taskId, n.id);
    }
    const map = new Map<string, { inFlow: boolean; links: number }>();
    for (const [taskId, nodeId] of nodeByTask.entries()) {
      const links = edges.filter((e) => e.source === nodeId || e.target === nodeId).length;
      map.set(taskId, { inFlow: true, links });
    }
    return map;
  }, [nodes, edges]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => (scope === 'day' ? t.dateKey === dateKey : true))
      .filter((t) => {
        if (status === 'pending') return !t.completed;
        if (status === 'completed') return t.completed;
        if (status === 'conflicts') return conflictMap.has(t.id);
        return true;
      })
      .filter((t) => (priorityFilter === 'all' ? true : t.priority === priorityFilter))
      .filter((t) =>
        q ? t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q) : true,
      )
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.startMinutes - b.startMinutes);
  }, [tasks, scope, dateKey, status, priorityFilter, search, conflictMap]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    onQuickCreateTask({
      title,
      dateKey,
      startMinutes: timeStringToMinutes(quickStart),
      durationMinutes: Number(quickDuration),
      color: quickPriority === 'high' ? 'rose' : quickCategory === 'Break' ? 'emerald' : 'sky',
      priority: quickPriority,
      category: quickCategory,
      notes: '',
    });
    setQuickTitle('');
    setQuickStart(minutesToTimeString((timeStringToMinutes(quickStart) + quickDuration) % 1440));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
            Tasks
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A69D8F] mt-0.5">
            Every task stays synchronized with your Calendar, Day Clock, and Flowchart.
          </p>
        </div>

        <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-0.5">
          {([
            ['day', formatReadableDate(dateKey)],
            ['all', 'All Days'],
          ] as [ScopeFilter, string][]).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setScope(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === val
                  ? 'bg-slate-900 text-white dark:bg-[#F4EFE6] dark:text-[#171614]'
                  : 'text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Inline Add Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
      >
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Add a task directly to Clock & Flowchart…"
          className="md:col-span-5 h-9 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-sm text-slate-900 dark:text-[#F4EFE6] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
        />
        <input
          type="time"
          value={quickStart}
          onChange={(e) => setQuickStart(e.target.value)}
          aria-label="Start time"
          className="md:col-span-2 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs font-mono tabular-nums text-slate-900 dark:text-[#F4EFE6]"
        />
        <select
          value={quickDuration}
          onChange={(e) => setQuickDuration(Number(e.target.value))}
          aria-label="Duration"
          className="md:col-span-1 h-9 px-2 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
        >
          {[15, 30, 45, 60, 90, 120].map((m) => (
            <option key={m} value={m}>
              {formatDuration(m)}
            </option>
          ))}
        </select>
        <select
          value={quickCategory}
          onChange={(e) => setQuickCategory(e.target.value)}
          aria-label="Category"
          className="md:col-span-2 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs text-slate-900 dark:text-[#F4EFE6]"
        >
          {TASK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={quickPriority}
          onChange={(e) => setQuickPriority(e.target.value as TaskPriority)}
          aria-label="Priority"
          className="md:col-span-1 h-9 px-2 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs text-slate-900 dark:text-[#F4EFE6]"
        >
          <option value="low">Low</option>
          <option value="medium">Med</option>
          <option value="high">High</option>
        </select>
        <button
          type="submit"
          disabled={!quickTitle.trim()}
          className="md:col-span-1 h-9 inline-flex items-center justify-center gap-1 px-3 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-40 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </form>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, notes, categories…"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-xs text-slate-900 dark:text-[#F4EFE6] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-0.5">
            {([
              ['all', 'All'],
              ['pending', 'Pending'],
              ['completed', 'Done'],
              ['conflicts', 'Overlaps'],
            ] as [StatusFilter, string][]).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatus(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  status === val
                    ? 'bg-slate-900 text-white dark:bg-[#F4EFE6] dark:text-[#171614]'
                    : 'text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            aria-label="Filter by priority"
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-xs text-slate-700 dark:text-[#C9D1D9]"
          >
            <option value="all">All priorities</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>
        </div>
      </div>

      {/* Task Rows */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-700 dark:text-[#C9D1D9]">No matching tasks</p>
            <p className="text-xs text-slate-500 dark:text-[#8B949E]">
              Try adjusting your filters or add a new task above.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#21262D]">
            {filtered.map((task) => {
              const palette = ACCENT_COLORS[task.color] ?? ACCENT_COLORS.sky;
              const hasConflict = conflictMap.has(task.id);
              const flowInfo = flowLinksByTask.get(task.id);

              return (
                <div
                  key={task.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-[#171614]/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                      onClick={() => onToggleComplete(task.id)}
                      className={`mt-0.5 w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        task.completed ? palette.checkBg : `bg-white dark:bg-[#201E1B] ${palette.checkBorder}`
                      }`}
                    >
                      {task.completed ? <Check className="w-3 h-3 text-white" /> : null}
                    </button>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: palette.chart }}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-sm font-semibold text-slate-900 dark:text-[#F4EFE6] ${
                            task.completed ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-[#8B949E]">
                          {task.category}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide ${
                            task.priority === 'high'
                              ? 'text-rose-600 dark:text-rose-400'
                              : task.priority === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-400 dark:text-[#6E7681]'
                          }`}
                        >
                          {task.priority}
                        </span>
                        {hasConflict ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3 h-3" />
                            Overlap
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-[#8B949E]">
                        {scope === 'all' ? <span>{formatReadableDate(task.dateKey)}</span> : null}
                        <span>
                          {formatTimeRange(task.startMinutes, task.durationMinutes, clockMode)} ({formatDuration(task.durationMinutes)})
                        </span>
                        {flowInfo?.inFlow ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-sans">
                            <GitBranch className="w-3 h-3" />
                            {flowInfo.links} link{flowInfo.links === 1 ? '' : 's'}
                          </span>
                        ) : null}
                      </div>
                      {task.notes ? (
                        <p className="text-xs text-slate-500 dark:text-[#8B949E] truncate max-w-2xl">
                          {task.notes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => onRescheduleTask(task.id, (task.startMinutes + 15) % 1440)}
                      title="Push 15 minutes later"
                      className="px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-[#38332C] text-slate-600 dark:text-[#8B949E] hover:border-slate-400"
                    >
                      +15m
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToClock(task.dateKey, task.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-[#38332C] text-slate-700 dark:text-[#C9D1D9] hover:border-sky-500"
                    >
                      <Clock className="w-3 h-3" />
                      Clock
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToFlowchart(task.dateKey, task.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-[#38332C] text-slate-700 dark:text-[#C9D1D9] hover:border-emerald-500"
                    >
                      <GitBranch className="w-3 h-3" />
                      Flow
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      aria-label={`Edit ${task.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-100 dark:hover:bg-[#21262D]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

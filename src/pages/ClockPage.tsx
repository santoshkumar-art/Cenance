import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  GitBranch,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ClockFace } from '../components/ClockFace';
import {
  computeDayScheduleSummary,
  findFreeSlots,
  formatDuration,
  formatTimeRange,
} from '../lib/clockMath';
import { addDays, formatReadableDate, parseDateKey, toDateKey } from '../lib/dateUtils';
import { ACCENT_COLORS } from '../lib/palette';
import type {
  AmPm,
  AssistantMessage,
  ClockMode,
  ClockTask,
  FlowEdge,
  FlowNode,
} from '../types/planner';

interface ClockPageProps {
  dateKey: string;
  todayKey: string;
  nowMinutes: number;
  isDark: boolean;
  clockMode: ClockMode;
  dayTasks: ClockTask[];
  dayNodes: FlowNode[];
  dayEdges: FlowEdge[];
  selectedTaskId: string | null;
  sendingAgent: boolean;
  agentError: string | null;
  lastAgentResult: AssistantMessage | null;
  providerShortName: string;
  onChangeDate: (dateKey: string) => void;
  onChangeClockMode: (mode: ClockMode) => void;
  onSelectTask: (taskId: string | null) => void;
  onToggleComplete: (taskId: string) => void;
  onRescheduleTask: (taskId: string, nextStartMinutes: number) => void;
  onQuickAddAt: (startMinutes: number) => void;
  onEditTask: (task: ClockTask) => void;
  onJumpToFlowchart: (taskId?: string) => void;
  onRunAgent: (prompt: string) => Promise<void>;
  onUndoAgent: (message: AssistantMessage) => void;
  onDismissAgentError: () => void;
  onDismissLastResult: () => void;
}

const CLOCK_AGENT_STARTERS = [
  'Plan 2 deep work sprints + lunch break',
  'Add 45m design review at 15:00',
  'Insert a walk break this afternoon',
];

export function ClockPage({
  dateKey,
  todayKey,
  nowMinutes,
  isDark,
  clockMode,
  dayTasks,
  dayNodes,
  dayEdges,
  selectedTaskId,
  sendingAgent,
  agentError,
  lastAgentResult,
  providerShortName,
  onChangeDate,
  onChangeClockMode,
  onSelectTask,
  onToggleComplete,
  onRescheduleTask,
  onQuickAddAt,
  onEditTask,
  onJumpToFlowchart,
  onRunAgent,
  onUndoAgent,
  onDismissAgentError,
  onDismissLastResult,
}: ClockPageProps) {
  const [amPm, setAmPm] = useState<AmPm>(nowMinutes >= 720 ? 'pm' : 'am');
  const [agentInput, setAgentInput] = useState('');

  const isToday = dateKey === todayKey;
  const dateLabel = isToday ? 'Today' : formatReadableDate(dateKey);

  const summary = useMemo(
    () => computeDayScheduleSummary(dayTasks, nowMinutes, isToday),
    [dayTasks, nowMinutes, isToday],
  );

  const openSlots = useMemo(() => findFreeSlots(dayTasks, 8 * 60, 22 * 60, 30).slice(0, 4), [dayTasks]);

  const linkedTaskIds = useMemo(
    () => new Set(dayNodes.map((n) => n.taskId).filter((id): id is string => Boolean(id))),
    [dayNodes],
  );

  const handleAgentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = agentInput.trim();
    if (!trimmed || sendingAgent) return;
    setAgentInput('');
    await onRunAgent(trimmed);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
            Day Clock
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A69D8F] mt-0.5">
            Drag blocks around the dial or ask the Agent to schedule your day and map the flowchart.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Switcher */}
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeDate(toDateKey(addDays(parseDateKey(dateKey), -1)))}
              aria-label="Previous day"
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#21262D]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(todayKey)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#21262D] whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {formatReadableDate(dateKey)}
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(toDateKey(addDays(parseDateKey(dateKey), 1)))}
              aria-label="Next day"
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#21262D]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 24h / 12h Mode */}
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-0.5">
            {(['24h', '12h'] as ClockMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeClockMode(mode)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors ${
                  clockMode === mode
                    ? 'bg-slate-900 text-white dark:bg-[#F4EFE6] dark:text-[#171614]'
                    : 'text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {clockMode === '12h' ? (
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-0.5">
              {(['am', 'pm'] as AmPm[]).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setAmPm(period)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold uppercase rounded-md transition-colors ${
                    amPm === period
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Prominent Inline Agent Command Bar — Maps BOTH Clock & Flowchart */}
      <div className="w-full min-w-0 overflow-hidden rounded-2xl border-[1.5px] border-stone-900/18 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B] p-3 sm:p-3.5 space-y-2.5 shadow-xs">
        <form onSubmit={handleAgentSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {sendingAgent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            </div>
            <input
              type="text"
              value={agentInput}
              onChange={(e) => setAgentInput(e.target.value)}
              disabled={sendingAgent}
              placeholder={`Tell ${providerShortName} about your tasks — it schedules the Clock & builds your Flowchart…`}
              className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-sm text-slate-900 dark:text-[#F4EFE6] placeholder:text-slate-400 dark:placeholder:text-[#6E7681] focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={!agentInput.trim() || sendingAgent}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-40 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingAgent ? 'Mapping…' : 'Plan & Map'}
            </button>
            <button
              type="button"
              onClick={() => onJumpToFlowchart()}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-xs font-medium text-slate-700 dark:text-[#F4EFE6] border border-slate-200 dark:border-[#38332C] hover:border-emerald-500 transition-colors whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden md:inline">Flowchart</span>
            </button>
          </div>
        </form>

        <div className="w-full min-w-0 flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
          <span className="text-[11px] font-medium text-slate-400 dark:text-[#6E7681] shrink-0">Quick:</span>
          {CLOCK_AGENT_STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              disabled={sendingAgent}
              onClick={() => setAgentInput(starter)}
              className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-100 dark:bg-[#171614] text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6] whitespace-nowrap shrink-0 transition-colors"
            >
              {starter}
            </button>
          ))}
        </div>

        {agentError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300"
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

        {lastAgentResult && !lastAgentResult.error ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 text-xs">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-slate-900 dark:text-[#F4EFE6] font-medium truncate">
                {lastAgentResult.content}
              </p>
              {lastAgentResult.actions && lastAgentResult.actions.length > 0 ? (
                <p className="text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  {lastAgentResult.actions.filter((a) => a.status === 'applied').length} update(s) applied across Clock & Flowchart
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastAgentResult.undoSnapshot ? (
                <button
                  type="button"
                  onClick={() => onUndoAgent(lastAgentResult)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#201E1B] text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50"
                >
                  <Undo2 className="w-3 h-3" />
                  Undo
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onJumpToFlowchart()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 font-medium"
              >
                Open Flowchart
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onDismissLastResult}
                aria-label="Dismiss agent summary"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-[#F4EFE6]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Compact 4-Card Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Planned Time</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {formatDuration(summary.plannedMinutes)}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] font-mono tabular-nums mt-0.5">
            {summary.totalTasks} scheduled blocks
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Completed</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {summary.completedTasks}/{summary.totalTasks}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] font-mono tabular-nums mt-0.5">
            {formatDuration(summary.completedMinutes)} finished
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Open Window</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
            {formatDuration(summary.freeMinutesRemaining)}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] mt-0.5">
            Available until 22:00
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Flowchart Links</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {dayEdges.length}
          </p>
          <p className="text-[11px] font-mono tabular-nums mt-0.5 text-slate-400 dark:text-[#6E7681]">
            {summary.conflictCount > 0 ? (
              <span className="text-amber-600 dark:text-amber-400">
                {summary.conflictCount} overlapping block(s)
              </span>
            ) : (
              `${dayNodes.length} mapped nodes`
            )}
          </p>
        </div>
      </div>

      {/* Main 2-Column Clock + Day Agenda Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Radial Clock Card */}
        <section className="lg:col-span-7 rounded-2xl border-[1.5px] border-stone-900/18 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B] p-5 flex flex-col shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
                {clockMode === '24h' ? '24-Hour Radial Schedule' : `12-Hour Schedule (${amPm.toUpperCase()})`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8B949E]">
                Click an empty hour to add a task or drag a block to move it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onQuickAddAt(9 * 60)}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#38332C] text-slate-700 dark:text-[#C9D1D9] hover:border-emerald-500 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Block
            </button>
          </div>

          <ClockFace
            tasks={dayTasks}
            conflictIds={summary.conflictTaskIds}
            selectedTaskId={selectedTaskId}
            clockMode={clockMode}
            amPm={amPm}
            nowMinutes={nowMinutes}
            isToday={isToday}
            isDark={isDark}
            dateLabel={dateLabel}
            onSelectTask={onSelectTask}
            onToggleComplete={onToggleComplete}
            onRescheduleTask={onRescheduleTask}
            onQuickAddAt={onQuickAddAt}
          />
        </section>

        {/* Day Agenda Rail */}
        <aside className="lg:col-span-5 rounded-2xl border-[1.5px] border-stone-900/18 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B] p-5 flex flex-col gap-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
              Day Agenda
            </h2>
            <button
              type="button"
              onClick={() => onJumpToFlowchart()}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              View flow
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {dayTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 rounded-xl border border-dashed border-slate-200 dark:border-[#38332C] space-y-2">
              <Clock className="w-7 h-7 text-slate-300 dark:text-[#38332C]" />
              <p className="text-sm font-medium text-slate-700 dark:text-[#C9D1D9]">No blocks scheduled yet</p>
              <p className="text-xs text-slate-500 dark:text-[#8B949E]">
                Click an hour on the clock or use the prompt bar above to map out your day.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[620px] pr-1 thin-scroll">
              {dayTasks.map((task, idx) => {
                const palette = ACCENT_COLORS[task.color] ?? ACCENT_COLORS.sky;
                const isSelected = selectedTaskId === task.id;
                const hasConflict = summary.conflictTaskIds.has(task.id);
                const inFlow = linkedTaskIds.has(task.id);

                return (
                  <div
                    key={task.id}
                    onClick={() => onSelectTask(task.id)}
                    className={`rounded-xl border-[1.5px] p-3 transition-all cursor-pointer ${
                      isSelected
                        ? `${palette.border} ${palette.softGradient} shadow-sm ring-2 ring-stone-900/10 dark:ring-amber-300/30`
                        : 'border-stone-900/12 dark:border-[#38332C] hover:border-stone-400 dark:hover:border-stone-500 bg-stone-50/55 dark:bg-[#171614]/70'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleComplete(task.id);
                        }}
                        className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 font-mono text-[11px] font-bold transition-transform hover:scale-105 ${
                          task.completed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'text-white border-transparent'
                        }`}
                        style={task.completed ? undefined : { backgroundColor: palette.chart }}
                      >
                        {task.completed ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <p
                            className={`text-sm font-semibold text-stone-900 dark:text-[#F4EFE6] truncate ${
                              task.completed ? 'line-through opacity-55' : ''
                            }`}
                          >
                            {task.title}
                          </p>
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                              task.priority === 'high'
                                ? 'text-rose-600 dark:text-rose-300'
                                : task.priority === 'medium'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-stone-500 dark:text-stone-400'
                            }`}
                          >
                            {task.priority}
                          </span>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-mono tabular-nums text-stone-600 dark:text-stone-300">
                          {formatTimeRange(task.startMinutes, task.durationMinutes, clockMode)} · {formatDuration(task.durationMinutes)}
                          {hasConflict ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          ) : null}
                        </p>
                        {task.notes ? (
                          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 line-clamp-2 leading-snug">
                            {task.notes}
                          </p>
                        ) : null}

                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Shift -15m"
                            aria-label={`Move ${task.title} 15 minutes earlier`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRescheduleTask(task.id, (task.startMinutes - 15 + 1440) % 1440);
                            }}
                            className="px-2 py-0.5 text-[10px] font-mono font-medium rounded-md border border-stone-300 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-stone-600 dark:text-stone-300 hover:border-stone-900 dark:hover:border-stone-400"
                          >
                            -15m
                          </button>
                          <button
                            type="button"
                            title="Shift +15m"
                            aria-label={`Move ${task.title} 15 minutes later`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRescheduleTask(task.id, (task.startMinutes + 15) % 1440);
                            }}
                            className="px-2 py-0.5 text-[10px] font-mono font-medium rounded-md border border-stone-300 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-stone-600 dark:text-stone-300 hover:border-stone-900 dark:hover:border-stone-400"
                          >
                            +15m
                          </button>
                          <div className="flex-1" />
                          {inFlow ? (
                            <button
                              type="button"
                              title="Focus in Flowchart"
                              aria-label={`Show ${task.title} in Flowchart`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToFlowchart(task.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            >
                              <GitBranch className="w-3 h-3" />
                              Flow
                            </button>
                          ) : null}
                          <button
                            type="button"
                            title="Edit task"
                            aria-label={`Edit ${task.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditTask(task);
                            }}
                            className="p-1 rounded-md text-stone-500 hover:text-stone-900 dark:hover:text-[#F4EFE6] hover:bg-stone-200/70 dark:hover:bg-stone-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Open Clock Slots */}
          {openSlots.length > 0 ? (
            <div className="pt-3 border-t border-slate-200 dark:border-[#38332C] space-y-2 mt-auto">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">
                Open windows (click to book)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {openSlots.map((slot) => (
                  <button
                    key={slot.startMinutes}
                    type="button"
                    onClick={() => onQuickAddAt(slot.startMinutes)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-[#38332C] text-[11px] font-mono tabular-nums text-slate-600 dark:text-[#8B949E] hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    {formatTimeRange(slot.startMinutes, slot.durationMinutes, clockMode)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

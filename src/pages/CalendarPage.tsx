import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  GitBranch,
  Plus,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  FULL_MONTH_NAMES,
  FULL_WEEKDAY_NAMES,
  buildMonthGrid,
  evaluateDayWorkload,
} from '../lib/calendarMath';
import { formatDuration, formatTimeRange } from '../lib/clockMath';
import { formatReadableDate, parseDateKey } from '../lib/dateUtils';
import { ACCENT_COLORS } from '../lib/palette';
import type { ClockMode, ClockTask } from '../types/planner';

interface CalendarPageProps {
  selectedDateKey: string;
  todayKey: string;
  clockMode: ClockMode;
  tasks: ClockTask[];
  onSelectDate: (dateKey: string) => void;
  onAddTaskOnDate: (dateKey: string) => void;
  onEditTask: (task: ClockTask) => void;
  onToggleComplete: (taskId: string) => void;
  onOpenClockForDate: (dateKey: string) => void;
  onOpenFlowchartForDate: (dateKey: string) => void;
}

export function CalendarPage({
  selectedDateKey,
  todayKey,
  clockMode,
  tasks,
  onSelectDate,
  onAddTaskOnDate,
  onEditTask,
  onToggleComplete,
  onOpenClockForDate,
  onOpenFlowchartForDate,
}: CalendarPageProps) {
  const initialDate = parseDateKey(selectedDateKey);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const tasksByDate = useMemo(() => {
    const map = new Map<string, ClockTask[]>();
    for (const t of tasks) {
      const list = map.get(t.dateKey) ?? [];
      list.push(t);
      map.set(t.dateKey, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startMinutes - b.startMinutes);
    }
    return map;
  }, [tasks]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthSummary = useMemo(() => {
    let totalTasks = 0;
    let completedTasks = 0;
    let plannedMinutes = 0;
    let completedMinutes = 0;
    let activeDays = 0;
    let packedDays = 0;
    let busiest: { dateKey: string; count: number; minutes: number } | null = null;

    for (const cell of cells) {
      if (!cell.inCurrentMonth) continue;
      const dayTasks = tasksByDate.get(cell.dateKey) ?? [];
      if (dayTasks.length === 0) continue;
      const w = evaluateDayWorkload(cell.dateKey, dayTasks);
      activeDays += 1;
      totalTasks += w.taskCount;
      completedTasks += w.completedCount;
      plannedMinutes += w.plannedMinutes;
      completedMinutes += dayTasks
        .filter((t) => t.completed)
        .reduce((sum, t) => sum + t.durationMinutes, 0);
      if (w.level === 'packed') packedDays += 1;
      if (!busiest || w.taskCount > busiest.count || (w.taskCount === busiest.count && w.plannedMinutes > busiest.minutes)) {
        busiest = { dateKey: cell.dateKey, count: w.taskCount, minutes: w.plannedMinutes };
      }
    }

    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    return {
      totalTasks,
      completedTasks,
      plannedMinutes,
      completedMinutes,
      activeDays,
      packedDays,
      busiest,
      daysInMonth,
    };
  }, [cells, tasksByDate, viewYear, viewMonth]);

  const selectedDayTasks = tasksByDate.get(selectedDateKey) ?? [];
  const selectedWorkload = useMemo(
    () => evaluateDayWorkload(selectedDateKey, selectedDayTasks),
    [selectedDateKey, selectedDayTasks],
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const jumpToMonth = (year: number, monthIdx: number, dateKey?: string) => {
    setViewYear(year);
    setViewMonth(monthIdx);
    if (dateKey) onSelectDate(dateKey);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Header Row — exact same rhythm as Day Clock */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
            Calendar
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A69D8F] mt-0.5">
            Select any date to inspect its schedule, or double-click a day to add a task block.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Switcher — matches Clock's Date Switcher */}
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] overflow-hidden">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#2A2723]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const t = parseDateKey(todayKey);
                jumpToMonth(t.getFullYear(), t.getMonth(), todayKey);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#2A2723] whitespace-nowrap"
            >
              <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {FULL_MONTH_NAMES[viewMonth]} {viewYear}
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#2A2723]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!(viewYear === 2027 && viewMonth === 0) ? (
            <button
              type="button"
              onClick={() => jumpToMonth(2027, 0, '2027-01-02')}
              className="h-8.5 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-xs font-medium text-slate-700 dark:text-stone-200 hover:border-emerald-500 transition-colors whitespace-nowrap"
            >
              See Jan 2027
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              const t = parseDateKey(todayKey);
              jumpToMonth(t.getFullYear(), t.getMonth(), todayKey);
            }}
            className="h-8.5 px-3 rounded-lg bg-slate-900 text-white dark:bg-[#F4EFE6] dark:text-[#171614] text-xs font-mono font-medium transition-colors"
          >
            Today
          </button>
        </div>
      </div>

      {/* Compact 4-Card Metrics Strip — identical language to Day Clock */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Planned Month</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {formatDuration(monthSummary.plannedMinutes)}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] font-mono tabular-nums mt-0.5">
            {monthSummary.totalTasks} scheduled blocks
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Completed</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {monthSummary.completedTasks}/{monthSummary.totalTasks}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] font-mono tabular-nums mt-0.5">
            {formatDuration(monthSummary.completedMinutes)} finished
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Active Days</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
            {monthSummary.activeDays}/{monthSummary.daysInMonth}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-[#6E7681] font-mono tabular-nums mt-0.5">
            {monthSummary.packedDays > 0
              ? `${monthSummary.packedDays} heavy day${monthSummary.packedDays === 1 ? '' : 's'}`
              : 'Balanced pace'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#8B949E]">Busiest Day</p>
          <p className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
            {monthSummary.busiest
              ? `${FULL_MONTH_NAMES[parseDateKey(monthSummary.busiest.dateKey).getMonth()].slice(0, 3)} ${parseDateKey(monthSummary.busiest.dateKey).getDate()}`
              : '—'}
          </p>
          <p className="text-[11px] font-mono tabular-nums mt-0.5 text-slate-400 dark:text-[#6E7681]">
            {monthSummary.busiest
              ? `${monthSummary.busiest.count} tasks · ${formatDuration(monthSummary.busiest.minutes)}`
              : 'No tasks this month'}
          </p>
        </div>
      </div>

      {/* Main 2-Column Workspace — 7 / 5 split matching Day Clock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Monthly Calendar Card (same warm card frame as 24-Hour Radial Schedule) */}
        <section className="lg:col-span-7 rounded-2xl border-[1.5px] border-stone-900/18 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B] p-4 sm:p-5 flex flex-col gap-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-[#F4EFE6]">
                {FULL_MONTH_NAMES[viewMonth]} {viewYear}
              </h2>
              <p className="text-xs text-stone-500 dark:text-[#8B949E]">
                Click a date to view its agenda, or click + to add a block.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAddTaskOnDate(selectedDateKey)}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#38332C] text-slate-700 dark:text-[#C9D1D9] hover:border-emerald-500 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Block
            </button>
          </div>

          {/* Subtle Warm Weekday Header Row */}
          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {FULL_WEEKDAY_NAMES.map((day) => (
              <div
                key={day}
                className="text-center text-[11px] font-mono font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 py-1"
              >
                {day.slice(0, 3)}
              </div>
            ))}
          </div>

          {/* Soft Rounded Day Tiles (matching Clock's warm rounded aesthetic) */}
          <div className="grid grid-cols-7 gap-1.5 flex-1">
            {cells.map((cell) => {
              const dayTasks = tasksByDate.get(cell.dateKey) ?? [];
              const workload = evaluateDayWorkload(cell.dateKey, dayTasks);
              const isSelected = cell.dateKey === selectedDateKey;
              const isToday = cell.dateKey === todayKey;

              const dateColorClass =
                !cell.inCurrentMonth
                  ? 'text-stone-400 dark:text-stone-600'
                  : workload.level === 'packed'
                    ? 'text-rose-600 dark:text-rose-300 font-bold'
                    : workload.level === 'heavy'
                      ? 'text-amber-700 dark:text-amber-300 font-bold'
                      : workload.level === 'moderate'
                        ? 'text-sky-700 dark:text-sky-300 font-bold'
                        : workload.level === 'light'
                          ? 'text-emerald-700 dark:text-emerald-300 font-bold'
                          : 'text-stone-700 dark:text-stone-200 font-medium';

              return (
                <div
                  key={cell.dateKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectDate(cell.dateKey)}
                  onDoubleClick={() => onAddTaskOnDate(cell.dateKey)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDate(cell.dateKey);
                    }
                  }}
                  aria-label={`${formatReadableDate(cell.dateKey)}: ${workload.taskCount} tasks, ${workload.style.label}`}
                  className={`group relative min-h-[70px] sm:min-h-[84px] rounded-xl p-1.5 sm:p-2 border transition-all cursor-pointer flex flex-col justify-between ${
                    !cell.inCurrentMonth
                      ? 'bg-stone-100/50 dark:bg-[#171614]/50 border-transparent opacity-50'
                      : isSelected
                        ? 'bg-white dark:bg-[#272420] border-stone-900 dark:border-amber-300 ring-2 ring-stone-900/12 dark:ring-amber-300/25 shadow-sm'
                        : dayTasks.length > 0
                          ? `${workload.style.cellBgClass} border-stone-900/12 dark:border-[#38332C] hover:border-stone-400 dark:hover:border-stone-500`
                          : 'bg-[#FAF7F2]/70 dark:bg-[#171614]/80 border-stone-900/8 dark:border-[#2E2A25] hover:border-stone-400/70 dark:hover:border-stone-500'
                  }`}
                >
                  {/* Top row: Today dot / + button on hover + Colored Date Numeral */}
                  <div className="flex items-start justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      {isToday && cell.inCurrentMonth ? (
                        <span
                          title="Today"
                          className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0"
                        />
                      ) : null}
                      <button
                        type="button"
                        aria-label={`Schedule task on ${cell.dateKey}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddTaskOnDate(cell.dateKey);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded-md hover:bg-stone-900/10 dark:hover:bg-white/15 text-stone-600 dark:text-stone-300 transition-opacity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <span className={`font-mono text-xs sm:text-sm tabular-nums leading-none ${dateColorClass}`}>
                      {cell.dayNumber}
                    </span>
                  </div>

                  {/* Mini Clock-Style Task Color Dots & Count */}
                  {dayTasks.length > 0 ? (
                    <div className="mt-1 space-y-1">
                      <div className="hidden sm:flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/85 dark:bg-[#171614]/80 border border-stone-900/10 dark:border-stone-700/70 text-[10px] truncate">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: (ACCENT_COLORS[dayTasks[0].color] ?? ACCENT_COLORS.sky).chart,
                          }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-stone-800 dark:text-stone-200">
                          {dayTasks[0].title}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <div className="hidden sm:flex items-center gap-0.5">
                          {dayTasks.slice(0, 5).map((t) => (
                            <span
                              key={t.id}
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: (ACCENT_COLORS[t.color] ?? ACCENT_COLORS.sky).chart,
                              }}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                        <span
                          className="sm:hidden w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: (ACCENT_COLORS[dayTasks[0].color] ?? ACCENT_COLORS.sky).chart,
                          }}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-[10px] font-mono font-semibold tabular-nums shrink-0 ${
                            workload.level === 'packed'
                              ? 'text-rose-600 dark:text-rose-300'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {dayTasks.length}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Selected Day Agenda Card — identical visual language to ClockPage's Day Agenda */}
        <aside className="lg:col-span-5 rounded-2xl border-[1.5px] border-stone-900/18 dark:border-[#38332C] bg-[#FFFDF9] dark:bg-[#201E1B] p-5 flex flex-col gap-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-[#F4EFE6]">
                {formatReadableDate(selectedDateKey)}
              </h2>
              <p className="text-xs font-mono tabular-nums text-stone-500 dark:text-[#8B949E] mt-0.5">
                {selectedDayTasks.length === 0
                  ? 'No blocks scheduled'
                  : `${selectedDayTasks.length} block${selectedDayTasks.length === 1 ? '' : 's'} · ${formatDuration(selectedWorkload.plannedMinutes)} planned`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenClockForDate(selectedDateKey)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Open Clock
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Quick Day Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddTaskOnDate(selectedDateKey)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Schedule Task
            </button>
            <button
              type="button"
              onClick={() => onOpenClockForDate(selectedDateKey)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#171614] text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-emerald-500 transition-colors"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Clock
            </button>
            <button
              type="button"
              onClick={() => onOpenFlowchartForDate(selectedDateKey)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#171614] text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-emerald-500 transition-colors"
            >
              <GitBranch className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              Flowchart
            </button>
          </div>

          {selectedDayTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 rounded-xl border border-dashed border-stone-300 dark:border-[#38332C] space-y-2">
              <CalendarIcon className="w-7 h-7 text-stone-300 dark:text-stone-600" />
              <p className="text-sm font-medium text-stone-700 dark:text-stone-200">
                Open day ahead
              </p>
              <p className="text-xs text-stone-500 dark:text-[#8B949E]">
                Click Schedule Task above or double-click any calendar tile to add work.
              </p>
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto pr-1 thin-scroll flex-1">
              {selectedDayTasks.map((task, idx) => {
                const palette = ACCENT_COLORS[task.color] ?? ACCENT_COLORS.sky;
                return (
                  <div
                    key={task.id}
                    onClick={() => onEditTask(task)}
                    className="rounded-xl border-[1.5px] border-stone-900/12 dark:border-[#38332C] hover:border-stone-400 dark:hover:border-stone-500 bg-stone-50/55 dark:bg-[#171614]/70 p-2.5 cursor-pointer transition-all"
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
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-stone-600 dark:text-stone-300">
                          {formatTimeRange(task.startMinutes, task.durationMinutes, clockMode)} · {formatDuration(task.durationMinutes)}
                        </p>
                        {task.notes ? (
                          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 line-clamp-2 leading-snug">
                            {task.notes}
                          </p>
                        ) : null}

                        <div className="mt-1 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenFlowchartForDate(selectedDateKey);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                          >
                            <GitBranch className="w-3 h-3" />
                            Flow
                          </button>
                          <button
                            type="button"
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

          {selectedWorkload.conflictCount > 0 ? (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-400/70 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {selectedWorkload.conflictCount} overlapping task(s) — open Clock to drag apart.
            </div>
          ) : null}

          <div className="pt-3 border-t border-slate-200 dark:border-[#38332C] mt-auto">
            <button
              type="button"
              onClick={() => onOpenFlowchartForDate(selectedDateKey)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-dashed border-slate-300 dark:border-[#38332C] text-xs font-medium text-stone-600 dark:text-[#8B949E] hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
            >
              View Full Day Flowchart
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

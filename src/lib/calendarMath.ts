import type { ClockTask } from '../types/planner';
import { detectTaskConflicts } from './clockMath';
import { pad2 } from './dateUtils';

export type ToughnessLevel = 'open' | 'light' | 'moderate' | 'heavy' | 'packed';

export interface ToughnessStyle {
  level: ToughnessLevel;
  label: string;
  rangeHint: string;
  /** Bold color applied directly to the date number (e.g. "2" glows red on packed days). */
  dateTextClass: string;
  /** Gradient fill inside the top-right square date box. */
  dateBoxClass: string;
  /** Soft gradient wash over the entire day cell. */
  cellBgClass: string;
  /** Solid gradient swatch for the Color Index legend. */
  swatchClass: string;
  /** Crisp border color for legend pills or badges. */
  badgeClass: string;
}

export const TOUGHNESS_SCALE: ToughnessStyle[] = [
  {
    level: 'open',
    label: 'Open',
    rangeHint: '0 tasks',
    dateTextClass: 'text-stone-500 dark:text-stone-400',
    dateBoxClass: 'bg-white dark:bg-[#24221F] border-stone-300 dark:border-stone-600',
    cellBgClass: 'bg-white/95 dark:bg-[#201E1B]',
    swatchClass: 'bg-gradient-to-br from-stone-100 to-stone-200 dark:from-stone-700 dark:to-stone-800',
    badgeClass: 'text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800/80',
  },
  {
    level: 'light',
    label: 'Light',
    rangeHint: '1–2 tasks · <2.5h',
    dateTextClass: 'text-emerald-700 dark:text-emerald-200 font-bold',
    dateBoxClass:
      'bg-gradient-to-br from-emerald-100 to-teal-100 dark:from-emerald-950/85 dark:to-teal-950/80 border-emerald-500/60 dark:border-emerald-400/70',
    cellBgClass:
      'bg-gradient-to-br from-emerald-50/85 via-teal-50/40 to-white dark:from-emerald-950/35 dark:via-[#201E1B] dark:to-[#201E1B]',
    swatchClass: 'bg-gradient-to-br from-emerald-400 to-teal-500',
    badgeClass: 'text-emerald-800 dark:text-emerald-200 bg-emerald-100/90 dark:bg-emerald-900/50',
  },
  {
    level: 'moderate',
    label: 'Steady',
    rangeHint: '3 tasks · 2.5–4.5h',
    dateTextClass: 'text-blue-700 dark:text-sky-200 font-bold',
    dateBoxClass:
      'bg-gradient-to-br from-sky-100 to-indigo-100 dark:from-sky-950/85 dark:to-indigo-950/80 border-blue-500/60 dark:border-sky-400/70',
    cellBgClass:
      'bg-gradient-to-br from-sky-50/85 via-indigo-50/40 to-white dark:from-sky-950/35 dark:via-[#201E1B] dark:to-[#201E1B]',
    swatchClass: 'bg-gradient-to-br from-sky-400 to-indigo-500',
    badgeClass: 'text-indigo-800 dark:text-sky-200 bg-sky-100/90 dark:bg-sky-900/50',
  },
  {
    level: 'heavy',
    label: 'Heavy',
    rangeHint: '4–5 tasks · 4.5–6.5h',
    dateTextClass: 'text-orange-600 dark:text-amber-200 font-bold',
    dateBoxClass:
      'bg-gradient-to-br from-amber-100 to-orange-200/80 dark:from-amber-950/90 dark:to-orange-950/85 border-orange-500/70 dark:border-amber-400/75',
    cellBgClass:
      'bg-gradient-to-br from-amber-50/90 via-orange-50/50 to-white dark:from-amber-950/40 dark:via-[#201E1B] dark:to-[#201E1B]',
    swatchClass: 'bg-gradient-to-br from-amber-400 to-orange-500',
    badgeClass: 'text-orange-800 dark:text-amber-200 bg-amber-100/95 dark:bg-orange-900/50',
  },
  {
    level: 'packed',
    label: 'Packed / Tough',
    rangeHint: '6+ tasks or >6.5h',
    dateTextClass: 'text-red-600 dark:text-rose-200 font-extrabold',
    dateBoxClass:
      'bg-gradient-to-br from-rose-100 via-red-100 to-red-200/90 dark:from-rose-950/95 dark:via-red-950/95 dark:to-red-900/90 border-red-600 dark:border-rose-400',
    cellBgClass:
      'bg-gradient-to-br from-rose-100/75 via-red-50/55 to-white dark:from-rose-950/55 dark:via-red-950/30 dark:to-[#201E1B]',
    swatchClass: 'bg-gradient-to-br from-rose-500 to-red-600',
    badgeClass: 'text-red-700 dark:text-rose-200 bg-red-100 dark:bg-red-900/55',
  },
];

export const TOUGHNESS_BY_LEVEL: Record<ToughnessLevel, ToughnessStyle> = {
  open: TOUGHNESS_SCALE[0],
  light: TOUGHNESS_SCALE[1],
  moderate: TOUGHNESS_SCALE[2],
  heavy: TOUGHNESS_SCALE[3],
  packed: TOUGHNESS_SCALE[4],
};

export interface DayWorkload {
  dateKey: string;
  taskCount: number;
  completedCount: number;
  plannedMinutes: number;
  highPriorityCount: number;
  conflictCount: number;
  /** 0..100 normalized toughness score. */
  score: number;
  level: ToughnessLevel;
  style: ToughnessStyle;
}

export function evaluateDayWorkload(dateKey: string, dayTasks: ClockTask[]): DayWorkload {
  const taskCount = dayTasks.length;
  if (taskCount === 0) {
    return {
      dateKey,
      taskCount: 0,
      completedCount: 0,
      plannedMinutes: 0,
      highPriorityCount: 0,
      conflictCount: 0,
      score: 0,
      level: 'open',
      style: TOUGHNESS_BY_LEVEL.open,
    };
  }

  const completedCount = dayTasks.filter((t) => t.completed).length;
  const plannedMinutes = dayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
  const highPriorityCount = dayTasks.filter((t) => t.priority === 'high').length;
  const conflictCount = detectTaskConflicts(dayTasks).size;

  const hours = plannedMinutes / 60;
  const rawScore = taskCount * 11 + hours * 7 + highPriorityCount * 5 + conflictCount * 8;
  const score = Math.min(100, Math.round(rawScore));

  let level: ToughnessLevel = 'light';
  if (taskCount >= 6 || plannedMinutes >= 390 || conflictCount >= 2 || score >= 85) {
    level = 'packed';
  } else if (taskCount >= 4 || plannedMinutes >= 270 || score >= 62) {
    level = 'heavy';
  } else if (taskCount >= 3 || plannedMinutes >= 150 || score >= 38) {
    level = 'moderate';
  } else {
    level = 'light';
  }

  return {
    dateKey,
    taskCount,
    completedCount,
    plannedMinutes,
    highPriorityCount,
    conflictCount,
    score,
    level,
    style: TOUGHNESS_BY_LEVEL[level],
  };
}

export interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

/**
 * Generates a clean 42-cell (6 weeks × 7 days, Sunday–Saturday) calendar grid
 * matching classic wall calendar layouts.
 */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const startWeekday = firstOfMonth.getDay(); // 0 = Sunday
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i += 1) {
    const dayOffset = i - startWeekday;
    const d = new Date(year, monthIndex, 1 + dayOffset, 12, 0, 0, 0);
    cells.push({
      dateKey: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      dayNumber: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

export const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const FULL_WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
